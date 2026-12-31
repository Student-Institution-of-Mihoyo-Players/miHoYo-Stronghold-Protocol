import { bodyInRange } from '../../body.js';

// Her own tile and the eight tiles around it.
const SURROUNDING = [-1, 0, 1].flatMap((row) => [-1, 0, 1].map((col) => [row, col]));

export function cipherKit(bb) {
  let ledger = 0;
  return {
    install(battle, unit) {
      battle.on(
        'damageApplied',
        ({ target, dmg, hpRemoved }) => {
          if (!unit.alive || !unit.deployed || target.side !== 'enemy' || dmg.type === 'true' || hpRemoved <= 0) return;
          if (battle.rangeChanged(unit)) battle.refreshRange(unit);
          if (bodyInRange(target, unit.rangeKeySet)) ledger += bb.record * hpRemoved;
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'instant',
      trigger: { rule: 'SINGLE_ENEMY', grid: SURROUNDING },
      allyTargets: false,
      endCooldown: bb.end_cooldown,
      onStart({ battle, unit, target }) {
        battle.dealDamage({
          source: unit,
          target,
          type: 'arts',
          amount: unit.s.atk * bb.atk_scale,
          isSkill: true,
          tags: ['skill', 'hsr-cipher'],
        });
        // [ASSUMED] The hit joins the record before the payout, so the record is empty after every cast.
        // A target the hit defeats takes no payout and leaves the record for the next cast.
        if (!target.alive) return;
        const amount = ledger;
        ledger = 0;
        if (amount > 0)
          battle.dealDamage({
            source: unit,
            target,
            amount,
            type: 'true',
            calculation: 'resolved',
            attackType: 'NONE',
            isSkill: true,
          });
        if (!target.alive) return;
        battle.applyStatus(target, 'fragile', { source: unit, duration: bb.duration, value: bb.vulnerability });
        battle.applyStatus(target, 'weaken', { source: unit, duration: bb.duration, value: bb.weak });
      },
    },
  };
}
