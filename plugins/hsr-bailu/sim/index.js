import { kit } from 'sp:sdk@1';

const QUINTET = 'bond_x_currency_protocol_high_cloud_quintet';
const HP_KEY = 'plugin:hsr-bailu:quintet-hp';
const MARK = 'plugin:hsr-bailu:invigoration';

export default function setup(sp) {
  sp.kits.register('char_x_hsr_bailu_one', (bb, chess) => {
    const layersPerStep = chess?.isGolden ? 2 : 3;
    const taken = 1 - kit.num(bb?.mark_reduction, 0.1);

    // One mark per unit: a newer one replaces it, whoever placed it [ASSUMED].
    function mark(battle, unit, target) {
      if (!target.alive || !target.deployed) return;
      battle.addBuff(target, {
        key: MARK,
        source: unit,
        debuff: false,
        visible: true,
        // True damage ignores damage modifiers, so dmgTakenMul (which scales it) is not used.
        mods: { physTakenMul: taken, artsTakenMul: taken, elementalTakenMul: taken },
      });
    }

    function syncHp(battle, unit) {
      if (!unit.alive || !unit.deployed) return;
      // [ASSUMED] Layers count even while the bond itself is inactive, as for Blade.
      const layers = battle.getPlayer(unit.ownerId)?.bonds?.[QUINTET]?.layers ?? 0;
      const value = 0.01 * Math.floor(layers / layersPerStep);
      if ((unit.findBuff(HP_KEY)?.data?.value ?? 0) === value) return;
      if (value > 0) battle.addBuff(unit, { key: HP_KEY, source: unit, mods: { hpPct: value }, data: { value } });
      else battle.removeBuff(unit, HP_KEY);
    }

    return {
      trait: {
        afterAttack(battle, unit, targets) {
          for (const target of targets) if (target.side === 'ally') mark(battle, unit, target);
        },
      },
      skill: {
        kind: 'instant',
        // Wait for an injured ally in range, independently of the basic attack timer.
        trigger: 'SEARCH',
        heal: true,
        endCooldown: kit.num(bb?.end_cooldown, 5),
        onStart({ battle, unit }) {
          const healable = (a) => a === unit || !(a.s.flags.noHeal || a.profile?.noHeal);
          const left = kit.alliesInGridOf(battle, unit).filter(healable);
          let amount = unit.s.atk * kit.num(bb?.heal_scale, 1.5);
          // [ASSUMED] Bounces stay in her range, take the lowest HP percentage left (full HP included, for the
          // mark) and never return to a healed ally.
          for (let i = 0; i <= kit.num(bb?.bounces, 2) && left.length; i++) {
            left.sort((a, b) => a.hpRatio - b.hpRatio || a.deploySeq - b.deploySeq);
            const target = left.shift();
            battle.heal(unit, target, amount);
            battle.fx('heal', { x: target.x, y: target.y, id: target.id });
            mark(battle, unit, target);
            amount *= 1 - kit.num(bb?.falloff, 0.15);
          }
        },
      },
      install(battle, unit) {
        battle.on(
          'damageApplied',
          ({ target }) => {
            const buff = target.findBuff(MARK);
            if (buff?.source !== unit) return;
            battle.removeBuff(target, buff);
            // At 0 HP the hit was lethal: the heal must not save the target.
            if (target.hp > 0) battle.heal(unit, target, unit.s.atk * kit.num(bb?.mark_heal, 0.5));
          },
          { owner: unit },
        );
        // [ASSUMED] Her marks vanish when she leaves the field.
        battle.on(
          'death',
          ({ unit: gone }) => {
            if (gone !== unit) return;
            for (const ally of battle.allyUnits) {
              const buff = ally.findBuff(MARK);
              if (buff?.source === unit) battle.removeBuff(ally, buff);
            }
          },
          { owner: unit },
        );
        battle.on('battleStart', () => syncHp(battle, unit), { owner: unit });
        battle.on('deploy', (ctx) => ctx.unit === unit && syncHp(battle, unit), { owner: unit });
        battle.every(0.25, () => syncHp(battle, unit), { owner: unit });
      },
    };
  });
}
