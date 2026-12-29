export function marchKit() {
  return {
    install(battle, unit) {
      battle.on(
        'damageApplied',
        ({ source, target, hpRemoved }) => {
          if (
            target !== unit ||
            hpRemoved <= 0 ||
            !unit.alive ||
            unit.hp <= 0 ||
            source?.side !== 'enemy' ||
            !source.alive ||
            battle.rng() >= 0.2
          )
            return;
          battle.dealDamage({
            source: unit,
            target: source,
            type: 'phys',
            amount: unit.s.atk * 0.2,
            tags: ['march:counter'],
          });
          if (source.alive) battle.applyStatus(source, 'cold', { duration: 3, source: unit });
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'instant',
      trigger: { rule: 'SEARCH', rangeOnly: true, canHitFly: true },
      allyTargets: false,
      endCooldown: 7,
      onStart({ battle, unit }) {
        for (const target of battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true })) {
          battle.dealDamage({
            source: unit,
            target,
            type: 'phys',
            amount: unit.s.atk * 0.5,
            isSkill: true,
            tags: ['skill', 'march:rain'],
          });
          if (target.alive) battle.applyStatus(target, 'freeze', { duration: 2, source: unit });
        }
      },
    },
  };
}
