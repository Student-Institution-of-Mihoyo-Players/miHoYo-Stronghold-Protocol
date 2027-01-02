// Data-driven Chimera shop state. A garden is declared on a bond record; species and
// battle effects belong to content, while this module owns only the shared economy rules.

import { BOND_LAYER_CAP, layerGainRoom } from '../../shared/constants.js';
import { canPlace, parseKey, tileKey } from './board.js';

export function freeGardenTile(ps, row, col) {
  return (
    canPlace(ps.deployMap(), 'melee', row, col) &&
    !ps.board.has(tileKey(row, col)) &&
    !ps.commandMarks?.some(
      (m) =>
        m.enemyId === 'enemy_9038_achest' && m.row === row && m.col === col && (m.persistent || m.round === ps.m.round),
    )
  );
}

// [ASSUMED] A rally point reserves one empty ground tile without using population.
// Start near the middle so autoplay and players who leave it alone still get their companions.
function syncRally(ps, state, active) {
  if (!active) {
    state.rally = null;
    return;
  }
  if (state.rally && freeGardenTile(ps, state.rally.row, state.rally.col)) return;
  const distance = ([r, c]) => Math.abs(r - 10.5) + Math.abs(c - 6);
  const tile = [...ps.deployMap().keys()]
    .map(parseKey)
    .filter(([r, c]) => freeGardenTile(ps, r, c))
    .sort((a, b) => distance(a) - distance(b))[0];
  state.rally = tile ? { row: tile[0], col: tile[1] } : null;
}

export function gardenEntries(gd) {
  return gd.bondIds.flatMap((bondId) => {
    const config = gd.bond(bondId)?.garden;
    if (!config || !Array.isArray(config.species) || !config.species.length) return [];
    return [{ bondId, config }];
  });
}

export function gardenState(ps, bondId) {
  const state = (ps.gardens[bondId] ||= {
    rewardsGranted: 0,
    pending: 0,
    firstGranted: false,
    inventory: {},
    overlays: [],
    rollOverlays: [],
  });
  state.rollOverlays ??= [];
  return state;
}

function pickSpecies(config, rng) {
  const species = config.species.filter((s) => s && typeof s.id === 'string' && s.id && (s.weight ?? 1) > 0);
  return rng.weighted(species, (s) => s.weight ?? 1)?.id ?? null;
}

// Free single-slot covers use the same claim and refresh path as rolled Chimeras.
export function fillEmptyGardenSlots(ps, bondId, amount) {
  const config = ps.gd.bond(bondId)?.garden;
  if (!config?.species?.length) return;
  const state = gardenState(ps, bondId);
  for (let i = 0; i < ps.shop.slots.length && amount > 0; i++) {
    const slot = ps.shop.slots[i];
    if ((slot && !slot.sold) || state.overlays[i] || state.rollOverlays[i]) continue;
    const id = pickSpecies(config, ps.m.rngShop);
    if (!id) break;
    state.overlays[i] = state.rollOverlays[i] = id;
    amount--;
  }
  autoClaimGardenOverlays(ps);
  ps.dirty();
}

function autoClaimGardenOverlays(ps) {
  if ((ps.isBot || ps.autoplay) && !ps._claimingChimeras) {
    ps._claimingChimeras = true;
    try {
      for (const { bondId } of gardenEntries(ps.gd)) {
        const state = gardenState(ps, bondId);
        let limit = 128;
        // loop-cap: at most 128 automatic claims for this bond.
        while (limit-- > 0) {
          const slot = state.overlays.findIndex(Boolean);
          if (slot < 0 || !claimGarden(ps, bondId, slot)) break;
        }
      }
    } finally {
      ps._claimingChimeras = false;
    }
  }
}

/** Draw only the visible covers. The shop's underlying slots are never replaced. */
export function drawGardenOverlays(ps, { rolled = false } = {}) {
  for (const { bondId, config } of gardenEntries(ps.gd)) {
    const state = gardenState(ps, bondId);
    const count = ps.shop.slots.length;
    if (rolled && (ps.bonds[bondId]?.tier ?? 0) >= (config.overlayTier ?? 2)) {
      state.rollOverlays = Array.from({ length: count }, () =>
        ps.m.rngShop.chance(config.overlayChance ?? 0) ? pickSpecies(config, ps.m.rngShop) : null,
      );
    } else if (rolled) {
      state.rollOverlays = Array(count).fill(null);
    }
    if (state.pending > 0) {
      state.overlays = Array.from({ length: count }, () => pickSpecies(config, ps.m.rngShop));
    } else if (rolled) {
      state.overlays = [...state.rollOverlays];
    }
  }
  autoClaimGardenOverlays(ps);
  ps.dirty();
}

// Purchases are separate from character gain traits (gifts, repeated traits and merges).
export function onGardenPurchase(ps, rec) {
  for (const { bondId, config } of gardenEntries(ps.gd)) {
    if (config.purchaseLayers && rec.bonds?.includes(bondId))
      ps.addLayers(bondId, config.purchaseLayers, { reason: 'gardenPurchase', source: 'bond:' + bondId });
  }
}

export function syncGardens(ps, battleGains = null) {
  for (const { bondId, config } of gardenEntries(ps.gd)) {
    const state = gardenState(ps, bondId);
    if (config.rallyRadius && !battleGains) syncRally(ps, state, ps.bonds[bondId]?.active);
    // Sample battle-only layers before conversion or expiry. Only the milestone high-water mark persists.
    const band = battleGains && ps.bonds.bond_x_currency_protocol_girls_band;
    const base = Math.max(ps.bonds[bondId]?.layers ?? 0, ps.layers[bondId] ?? 0);
    const effective = Math.max(base, band?.active && band.tier === 2 ? band.layers : 0);
    const cap = BOND_LAYER_CAP > 0 ? BOND_LAYER_CAP : Infinity;
    const start = Math.min(cap, effective);
    const temp = Math.min(1e4, Math.max(0, Math.floor(battleGains?.tempLayerGains?.[bondId] ?? 0)));
    const gains = Math.max(0, Math.floor(battleGains?.layerGains?.[bondId] ?? 0));
    // Only sample the effective count for rewards. Normal settlement still credits the real gains.
    const total = start + layerGainRoom(start, gains + temp);
    const earned = Math.floor(total / config.progressGoal);
    let added = 0;
    if (ps.bonds[bondId]?.active && earned > state.rewardsGranted) {
      added += earned - state.rewardsGranted;
      state.pending += earned - state.rewardsGranted;
      state.rewardsGranted = earned;
    }
    if (ps.bonds[bondId]?.active && !state.firstGranted) {
      state.firstGranted = true;
      state.pending++;
      added++;
    }
    if (state.pending && (added || !state.overlays.some(Boolean))) drawGardenOverlays(ps);
  }
}

export function claimGarden(ps, bondId, slot) {
  const entry = gardenEntries(ps.gd).find((g) => g.bondId === bondId);
  const state = ps.gardens[bondId];
  if (!entry || !state || !Number.isInteger(slot) || slot < 0 || slot >= ps.shop.slots.length) return false;
  const id = state.overlays[slot];
  if (!id || !entry.config.species.some((s) => s.id === id)) return false;
  state.inventory[id] = (state.inventory[id] ?? 0) + 1;
  if (state.pending > 0) {
    state.pending--;
    if (state.pending) drawGardenOverlays(ps);
    else state.overlays = [...state.rollOverlays];
  } else {
    state.overlays[slot] = null;
    state.rollOverlays[slot] = null;
    // [ASSUMED] Free shop purchases grant layers. Milestone picks never feed themselves.
    if (entry.config.purchaseLayers)
      ps.addLayers(bondId, entry.config.purchaseLayers, { reason: 'chimeraPurchase', source: 'bond:' + bondId });
  }
  ps.dirty();
  return true;
}

/** Keep covers aligned when shop level-ups insert chess slots before item slots. */
export function resizeGardenOverlays(ps, oldChess, newChess, oldCount, count) {
  for (const { bondId, config } of gardenEntries(ps.gd)) {
    const state = gardenState(ps, bondId);
    for (const name of ['overlays', 'rollOverlays']) {
      const before = state[name];
      state[name] = [...before.slice(0, oldChess), ...Array(newChess - oldChess).fill(null), ...before.slice(oldChess)];
      state[name].length = count;
      for (let i = 0; i < count; i++) state[name][i] ??= null;
    }
    if (state.pending) {
      for (let i = oldChess; i < newChess; i++) state.overlays[i] = pickSpecies(config, ps.m.rngShop);
      for (let i = oldCount + newChess - oldChess; i < count; i++) {
        state.overlays[i] = pickSpecies(config, ps.m.rngShop);
      }
    }
  }
}

/** A combat-start clear removes only roll covers whose underlying cards were cleared. */
export function clearGardenRollOverlays(ps) {
  for (const { bondId } of gardenEntries(ps.gd)) {
    const state = gardenState(ps, bondId);
    for (let i = 0; i < state.rollOverlays.length; i++) {
      if (ps.shop.slots[i]) continue;
      state.rollOverlays[i] = null;
      if (!state.pending) state.overlays[i] = null;
    }
  }
}

export function gardenView(ps) {
  return gardenEntries(ps.gd).map(({ bondId, config }) => {
    const state = gardenState(ps, bondId);
    const speciesView = (s) => ({
      id: s.id,
      name: s.name,
      nameEn: s.nameEn,
      description: s.description,
      descriptionEn: s.descriptionEn,
      visual: s.visual,
      roam: s.roam,
      speech: s.battle?.speech,
      battle: s.battle
        ? { cadence: s.battle.cadence, targetSide: s.battle.targetSide, area: s.battle.area, effect: s.battle.effect }
        : null,
    });
    const species = config.species.map(speciesView);
    return {
      bondId,
      ...(config.rallyRadius ? { rally: state.rally ? { ...state.rally, radius: config.rallyRadius } : null } : {}),
      progress: ps.bonds[bondId]?.layers ?? ps.layers[bondId] ?? 0,
      goal: config.progressGoal,
      pending: state.pending,
      active: !!ps.bonds[bondId]?.active,
      inventory: { ...state.inventory },
      species,
      overlays: state.overlays.map((id) => species.find((s) => s.id === id) ?? null),
    };
  });
}

/** A Chimera is battle content, never a deployable unit or a shared-pool piece. */
export function gardenBattleInput(ps) {
  const out = [];
  for (const { bondId, config } of gardenEntries(ps.gd)) {
    if (!ps.bonds[bondId]?.active) continue;
    const { inventory, rally } = gardenState(ps, bondId);
    if (config.rallyRadius && !rally) continue;
    for (const species of config.species) {
      const count = Math.min(32, Math.max(0, Math.trunc(inventory[species.id] ?? 0)));
      for (let i = 0; i < count; i++)
        out.push({
          key: `${bondId}:${species.id}:${i}`,
          bondId,
          speciesId: species.id,
          ...(rally ? { rally: { ...rally, radius: config.rallyRadius } } : {}),
          visual: species.visual,
          battle: species.battle,
        });
    }
  }
  return out;
}
