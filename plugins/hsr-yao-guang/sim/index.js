import { kit, math } from 'sp:sdk@1';

const ELATION = 'bond_x_currency_protocol_elation';
const BLESSING = 'plugin:hsr-yao-guang:elation-dmg';
const MARK = 'plugin:hsr-yao-guang:marked';
const EYE_FX = 'plugin:hsr-yao-guang:hunt_eye';
const STEP = 0.2;
// [ASSUMED] The archive gives no orbit. Three evenly spaced eyes circle her once every four seconds.
const ORBIT = { radius: 1.5, reach: 0.6, period: 4 };
const SKILL_ORBIT = { radius: 1.6, reach: 0.75, period: 4 };
const EYES = 3;
const listening = new WeakSet();
const isElation = (u) => !!(u.def?.bonds ?? u.def?.raw?.bonds)?.includes(ELATION);

export default function setup(sp) {
  sp.kits.register('char_x_hsr_yao_guang_one', (bb) => {
    const bonus = kit.num(bb?.elation_dmg, 0.3);
    const lasting = kit.num(bb?.buff_duration, 6);
    const respawn = kit.num(bb?.eye_respawn, 6);
    const hitGap = kit.num(bb?.hit_interval, 0.5);

    /** Raise Elation DMG only. Ordinary damage is unchanged. */
    function listen(battle) {
      if (listening.has(battle)) return;
      listening.add(battle);
      // The Elation bond replaces the damage with its own formula and reads this multiplier.
      battle.on('hit', ({ source, dmg }) => {
        const blessing = source?.findBuff?.(BLESSING);
        if (blessing) dmg.elationMul = (dmg.elationMul ?? 1) * (1 + blessing.data.bonus);
      });
      // Without an active bond, tagged hits keep the ordinary calculation.
      battle.on(
        'damageCalculate',
        ({ source, dmg }) => {
          const blessing = dmg.tags?.includes('elation') ? source?.findBuff?.(BLESSING) : null;
          if (blessing) dmg.amount *= 1 + blessing.data.bonus;
        },
        { priority: -100 },
      );
    }

    function bless(battle, unit, x, y, reach) {
      for (const ally of battle.allyUnits) {
        if (ally.kind !== 'op' || !ally.alive || !ally.deployed || ally.hidden || ally.ownerId !== unit.ownerId)
          continue;
        if (!isElation(ally) || ally.findBuff(BLESSING) || math.hypot(ally.x - x, ally.y - y) > reach) continue;
        listen(battle);
        battle.addBuff(ally, { key: BLESSING, source: unit, duration: lasting, visible: true, data: { bonus } });
        return true;
      }
      return false;
    }

    function strike(battle, unit, x, y, reach) {
      const targets = battle.foesInRadius(x, y, reach);
      for (const target of targets) {
        battle.dealDamage({
          source: unit,
          target,
          type: 'phys',
          amount: unit.s.atk * kit.num(bb?.atk_scale, 0.5),
          isSkill: true,
          tags: ['skill', 'plugin:hsr-yao-guang'],
        });
        if (target.alive)
          battle.addBuff(target, {
            key: MARK,
            source: unit,
            duration: lasting,
            refresh: 'replace',
            visible: true,
            tags: ['vuln'],
            mods: { dmgTakenMul: 1 + kit.num(bb?.vuln, 0.1) },
          });
      }
      return targets.length > 0;
    }

    return {
      skill: {
        kind: 'duration',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 12),
        targeting: {
          rangeGrid: [
            [0, 0],
            [0, -1],
            [0, -2],
            [0, 1],
            [0, 2],
            [-1, -2],
            [-1, -1],
            [-1, 0],
            [-1, 1],
            [-1, 2],
            [1, -2],
            [1, -1],
            [1, 0],
            [1, 1],
            [1, 2],
            [-2, -1],
            [-2, 0],
            [-2, 1],
            [2, -1],
            [2, 0],
            [2, 1],
          ],
        },
        attack: { noAttack: true },
      },
      install(battle, unit) {
        const eyes = Array.from({ length: EYES }, () => ({ ready: 0, hit: 0 }));
        battle.on(
          'deploy',
          (ctx) => {
            if (ctx.unit === unit) for (const eye of eyes) eye.ready = eye.hit = 0;
          },
          { owner: unit },
        );
        battle.every(
          STEP,
          () => {
            if (!unit.alive || !unit.deployed || !unit.canAct) return;
            const active = unit.skill.active;
            const orbit = active ? SKILL_ORBIT : ORBIT;
            eyes.forEach((eye, i) => {
              if (battle.time + 1e-9 < eye.ready) return;
              const angle = 2 * Math.PI * (battle.time / orbit.period + i / EYES);
              const x = unit.x + orbit.radius * math.cos(angle);
              const y = unit.y + orbit.radius * math.sin(angle);
              battle.fx('plugin', { x, y, skill: EYE_FX });
              if (bless(battle, unit, x, y, orbit.reach)) eye.ready = battle.time + respawn;
              else if (active && battle.time + 1e-9 >= eye.hit && strike(battle, unit, x, y, orbit.reach))
                eye.hit = battle.time + hitGap;
            });
          },
          { owner: unit },
        );
      },
    };
  });
}
