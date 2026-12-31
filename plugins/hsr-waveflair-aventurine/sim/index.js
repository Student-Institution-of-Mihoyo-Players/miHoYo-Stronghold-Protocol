import { kit } from 'sp:sdk@1';

const TAG = 'plugin:hsr-waveflair-aventurine';
const AHA = 'hsr_waveflair_aventurine_aha';

export default function setup(sp) {
  sp.kits.register('char_x_hsr_waveflair_aventurine_one', (bb) => {
    const scale = kit.num(bb?.atk_scale, 3);
    const perPoint = kit.num(bb?.punchline_scale, 0.01);
    const ahaScale = kit.num(bb?.aha_scale, 1);

    /** The Punchline the Elation formula counts, with the extra points of the Shared Punchline Miracle. */
    function punchline(battle, unit) {
      const team = battle.elation?.teams.get(unit.ownerId);
      return team ? team.points + (team.until ? team.shared : 0) : 0;
    }

    return {
      skill: {
        kind: 'instant',
        // The exact range, so no cast starts without an enemy the skill can hit.
        trigger: { rule: 'SEARCH', rangeOnly: true, canHitFly: true },
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 5),
        onStart({ battle, unit, reason }) {
          unit.skillAnimUntil = Math.max(unit.skillAnimUntil ?? 0, battle.time + 0.9);
          const base = scale + (reason === AHA ? ahaScale : 0);
          for (const target of kit.enemiesInGrid(battle, unit, null)) {
            // Tagged hits are Elation DMG even without the bond. The multiplier applies to the Elation base, never to ATK.
            const elationScale = base + perPoint * punchline(battle, unit);
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys', // [ASSUMED] same type as his basic attack
              amount: unit.s.atk * elationScale,
              elationScale,
              isSkill: true,
              tags: ['skill', 'elation', TAG],
            });
          }
        },
      },
      install(battle, unit) {
        battle.on(
          'hsr:ahaMoment',
          ({ ownerId }) => {
            if (ownerId !== unit.ownerId || !unit.alive || !unit.deployed) return;
            // [ASSUMED] Control effects that stop casting also stop this one. It is lost, not postponed.
            if (!unit.canAct || unit.s.flags.silence) return;
            unit.skill.activate(AHA, { extra: true, preserveCooldown: true });
          },
          // After the bond has closed the old Aha Instant and opened this one, so the live Punchline is right.
          { owner: unit, priority: -1 },
        );
      },
    };
  });
}
