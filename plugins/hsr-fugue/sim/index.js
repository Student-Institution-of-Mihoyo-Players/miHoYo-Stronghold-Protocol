function syncDefense(battle, unit, targets) {
  const affected = (unit.mem.fugueDefense ??= new Map());
  for (const [enemy, buff] of affected) {
    if (targets.includes(enemy) && enemy.alive) continue;
    battle.removeBuff(enemy, buff);
    affected.delete(enemy);
  }
  for (const enemy of targets) {
    if (!enemy.alive || affected.has(enemy)) continue;
    const buff = battle.addBuff(enemy, {
      key: 'plugin:hsr-fugue:def:' + unit.id,
      source: unit,
      visible: true,
      mods: { defMul: 0.9 },
    });
    if (buff) affected.set(enemy, buff);
  }
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_fugue_one', () => ({
    install(battle, unit) {
      battle.on(
        'hsr:beforeToughness',
        (ctx) => {
          if (!unit.alive || !unit.deployed || ctx.source.kind !== 'op' || ctx.source.ownerId !== unit.ownerId) return;
          if (!battle.unitsInGrid(unit, [[0, 1]], { side: 'ally' }).includes(ctx.source)) return;
          if (ctx.fugue) return;
          ctx.fugue = true;
          ctx.effect += 50;
          ctx.efficiency += 0.5;
        },
        { owner: unit },
      );
    },
    trait: {
      onEachHit(battle, unit, target, hit) {
        if (hit.kind === 'main' && hit.dealt > 0) battle.reduceToughness(unit, target, 10);
      },
    },
    skill: {
      kind: 'duration',
      trigger: 'SEARCH',
      allyTargets: false,
      endCooldown: 12,
      onStart({ battle, unit }) {
        const targets = battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true });
        for (const target of targets) {
          battle.dealDamage({ source: unit, target, type: 'arts', amount: unit.s.atk, isSkill: true });
          if (!target.alive) continue;
          battle.reduceToughness(unit, target, 100);
          battle.applyStatus(target, 'stun', { duration: 3, source: unit });
        }
        syncDefense(battle, unit, targets);
      },
      onTick({ battle, unit }) {
        syncDefense(battle, unit, battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }));
      },
      onEnd({ battle, unit }) {
        syncDefense(battle, unit, []);
      },
    },
  }));
}
