// Test room only. Both the editor and the server derive the same triggers from board positions.
import { frontOf } from './boardDirections.js';
import { layerGainRoom } from './constants.js';

export const blankTrial = (uid) => ({ uid, kills: 0, skills: 0, special: 0, alive: true });
// Standalone plugins use their own charIds. Numeric ids are stable roster slots.
// [ASSUMED] Placeholder projections are test inputs only, never live combat hooks.
const standalone = new Map([
  ['char_x_hsr_ashveil_one', 8],
  ['char_x_hsr_serval_one', 11],
  ['char_x_hsr_hanya_one', 13],
  ['char_x_hsr_huohuo_one', 14],
  ['char_x_hsr_acheron_one', 15],
  ['char_x_hsr_tribbie_one', 16],
  ['char_x_hsr_luocha_one', 23],
  ['char_x_hsr_the_dahlia_one', 29],
  ['char_x_hsr_trailblazer_one', 34],
  ['char_x_hsr_natasha_one', 35],
  ['char_x_hsr_firefly_one', 40],
  ['char_x_hsr_the_herta_one', 42],
  ['char_x_hsr_welt_caster', 47],
  ['char_x_hsr_boothill_one', 55],
]);
export const trialNumber = (charId) =>
  standalone.get(charId) ?? Number(charId?.match(/^char_x_currency_roster_test_(\d{3})$/)?.[1] ?? 0);

function adjacent(a, b) {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
}
function front(board, p) {
  const [row, col] = frontOf(p.row, p.col, p.dir);
  return board.find((a) => a.row === row && a.col === col);
}
// One cap per granting trait, independent for every active recipient bond.
function triggers(board) {
  const out = [];
  for (const p of board) {
    const ahead = front(board, p);
    function add(target, field, amount, limit, actor = target) {
      if (!target || !actor) return;
      const bonus = board.filter((a) => a.num === 16 && adjacent(target, a)).reduce((sum, a) => sum + 7 * a.rank, 0);
      out.push({ target, field, amount: amount * p.rank, cap: limit * p.rank + bonus, actor });
    }
    switch (p.num) {
      case 8:
        add(ahead, 'kills', 2, 32);
        break;
      case 15:
        add(p, 'kills', 1, 16);
        break;
      case 13:
        add(p, 'skills', 1, 12, ahead ?? null);
        break;
      case 23:
        add(ahead, 'skills', 1, 6);
        break;
      case 42:
        add(p, 'skills', 2, 4);
        break;
      case 47:
        add(p, 'skills', 1, 1);
        break;
      case 29:
        add(p, 'special', 1, 8);
        break;
      case 34:
        add(p, 'special', 1, 10);
        break;
      case 40:
        add(p, 'special', 1, 4);
        break;
      case 55:
        add(p, 'special', 1, 1);
        break;
    }
  }
  return out;
}
export function maximumTrial(board) {
  const rows = new Map(board.map((p) => [p.uid, blankTrial(p.uid)]));
  for (const t of triggers(board)) {
    const row = rows.get(t.actor.uid);
    row[t.field] = Math.max(row[t.field], Math.ceil(t.cap / t.amount));
  }
  return [...rows.values()];
}
export function trialGains(board, rows, bonds) {
  const byId = new Map(rows.map((x) => [x.uid, x]));
  const gains = {};
  function grantBond(id, amount) {
    if (!bonds[id]?.active) return;
    const prior = gains[id] ?? 0;
    const n = layerGainRoom((bonds[id].layers ?? 0) + prior, amount);
    if (n > 0) gains[id] = prior + n;
  }
  function grant(target, base, events, field) {
    if (!base) return;
    const bonus = field.filter((a) => a.num === 11 && front(field, a) === target).reduce((sum, p) => sum + p.rank, 0);
    for (const id of new Set(target.bonds)) grantBond(id, base + events * bonus);
  }
  for (const t of triggers(board)) {
    const n = byId.get(t.actor.uid)?.[t.field] ?? 0;
    grant(t.target, Math.min(t.cap, n * t.amount), Math.min(n, Math.ceil(t.cap / t.amount)), board);
  }
  const survivors = board.filter((p) => byId.get(p.uid)?.alive ?? true);
  for (const p of survivors) if (p.num === 14) for (const target of survivors) grant(target, p.rank, 1, survivors);
  // Match highestActivePerPair in dslMeta: every deployed Natasha triggers, even if defeated.
  const pairs = Math.floor(survivors.length / 2);
  if (!pairs) return gains;
  const layers = (id) => (bonds[id].layers ?? 0) + (gains[id] ?? 0);
  for (const p of board) {
    if (p.num !== 35) continue;
    let best = null;
    for (const id of Object.keys(bonds).sort()) {
      if (bonds[id].active && (best === null || layers(id) > layers(best))) best = id;
    }
    if (best !== null) grantBond(best, pairs * p.rank);
  }
  return gains;
}
