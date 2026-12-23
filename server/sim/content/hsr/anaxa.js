import { COLS } from '../../constants.js';

export function anaxaKit() {
  let bounces = 0;
  const enemies = (battle, unit) =>
    battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).filter((e) => e.alive && e.deployed && e.hp > 0);
  return {
    install(battle, unit) {
      const options = { owner: unit };
      battle.on(
        'attack',
        ({ attacker, isSkill }) => {
          if (attacker === unit && !isSkill) bounces = 0;
        },
        options,
      );
      battle.on(
        'deploy',
        ({ unit: arrived }) => {
          if (arrived === unit) bounces = 0;
        },
        options,
      );
      battle.on(
        'skillStart',
        ({ unit: caster }) => {
          if (!unit.alive || !unit.deployed || caster.kind !== 'op' || caster.side !== unit.side || !caster.deployed)
            return;
          if (battle.rangeChanged(unit)) battle.refreshRange(unit);
          if (caster !== unit && !unit.rangeKeySet.has(caster.tileR * COLS + caster.tileC)) return;
          // [ASSUMED] One roll per cast for the whole area.
          const targets = enemies(battle, unit);
          if (targets.length && battle.rng() < 0.5)
            for (const enemy of targets) battle.applyStatus(enemy, 'palsy', { value: 1, source: unit });
        },
        options,
      );
    },
    skill: {
      kind: 'instant',
      trigger: 'SINGLE_ENEMY',
      allyTargets: false,
      endCooldown: 4,
      onStart({ battle, unit, target }) {
        let victim = target,
          from = unit;
        for (let i = 0; i < 4; i++) {
          if (i) {
            // [ASSUMED] Prefer another target, repeat on a lone survivor.
            const pool = enemies(battle, unit);
            victim = pool.find((e) => e !== victim) ?? pool[0];
            if (!victim || !unit.alive || !unit.deployed) break;
            bounces++;
          }
          battle.fx('anaxaShot', {
            x: victim.x,
            y: victim.y,
            from: from.id,
            to: victim.id,
            bounce: i,
            startX: from.x,
            startY: from.y,
          });
          from = victim;
          battle.dealDamage({
            source: unit,
            target: victim,
            type: 'phys',
            amount: unit.s.atk * 0.5 * (1 + 0.05 * bounces),
            isSkill: true,
            tags: ['skill', 'anaxa'],
          });
        }
      },
    },
  };
}
