import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_evanescia_one';
const PLUGIN = 'plugin:hsr-evanescia';

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const ratio = kit.num(bb?.energy_ratio, 0.1);
    const maxTargets = kit.num(bb?.max_targets, 3);
    const atkScale = kit.num(bb?.atk_scale, 3);

    function recover(unit, lost) {
      if (unit.alive && unit.deployed) kit.giveSp(unit, lost * ratio, 'talent');
    }

    return {
      // "Max Energy counts as 60" is three charges (maxChargeTime) of 20 SP.
      skill: {
        kind: 'charges',
        // A ground enemy inside her range opens the skill, which also hits flying enemies there (as Mydei's does).
        trigger: { rule: 'SEARCH', rangeOnly: true, canHitFly: false },
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 6),
        onStart({ battle, unit }) {
          unit.skillAnimUntil = Math.max(unit.skillAnimUntil ?? 0, battle.time + 0.9);
          for (const target of kit.enemiesInGrid(battle, unit, null, { n: maxTargets }))
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys', // [ASSUMED] same type as her basic attack
              amount: unit.s.atk * atkScale,
              isSkill: true,
              tags: ['skill', PLUGIN],
            });
        },
      },
      install(battle, unit) {
        // [ASSUMED] Allied characters are her own player's operators, herself included. Summons do not count.
        // Recovering Energy is never a loss, so this cannot feed itself.
        battle.on(
          'spLoss',
          ({ unit: ally, amount }) => {
            if (ally?.kind === 'op' && ally.side === 'ally' && ally.ownerId === unit.ownerId) recover(unit, amount);
          },
          { owner: unit },
        );
        battle.on(
          'hsr:punchlineLoss',
          ({ ownerId, amount }) => {
            if (ownerId === unit.ownerId) recover(unit, amount);
          },
          { owner: unit },
        );
      },
    };
  });
}
