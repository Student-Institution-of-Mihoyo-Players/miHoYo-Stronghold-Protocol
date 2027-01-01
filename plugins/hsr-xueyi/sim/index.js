// Share a single countdown lock when several Xueyi skills overlap.
const locked = new WeakMap();
export default function setup(sp) {
  sp.kits.register('char_x_hsr_xueyi_one', (_, chess) => {
    function targets(battle, unit) {
      return battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true });
    }
    function hold(battle, unit) {
      const bonds = battle.getPlayer(unit.ownerId).bonds;
      const layers = chess.bonds.reduce((n, id) => n + (bonds[id]?.layers ?? 0), 0);
      const amp = Math.floor(layers / 5) * (chess.isGolden ? 0.02 : 0.01);
      const next = new Set(targets(battle, unit));
      const key = 'xueyi:lock:' + unit.id;
      for (const target of unit.mem.xueyiTargets) if (!next.has(target)) battle.removeBuff(target, key);
      for (const target of next)
        if (target.findBuff(key)?.data?.amp !== amp)
          battle.addBuff(target, {
            source: unit,
            key,
            refresh: 'replace',
            flags: { noMove: true, bind: true },
            mods: { moveMul: 0, dmgTakenMul: 1 + amp },
            data: { amp },
          });
      unit.mem.xueyiTargets = next;
    }
    return {
      install(battle, unit) {
        battle.on(
          'damageApplied',
          (ctx) => {
            if (ctx.source === unit && ctx.target.side === 'enemy' && ctx.dmg.isAttack && !ctx.dmg.isSkill) {
              if (ctx.dmg.attackId && ctx.target.mem.xueyiAttack === ctx.dmg.attackId) return;
              ctx.target.mem.xueyiAttack = ctx.dmg.attackId;
              battle.reduceToughness(unit, ctx.target, 20);
              return;
            }
            if (
              !unit.alive ||
              !unit.deployed ||
              ctx.source?.ownerId !== unit.ownerId ||
              !ctx.dmg.tags.includes('bond:starskiff') ||
              !ctx.target.alive ||
              ctx.skiffToughness
            )
              return;
            ctx.skiffToughness = true;
            battle.reduceToughness(ctx.source, ctx.target, 40);
          },
          { owner: unit },
        );
      },

      skill: {
        kind: 'duration',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: 15,
        onStart({ battle, unit }) {
          unit.mem.xueyiTargets = new Set();
          hold(battle, unit);
          const items = battle.allyUnits
            .filter((a) => a.deployed && a.alive && a.kind === 'op' && a.ownerId === unit.ownerId)
            .reduce((n, a) => n + (a.items?.length ?? 0), 0);
          for (const target of targets(battle, unit)) {
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys',
              amount: unit.s.atk * (0.6 + 0.3 * items),
              isSkill: true,
            });
            if (target.alive) battle.reduceToughness(unit, target, 200);
          }
        },
        onTick({ battle, unit, dt }) {
          if (locked.get(battle) !== battle.time) {
            locked.set(battle, battle.time);
            battle.timeLimit += dt;
          }
          hold(battle, unit);
        },
        onEnd({ battle, unit }) {
          for (const target of unit.mem.xueyiTargets) battle.removeBuff(target, 'xueyi:lock:' + unit.id);
        },
      },
    };
  });
}
