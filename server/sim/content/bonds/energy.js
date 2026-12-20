// Currency Protocol · 能量. Membership and layers come from the player's live battle state.
import { bondActive, bondLayers, bondTier, isMember, onField, playerOps } from '../support/index.js';

const ENERGY = 'bond_x_currency_protocol_energy';

// [ASSUMED] Test balance for X, the maximum fraction of one charge refunded.
function refundLimit(layers) {
  return Math.min(1, 0.2 + 0.0035 * layers);
}

export function install(battle) {
  const active = battle.players.filter((p) => bondActive(battle, p.playerId, ENERGY));
  if (!active.length) return;

  battle.on('battleStart', () => {
    for (const { playerId } of active) {
      if (bondLayers(battle, playerId, ENERGY) < 40) continue;
      for (const unit of playerOps(battle, playerId, { fieldOnly: true })) {
        // [ASSUMED] The opening cast retains initial SP and never repeats a deployment cast.
        if (unit.commandReserveFor == null && unit.skill?.activations === 0)
          unit.skill.activate('energy', { free: true });
      }
    }
  });

  battle.on('skillEnd', ({ unit, skill, reason }) => {
    if (unit.kind !== 'op' || !onField(unit) || unit.commandReserveFor != null) return;
    if (reason === 'death' || reason === 'withdrawn' || skill.freeCast || !(skill.spCost > 0)) return;
    const tier = bondTier(battle, unit.ownerId, ENERGY);
    if (!tier || (tier === 1 && !isMember(battle, unit, ENERGY))) return;
    const limit = refundLimit(bondLayers(battle, unit.ownerId, ENERGY));
    skill.gainSp(skill.spCost * limit * battle.rng(), 'bond');
  });
}
