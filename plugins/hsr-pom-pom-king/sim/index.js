export default function setup(sp) {
  sp.kits.register('char_x_hsr_pom_pom_king_one', () => ({
    install(battle, unit) {
      battle.on(
        'hsr:trainImpact',
        ({ ownerId }) => {
          if (!unit.alive || !unit.deployed || ownerId !== unit.ownerId) return;
          for (const ally of battle.unitsInGrid(unit, unit.rangeGrid, { side: 'ally' }))
            if (ally.ownerId === ownerId) battle.heal(unit, ally, unit.s.atk);
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'instant',
      trigger: 'SP_FULL',
      endCooldown: 15,
      onStart({ battle, unit }) {
        battle.silverRail?.depart(unit);
      },
    },
  }));
}
