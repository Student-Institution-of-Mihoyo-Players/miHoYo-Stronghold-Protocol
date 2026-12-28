import { kit } from 'sp:sdk@1';

const DOT = 'bond_x_currency_protocol_damage_over_time';
const SHOCK = 'plugin:hsr-kafka:shock';

export default function setup(sp) {
  sp.kits.register('char_x_hsr_kafka_one', (bb, chess) => {
    const perStep = chess?.isGolden ? kit.num(bb?.step_elite, 0.02) : kit.num(bb?.step_normal, 0.01);
    const stepLayers = Math.max(1, kit.num(bb?.step_layers, 5));
    const maxTargets = kit.num(bb?.max_targets, 3);

    return {
      trait: {
        onEachHit(battle, unit, victim, hit) {
          if (!victim?.alive || victim.side !== 'enemy' || hit?.kind !== 'main' || hit.isSkill) return;
          battle.applyDot(victim, {
            key: `${SHOCK}:${unit.id}`,
            source: unit,
            type: 'phys',
            atkRatio: kit.num(bb?.dot_ratio, 0.5),
            ticks: Math.max(1, Math.round(kit.num(bb?.dot_duration, 2))),
            tags: ['shock'],
          });
        },
      },
      skill: {
        kind: 'charges',
        charges: kit.num(bb?.charges, 2),
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 5),
        onStart({ battle, unit }) {
          unit.skillAnimUntil = Math.max(unit.skillAnimUntil ?? 0, battle.time + 0.9);
          const targets = kit.enemiesInGrid(battle, unit, null, { n: maxTargets });
          for (const target of targets)
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys',
              amount: unit.s.atk * kit.num(bb?.atk_scale, 0.5),
              isSkill: true,
              tags: ['skill', 'plugin:hsr-kafka'],
            });
          const layers = battle.getPlayer(unit.ownerId)?.bonds?.[DOT]?.layers ?? 0;
          const scale = kit.num(bb?.detonate_ratio, 1) + perStep * Math.floor(layers / stepLayers);
          // Her own trigger. The bond's two-member trigger is separate and still follows the cast.
          battle.detonateDots(
            targets.filter((t) => t.alive),
            scale,
          );
        },
      },
    };
  });
}
