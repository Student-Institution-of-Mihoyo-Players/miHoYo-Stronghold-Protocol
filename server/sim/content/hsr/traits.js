// Shared pieces of character traits: capped layer gains and equipment an operator counts as carrying.
import { gainLayers, unitBonds } from '../support/index.js';
import { shareItem } from '../items/battle.js';

export function installTraits(battle) {
  // Plugin kits cannot import these modules.
  /**
   * "使自身已激活的羁绊层数+n（每回合至多叠加cap层）": `gain` layers on every active bond of `unit`. The cap counts per
   * bond, per unit and per `key` (default `id`, the plugin's own id), survives a redeployment, and is raised by
   * `hsrLayerCap` buffs (Tribbie). Extra layers another effect adds to the gain (the `layerGain` hook) do not use the
   * cap up. `source` is the unit whose trait it is. Returns the layers added over all bonds.
   */
  battle.traitLayers = (unit, { id, key = id, gain, cap = Infinity, source = unit } = {}) =>
    unit && id
      ? gainLayers(battle, {
          playerId: unit.ownerId,
          bonds: unitBonds(unit),
          n: gain,
          cap,
          capKey: `${key}:${unit.id}`,
          reason: id,
          source,
        })
      : 0;
  /** Ids of the bonds `unit` belongs to, those from equipment (变形同构体) included. */
  battle.bondsOf = (unit) => [...unitBonds(unit)];
  /** `unit` counts as carrying `itemId` for the rest of the battle. Returns a function that takes it back, or null. */
  battle.shareItem = (unit, itemId) => shareItem(battle, unit, itemId);
}
