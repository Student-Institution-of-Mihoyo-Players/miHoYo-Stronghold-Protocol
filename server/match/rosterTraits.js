import { active, band, hotel, travelers, mark, rosterBondEvent } from './rosterBonds.js';
import { pieceBonds } from './bondsMeta.js';
import { boardOrder, pieceDir, tileKey } from './board.js';
import { DIR_VEC } from '../sim/dir.js';
import { gardenEntries, gardenState } from './beastGarden.js';

const garden = 'bond_x_currency_protocol_chimera_garden';
const gainIds = new Set([9, 17, 31, 37, 38, 43, 44, 54, 56, 58, 60]);
const standaloneGain = new Map([
  ['char_x_hsr_castorice_one', 31],
  ['char_x_hsr_black_swan_one', 54],
]);
const number = (ps, p) => {
  if (p?.kind !== 'chess') return 0;
  const id = ps.gd.chess(p.id)?.charId;
  return standaloneGain.get(id) ?? Number(id?.match(/^char_x_currency_roster_test_(\d+)$/)?.[1] ?? 0);
};
const factor = (ps, p) => (ps.gd.isGolden(p.id) ? 2 : 1);
const board = (ps) => boardOrder(ps.board).filter((x) => x.piece.kind === 'chess');
function own(ps, p, n, requireActive = true) {
  if (p?.kind !== 'chess') return;
  for (const id of pieceBonds(ps.gd, p, ps.m.rules)) ps.addLayers(id, n, { requireActive, reason: 'roster' });
}
function highest(ps, n) {
  const best = Object.keys(ps.bonds)
    .filter((id) => ps.bonds[id].active)
    .sort((a, b) => ps.bonds[b].layers - ps.bonds[a].layers)[0];
  if (best) ps.addLayers(best, n, { requireActive: true, reason: 'roster' });
}
function recruit(ps, sale) {
  const ids = Object.keys(ps.bonds).filter((id) => ps.bonds[id].count > 0);
  const max = Math.max(...ids.map((id) => ps.bonds[id].count));
  if (!ids.length) return;
  const bond = ps.m.rngMeta.pick(ids.filter((id) => ps.bonds[id].count === max));
  if (!bond) return;
  const result = ps.m.pool.roll(ps.m.rngMeta, {
    maxTier: ps.shop.level,
    filter: (id) => {
      const rec = ps.gd.chess(id);
      return (
        rec?.bonds?.includes(bond) &&
        (!sale || rec.charId !== 'char_x_currency_roster_test_028') &&
        !ps.m.chessExcluded(rec)
      );
    },
  });
  if (result) ps.acquireChess(result, { source: 'roster' });
}
function coins(ps, n) {
  for (let i = 0; i < n; i++) ps.acquireItem('chess_item_1_03_e_a', { source: 'roster' });
}
function chimera(ps, n) {
  const entry = gardenEntries(ps.gd).find((e) => e.bondId === garden);
  if (!entry) return;
  const state = gardenState(ps, garden);
  if (state.pending) return;
  ps.shop.slots.forEach((slot, i) => {
    if (n > 0 && (!slot || slot.sold) && !state.overlays[i]) {
      const species = ps.m.rngShop.weighted(entry.config.species, (s) => s.weight ?? 1);
      if (species) {
        state.overlays[i] = state.rollOverlays[i] = species.id;
        (state.giftSlots ??= [])[i] = true;
        n--;
      }
    }
  });
  ps.dirty();
}
function gain(ps, p, initial = 1) {
  const id = number(ps, p);
  if (!gainIds.has(id)) return;
  const k = id === 31 || id === 54 ? 1 : factor(ps, p);
  const bonus = id !== 43 ? (ps.round.repeatGain ?? 0) : 0;
  if (bonus) ps.round.repeatGain = 0;
  // Extra triggers add to the original action. They never recursively redispatch gain.
  const times = initial + bonus + Number(active(ps, hotel));
  for (let i = 0; i < times; i++) {
    switch (id) {
      case 9:
        ps.rosterMiracles ??= [];
        ps.rosterMiracles.push(k);
        break;
      case 17:
        chimera(ps, k);
        break;
      case 31:
        own(ps, p, 4 * k, false);
        highest(ps, 4 * k);
        break;
      case 37:
        for (let j = 0; j < k; j++) {
          const item = ps.m.rollItemId({ tier: 1 });
          if (item) ps.acquireItem(item, { source: 'roster' });
        }
        break;
      case 38:
        own(ps, p, 4 * k);
        break;
      case 43:
        ps.round.repeatGain = (ps.round.repeatGain ?? 0) + 1;
        break;
      case 44:
        coins(ps, k);
        break;
      case 54:
      case 58:
        own(ps, p, 2 * k, false);
        break;
      case 56:
        ps.anaxaTriggers = (ps.anaxaTriggers ?? 0) + 1;
        own(ps, p, Math.min(ps.anaxaTriggers, 4 * k), false);
        break;
      case 60:
        ps.shop.freeRefreshes += k;
        break;
    }
  }
}
export function rosterEvent(ps, hook, ev) {
  rosterBondEvent(ps, hook, ev);
  if (hook === 'onPrepStart' && ps.bonds[band]?.tier === 1) highest(ps, 2);
  // The standalone garrisons already grant the initial layers. Only add roster repeats here.
  if (hook === 'onGain' && ev.piece?.kind === 'chess' && standaloneGain.has(ps.gd.chess(ev.piece.id)?.charId))
    return gain(ps, ev.piece, 0);
  if (hook === 'onTraitGain') return gain(ps, ev.piece);
  if (hook === 'onSold') {
    const id = number(ps, ev.piece);
    if (id === 28) recruit(ps, true);
    if (id === 53) ps.pendingFunds += factor(ps, ev.piece);
    return;
  }
  if (hook === 'onMerge' && ev.kind === 'chess') {
    const id = number(ps, ev.piece);
    if (id === 33) ps.pushRewardOffer('merge');
    if (id === 48) {
      ps.addFunds(2);
      own(ps, ev.piece, 4, false);
    }
    return;
  }
  if (hook === 'onPrice' && ev.kind === 'chess') {
    if (number(ps, ev.slot) === 45) ev.price = 1;
    if (ps.round.jade) ev.price = 0;
  }
  if (hook === 'onBuy' && ev.kind === 'chess' && ps.round.jade) {
    const jade = ps.round.jade;
    delete ps.round.jade;
    const n = 5 * factor(ps, jade);
    own(ps, ev.piece, n);
    own(ps, jade, n);
  }
  if (!['onPrepStart', 'onPrepEnd', 'onRefresh'].includes(hook)) return;
  const field = board(ps);
  const seen = new Set();
  const holders = [
    ...field,
    ...ps.hand
      .filter((p) => p?.kind === 'chess')
      .sort((a, b) => factor(ps, b) - factor(ps, a))
      .map((piece) => ({ piece })),
  ];
  for (const { piece: p, r, c } of holders) {
    const id = number(ps, p);
    if (!id || seen.has(id)) continue;
    const k = factor(ps, p);
    if (
      r === undefined &&
      ![39, 46, 59].includes(id) &&
      !(id === 32 && k === 2) &&
      !(id === 30 && ps.bonds[garden]?.active)
    )
      continue;
    seen.add(id);
    const [dr, dc] = DIR_VEC[pieceDir(p)];
    const at = (i) => ps.board.get(tileKey(r + dr * i, c + dc * i));
    if (hook === 'onRefresh' && id === 46 && ps.round.refreshes === 1) highest(ps, 2 * k);
    if (hook === 'onPrepStart')
      switch (id) {
        case 2:
          if (k === 2 || field.filter((x) => x.r === r).length >= 3) recruit(ps, false);
          break;
        case 5:
          ps.round.jade = p;
          break;
        case 10:
          ps.trainComponents = (ps.trainComponents ?? 0) + k;
          break;
        case 18:
          for (let i = 1; i <= k; i++) gain(ps, at(i));
          break;
        case 19:
          for (let i = 0; i < k; i++) {
            const ids = [];
            for (let j = 0; j < 3; j++) {
              const item = ps.m.rollItemId({ tier: 1, exclude: ids });
              if (item) ids.push(item);
            }
            if (ids.length) ps.pushItemOffer(ids, { label: '简易装备箱' });
          }
          break;
        case 26:
          own(ps, p, 2 * k * Math.min(4, field.filter((x) => x.piece.items?.length).length));
          break;
        case 30:
          coins(ps, k);
          break;
        case 32:
          ps.shop.freeRefreshes += 2;
          break;
        case 41:
          own(ps, p, k);
          own(ps, at(1), k);
          break;
      }
    if (hook !== 'onPrepEnd') continue;
    const times = ps.bonds[travelers]?.tier >= 2 && p.items?.some((x) => x.id === mark) ? 2 : 1;
    let budget = 16;
    for (let i = 0; i < times; i++) {
      switch (id) {
        case 21:
          ps.addLayers('bond_x_currency_protocol_elation', ps.round.refreshes * k, {
            requireActive: true,
            reason: 'roster',
          });
          break;
        case 22: {
          const n = Math.min(budget, Math.floor((ps.round.spent * k) / 2));
          highest(ps, n);
          budget -= n;
          break;
        }
        case 24:
          own(ps, p, 3 * k);
          own(ps, at(-1), 3 * k);
          break;
        case 35:
          highest(ps, Math.floor(field.length / 2) * k);
          break;
        case 39:
          highest(ps, 2 * k);
          break;
        case 50:
        case 52:
        case 57:
          own(ps, p, k);
          break;
        case 51:
          if (ps.round.rosterItem) {
            if (k === 1) own(ps, p, 2);
            else for (const b of Object.keys(ps.bonds)) ps.addLayers(b, 2, { requireActive: true, reason: 'roster' });
          }
          break;
        case 59:
          highest(ps, k);
          break;
      }
    }
  }
}
