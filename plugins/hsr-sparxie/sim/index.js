import { kit } from 'sp:sdk@1';

const TAG = 'plugin:hsr-sparxie';

export default function setup(sp) {
  sp.kits.register('char_x_hsr_sparxie_one', (bb) => {
    const efficiency = kit.num(bb?.punchline_efficiency, 1);
    const punchline = kit.num(bb?.punchline, 10);
    return {
      skill: {
        kind: 'instant',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 8),
        onStart({ battle, unit }) {
          unit.skillAnimUntil = Math.max(unit.skillAnimUntil ?? 0, battle.time + 0.9);
          battle.elation?.gain(unit, punchline);
          for (const target of kit.enemiesInGrid(battle, unit, null)) {
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys',
              amount: unit.s.atk * kit.num(bb?.atk_scale, 1),
              isSkill: true,
              tags: ['skill', TAG],
            });
          }
        },
      },
      install(battle, unit) {
        // The shared Elation system scales every Punchline gain of hers: Energy and skill alike.
        unit.punchlineMul = 1 + efficiency;
      },
    };
  });
}
