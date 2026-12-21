const tag = 'plugin:hsr-hysilens:maelstrom';

export default function setup(sp) {
  sp.kits.register('char_x_hsr_hysilens_one', () => ({
    trait: { rangedScale: 1, canHitFly: false },
    skill: {
      kind: 'duration',
      trigger: 'SEARCH',
      allyTargets: false,
      endCooldown: 10,
      onStart({ battle, unit }) {
        unit.skillAnimUntil = battle.time + 0.8;
      },
    },
    install(battle, unit) {
      battle.on('damageApplying', (hit) => {
        if (hit.target !== unit || hit.source?.side !== 'enemy') return;
        if (hit.source.buffs.some((buff) => buff.tags.includes('dot'))) hit.amount *= 0.9;
      });
      battle.on('damageApplied', ({ source, target, amount }) => {
        if (
          target !== unit ||
          !(amount > 0) ||
          !unit.skill.active ||
          source?.side !== 'enemy' ||
          !source.alive ||
          !source.deployed ||
          source.isFlying ||
          battle.rng() >= 0.5
        )
          return;
        battle.applyDot(source, {
          key: tag + ':' + unit.ownerId,
          source: unit,
          type: 'arts',
          atkRatio: 0.5,
          ticks: 2,
          tags: ['dot', tag],
        });
      });
    },
  }));
}
