// Currency Protocol · 能量. Membership and layers come from the player's live battle state.
import { bondActive, bondLayers, bondTier, isMember, onField, playerOps } from '../support/index.js';

const ENERGY = 'bond_x_currency_protocol_energy';

// [ASSUMED] Even at extreme layer counts, refund at most the SP spent.
function refundLimit(layers) {
  return Math.min(1, 0.1 + 0.002 * layers);
}

export function install(battle) {
  const active = battle.players.filter((p) => bondActive(battle, p.playerId, ENERGY));
  if (!active.length) return;

  battle.on('battleReady', () => {
    for (const { playerId } of active) {
      if (bondLayers(battle, playerId, ENERGY) < 40) continue;
      for (const unit of playerOps(battle, playerId, { fieldOnly: true })) {
        const { skill } = unit;
        if (unit.commandReserveFor != null || !skill) continue;
        // [ASSUMED] Full SP includes all charges. Normal skill triggers decide when to spend it.
        skill.gainSp(skill.maxCharges * skill.spCost - skill.spTotal, 'bond');
      }
    }
  });

  battle.on('skillEnd', ({ unit, skill, reason }) => {
    if (unit.kind !== 'op' || !onField(unit) || unit.commandReserveFor != null) return;
    if (reason === 'death' || reason === 'withdrawn' || !(skill.spSpent > 0)) return;
    const tier = bondTier(battle, unit.ownerId, ENERGY);
    if (!tier || (tier === 1 && !isMember(battle, unit, ENERGY))) return;
    const limit = refundLimit(bondLayers(battle, unit.ownerId, ENERGY));
    skill.gainSp(skill.spSpent * limit * battle.rng(), 'bond');
  });
}
