import { takeGainBonus } from './operatorTraits.js';
import { ELATION } from '../../shared/elation.js';
import { clearGardenRollOverlays } from './beastGarden.js';
import { miracles } from './elationCards.js';
import { ERR } from '../../shared/constants.js';
import { OK, fail } from './player/common.js';

const MIRACLE_CHANCE = 0.25;
const byId = new Map(miracles.map((card) => [card.id, card]));
const isAha = (rec) => rec?.charId === 'char_x_currency_roster_test_009' || /^星神[·★•]?阿哈$/.test(rec?.name);
const state = (ps) =>
  (ps.elation ??= { log: [], special: 0, bonus: 0, transfer: 0, next: {}, previous: [], serial: 0 });
// Each purchase has its own serial, including multiple copies of the same Miracle.
const pending = (row) => ['purchase', 'rebate', 'refresh', 'battle', 'perfect'].includes(row.status);

export function miracleLogView(ps) {
  const rows = ps.elation?.log ?? [];
  if (!ps.bonds[ELATION]?.active && !rows.some(pending)) return {};
  return {
    miracleLog: rows.map(({ id, serial, status, remaining }) => {
      const { name, nameEn, description, descriptionEn } = byId.get(id);
      return { id, serial, name, nameEn, description, descriptionEn, status, ...(remaining ? { remaining } : {}) };
    }),
  };
}

export function startMiracleLog(ps) {
  if (ps.elation) ps.elation.log = ps.elation.log.filter(pending);
}

function expireShopEffects(e) {
  for (const row of e.log) {
    if (row.status === 'purchase' || row.status === 'rebate') row.status = 'expired';
  }
  e.twin = e.rebate = 0;
}

export function gainAha(ps, rec, gain) {
  if (!isAha(rec) || !rec.bonds?.includes(ELATION)) return;
  const count = 1 + takeGainBonus(ps, gain);
  const e = state(ps);
  if (rec.isGolden) {
    // Preserve acquisition order when normal and elite refreshes are banked together.
    e.guarantees ??= [];
    for (let i = 1; i <= count; i++) e.guarantees.push(e.special + i);
  }
  e.special += count;
  ps.shop.freeRefreshes += count;
}
const left = (ps, five = false) => ps.hand.find((p) => p?.kind === 'chess' && (!five || ps.gd.tierOf(p.id) === 5));
const rewards = (ps, card) =>
  (card.items ?? []).map((name) =>
    Object.keys(ps.gd.raw.items ?? {}).find((id) => ps.gd.item(id)?.name === name && !ps.gd.item(id).isGolden),
  );
function available(ps, card) {
  if (card.items && !rewards(ps, card).every((id) => id && ps.m.itemPool.canGain(id))) return false;
  if (card.id === 'ascend' || card.id === 'aha')
    return ps.gd.visibleChess.some((id) => isAha(ps.gd.chess(id)) && !ps.m.chessExcluded(ps.gd.chess(id)));
  return true;
}
function replaceSlot(ps, i, id) {
  ps.shop.slots[i] = { kind: 'chess', id, basePrice: ps.gd.chessPrice(id), frozen: false, sold: false };
}
export function rollMiracles(ps, manual = false) {
  const bond = ps.bonds[ELATION];
  if (!ps.elation && !bond?.active) return;
  const e = state(ps),
    rng = ps.m.rngShop,
    slots = ps.shop.slots;
  expireShopEffects(e);
  const special = manual && e.special > 0;
  const guaranteed = special && e.guarantees?.[0] === 1;
  if (special) {
    e.special--;
    if (e.guarantees) e.guarantees = e.guarantees.filter((n) => n > 1).map((n) => n - 1);
  }
  const encore = e.log.find((row) => row.id === 'encore' && row.status === 'refresh');
  if (encore) {
    const idx = slots.findIndex((s) => s?.kind === 'chess' && !s.frozen && !s.sold);
    const id = idx >= 0 && rng.pick(encore.ids);
    if (id) {
      replaceSlot(ps, idx, id);
      if (--encore.remaining === 0) encore.status = 'done';
    }
  }
  if (!special && !bond?.active) return;
  const pool = miracles.filter(
    (c) => (c.grade === 'aha' ? special : c.grade === 3 || bond?.tier >= 2) && available(ps, c),
  );
  if (!pool.length) return;
  // A frozen cover already occupies this refresh's ordinary slot.
  if (!special && slots.some((s) => s?.miracle)) return;
  const eligible = slots
    .map((s, i) => (s && (special || (s.kind === 'chess' && !s.frozen && !s.sold)) ? i : -1))
    .filter((i) => i >= 0);
  if (!eligible.length || (!special && !rng.chance(MIRACLE_CHANCE))) return;
  const clear = eligible.filter((i) => !Object.values(ps.gardens ?? {}).some((g) => g.overlays[i]));
  const targets = special ? eligible : [rng.pick(clear.length ? clear : eligible)];
  for (const i of targets) {
    const choices = guaranteed && i === targets[0] ? pool.filter((c) => c.grade === 'aha') : pool;
    const card = rng.weighted(choices.length ? choices : pool, (c) => c.weight);
    slots[i].miracle = { id: card.id, serial: ++e.serial };
  }
}

export function miracleView(slot) {
  const cover = slot?.miracle;
  return cover ? { ...byId.get(cover.id), serial: cover.serial } : null;
}

export function onCharacterBought(ps, id) {
  const e = ps.elation;
  if (!e) return;
  if (e.rebate) ps.addFunds(e.rebate);
  const copies = e.twin || 0;
  for (const row of e.log) if (row.status === 'purchase') row.status = 'done';
  e.twin = 0;
  for (let i = 0; i < copies; i++) ps.acquireChess(id, { source: 'elation' });
}

function candidates(ps, id) {
  const existing = new Set(ps._chessLocations().map((l) => ps.gd.baseIdOf(l.piece.id)));
  const first = left(ps);
  return ps.gd.visibleChess.filter((cid) => {
    const rec = ps.gd.chess(cid);
    if (ps.m.chessExcluded(rec)) return false;
    switch (id) {
      case 'ascend':
      case 'aha':
        return isAha(rec);
      case 'player':
        return rec.bonds?.includes(ELATION) && rec.tier <= ps.shop.level;
      case 'rookie':
      case 'ace':
        return rec.tier === (id === 'ace' ? 5 : 4) && !existing.has(cid);
      case 'promote':
      case 'exchange':
        return first && rec.tier === ps.gd.tierOf(first.id) + (id === 'promote' ? 1 : 0);
      case 'purple':
      case 'gold':
        return rec.tier === (id === 'purple' ? 4 : 5);
      default:
        return false;
    }
  });
}

// Validate before charging. A failed choice leaves the same offer and funds intact.
export function buyMiracle(ps, i, serial) {
  const gate = ps._gate();
  if (gate) return gate;
  if (!Number.isInteger(i)) return fail(ERR.BAD_TARGET);
  const slot = ps.shop.slots[i],
    cover = slot?.miracle;
  if (!cover || cover.serial !== serial || slot.sold) return fail(ERR.BAD_TARGET);
  const card = byId.get(cover.id);
  if (!card || !available(ps, card)) return fail(ERR.BAD_TARGET);
  if (ps.funds < card.cost) return fail(ERR.NO_FUNDS);
  const e = state(ps),
    id = card.id,
    rng = ps.m.rngShop;
  const bench = left(ps, id === 'ascend');
  let choices;
  if (['ascend', 'aha', 'player', 'rookie', 'ace', 'promote', 'exchange', 'purple', 'gold'].includes(id)) {
    choices = candidates(ps, id);
    if (!choices.length || (['ascend', 'exchange', 'promote'].includes(id) && !bench)) return fail(ERR.BAD_TARGET);
    if ((id === 'ascend' || id === 'promote') && ps.gd.isGolden(bench.id)) {
      choices = choices
        .map((cid) => ps.gd.goldenIdOf(cid))
        .filter((cid) => cid && ps.gd.chess(cid) && !ps.m.chessExcluded(ps.gd.chess(cid)));
      if (!choices.length) return fail(ERR.BAD_TARGET);
    }
  }
  if (id === 'encore' && !e.previous.length) return fail(ERR.BAD_TARGET);
  ps.spend(card.cost);
  delete slot.miracle;
  if (card.items && id !== 'risk') for (const item of rewards(ps, card)) ps.acquireItem(item, { source: 'elation' });
  else
    switch (id) {
      case 'cash':
      case 'treat':
      case 'toss':
        ps.addFunds(id === 'cash' ? 1 : id === 'treat' ? 4 : 1 + rng.int(10));
        break;
      case 'promote':
      case 'ascend':
        ps.transformChess(bench, rng.pick(choices));
        break;
      case 'exchange': {
        const offer = ps.pushRewardOffer('elation', {
          tier: ps.gd.tierOf(bench.id),
          ids: rng.shuffle(choices).slice(0, 3),
          label: card.name,
        });
        for (const s of offer.slots) s.price = 0;
        ps._detach(ps.find(bench.uid));
        ps.removeTokensOf(bench.uid);
        ps.returnCopies(bench);
        for (const item of bench.items ?? []) ps.stow(item, { allowTemp: true });
        ps.checkItemMerges();
        break;
      }
      case 'twin':
      case 'rebate':
        e[id] = (e[id] ?? 0) + 1;
        break;
      case 'player':
      case 'aha':
      case 'rookie':
      case 'ace':
        ps.acquireChess(rng.pick(choices), { source: 'elation' });
        break;
      case 'refresh':
      case 'ten':
        ps.shop.freeRefreshes += id === 'ten' ? 10 : 1;
        break;
      case 'rest':
      case 'sleep':
        ps.lp += id === 'rest' ? 2 : 5;
        ps.m.markPublic();
        break;
      case 'purple':
      case 'gold':
        ps.shop.frozen = false;
        clearGardenRollOverlays(ps);
        ps.shop.layout = { chess: ps.shop.slots.length, item: 0 };
        for (let j = 0; j < ps.shop.slots.length; j++) replaceSlot(ps, j, rng.pick(choices));
        rollMiracles(ps);
        break;
      case 'encore':
        break;
      case 'transfer':
        e.transfer++;
        break;
      case 'plus':
      case 'super':
      case 'ultra':
        e.bonus += id === 'plus' ? 50 : id === 'super' ? 100 : 200;
        break;
      case 'study':
      case 'grow':
        ps.addLayers(ELATION, id === 'study' ? 5 : 15, { reason: 'elation', source: `bond:${ELATION}` });
        break;
      default:
        e.next[id] = (e.next[id] ?? 0) + 1;
    }
  const row = { id, serial, status: 'done' };
  if (id === 'twin') row.status = 'purchase';
  else if (id === 'rebate') row.status = 'rebate';
  else if (id === 'encore') {
    row.status = 'refresh';
    row.remaining = 2;
    row.ids = [...e.previous];
  } else if (id === 'champagne') row.status = 'perfect';
  else if (e.next[id]) row.status = 'battle';
  e.log.push(row);
  ps._afterSpend(card.cost, 'effect');
  ps.recompute();
  ps.dirty();
  return OK;
}

export function prepareElation(ps) {
  if (!ps.gd.bond(ELATION)) return;
  const e = state(ps);
  e.previous = [...ps.board.values()].filter((p) => p.kind === 'chess').map((p) => ps.gd.baseIdOf(p.id));
  expireShopEffects(e);
  e.magic = [];
  if (e.next.magic) {
    const pieces = [...ps.board.values()].filter((p) => p.kind === 'chess' && p.items?.length);
    for (let i = 0; i < e.next.magic && pieces.length; i++) {
      const most = Math.max(...pieces.map((p) => p.items.length));
      const pick = ps.m.rngShop.pick(pieces.filter((p) => p.items.length === most));
      e.magic.push(pick.uid);
      pieces.splice(pieces.indexOf(pick), 1);
    }
  }
}
export function elationInput(ps, units) {
  const e = ps.elation;
  if (!e) return {};
  for (const u of units)
    if (e.magic?.includes(u.uid) && u.items)
      u.items = u.items.map((id) => {
        const item = ps.gd.item(id),
          next = item?.upgradeChessId || item?.goldenId;
        return next && !item?.isGolden && ps.gd.item(next) ? next : id;
      });
  if (!e.bonus && !e.transfer && !Object.keys(e.next).length) return {};
  return { elation: { ...e.next, bonus: e.bonus, transfer: e.transfer } };
}
export function settleElation(ps, perfect) {
  const e = ps.elation;
  if (!e) return 0;
  for (const row of e.log) {
    if (row.status === 'battle') row.status = 'done';
    if (row.status === 'perfect') row.status = perfect ? 'done' : 'expired';
  }
  const n = e.next;
  e.next = {};
  e.magic = [];
  if (!perfect) return 0;
  for (let i = 0; i < (n.risk ?? 0); i++) {
    ps.acquireItem(rewards(ps, byId.get('risk'))[0], { source: 'elation' });
    ps.shop.freeRefreshes += 3;
  }
  return (n.champagne ?? 0) * 3 + (n.high ?? 0) * 5 + (n.low ?? 0) * 3;
}
