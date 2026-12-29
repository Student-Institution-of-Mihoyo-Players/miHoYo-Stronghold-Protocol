import { bondLayers, bondTier, isMember, onField } from '../support/index.js';
import { holdProtect, PROTECT_TICK_HOLD } from '../kits/shared/tier1.js';

const ID = 'bond_x_currency_protocol_little_giants';
const DAMAGE = 'bond:littleGiants:damage';

export function installLittleGiants(battle) {
  const bb = (battle.data.rawBond ? battle.data.rawBond(ID) : battle.data.raw?.bonds?.[ID])?.bb;
  if (!bb || !battle.players.some((p) => bondTier(battle, p.playerId, ID))) return;
  // [ASSUMED] Members cover allied characters across the shared field, excluding their own tile.
  let covered = new Map();
  battle.littleGiants = { covers: (unit) => covered.has(unit) };
  function refresh() {
    const before = covered;
    covered = new Map();
    for (const u of battle.allyUnits) {
      if (u.kind !== 'op' || !onField(u) || !isMember(battle, u, ID)) continue;
      const tier = bondTier(battle, u.ownerId, ID);
      if (!tier) continue;
      const layers = bondLayers(battle, u.ownerId, ID);
      for (const target of battle.allyUnits) {
        if (target.kind !== 'op' || !onField(target)) continue;
        const dr = Math.abs(target.tileR - u.tileR),
          dc = Math.abs(target.tileC - u.tileC);
        if (Math.max(dr, dc) !== 1 || (tier === 1 && dr + dc !== 1)) continue;
        if (layers > (covered.get(target) ?? -1)) covered.set(target, layers);
      }
    }
    for (const target of battle.allyUnits) {
      if (target.kind !== 'op') continue;
      const layers = covered.get(target);
      const active = target.findBuff(DAMAGE);
      if (layers === undefined) {
        if (active) battle.removeBuff(target, DAMAGE);
        continue;
      }
      if (!active) battle.fx('littleGiantsGain', { id: target.id, x: target.x, y: target.y });
      const dmgDealtMul = 1 + bb.damage_base + layers * bb.damage_per_stack;
      if (active?.mods?.dmgDealtMul !== dmgDealtMul)
        battle.addBuff(target, { key: DAMAGE, refresh: 'replace', mods: { dmgDealtMul } });
      // Use the native strongest-wins status so other Shelter sources can take over.
      holdProtect(
        battle,
        target,
        Math.min(bb.protect_max, bb.protect_base + layers * bb.protect_per_stack),
        PROTECT_TICK_HOLD,
      );
    }
    if (before.size !== covered.size || [...covered.keys()].some((unit) => !before.has(unit)))
      battle.emit('hsr:littleGiants', {});
  }
  refresh();
  battle.on('deploy', refresh);
  battle.on('death', ({ unit }) => {
    if (unit.kind === 'op') refresh();
  });
  battle.on('tick', refresh);
}
