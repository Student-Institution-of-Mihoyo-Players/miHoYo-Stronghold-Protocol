// Where a bond's layers came from: a display-only book kept beside the layer counts. No rule reads it.
//
// A source key is `<kind>:<id>`: chess (an operator's 特质, talent or skill), token, item, band (strategy), bond (a bond's
// own effect), choice (机变 card), or the bare `test` / `other`. A book is { [bondId]: { [sourceKey]: layers } }.
// Both writers of the counts note it: PlayerState.addLayers (prep) and Battle.addLayers (in battle; its gains reach the
// match in the result's `layerSources`).

/** Different sources kept per bond; later ones join `other`. */
export const LAYER_SOURCES_MAX = 60;
export const OTHER_SOURCE = 'other';

const KEY = /^(?:(?:chess|token|item|band|bond|choice):[A-Za-z0-9_\-.@]{1,80}|test|other)$/;
export const isLayerSource = (key) => typeof key === 'string' && KEY.test(key);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const keyOf = (kind, id) => {
  const key = `${kind}:${id}`;
  return isLayerSource(key) ? key : OTHER_SOURCE;
};

/** Add `n` layers of `bondId` from one source to a book. */
export function noteLayers(book, bondId, key, n) {
  if (!(n > 0) || !Number.isFinite(n)) return;
  const row = Object.hasOwn(book, bondId) ? book[bondId] : (book[bondId] = {});
  let k = isLayerSource(key) ? key : OTHER_SOURCE;
  if (!Object.hasOwn(row, k) && Object.keys(row).length >= LAYER_SOURCES_MAX) k = OTHER_SOURCE;
  row[k] = (row[k] ?? 0) + n;
}

/**
 * Add a finished battle's gain: `add` is what the count really grew by, `sources` the battle's row for that bond. The
 * parts never exceed `add`; what they leave unexplained is `other`.
 */
export function noteBattleLayers(book, bondId, add, sources) {
  let left = add;
  for (const [key, value] of Object.entries(isObj(sources) ? sources : {})) {
    const n = Math.min(left, Math.floor(Number(value) || 0));
    if (!(n > 0) || !isLayerSource(key)) continue;
    noteLayers(book, bondId, key, n);
    left -= n;
  }
  noteLayers(book, bondId, OTHER_SOURCE, left);
}

/** Copy of a book, safe to add to. */
export const copyLayerBook = (book) =>
  Object.fromEntries(Object.entries(book || {}).map(([bondId, row]) => [bondId, { ...row }]));

/** The key of a prep effect's `ctx.source` (server/match/effectsMeta.js). */
export function prepLayerSource(source) {
  if (!isObj(source)) return OTHER_SOURCE;
  if (source.kind === 'item' && source.piece?.id) return keyOf('item', source.piece.id);
  if (source.piece?.kind === 'chess') return keyOf('chess', source.piece.id);
  if (source.kind === 'band') return keyOf('band', source.bandId);
  if (source.kind === 'bond') return keyOf('bond', source.bondId);
  if (source.kind === 'choice' && source.card?.id) return keyOf('choice', source.card.id);
  return OTHER_SOURCE;
}

/** The key of an in-battle gain: its reason first (a bond's or strategy's effect also names a unit), then its unit. */
export function battleLayerSource({ reason = '', source = null, bondId, bandId = null }) {
  if (reason === 'band' && bandId) return keyOf('band', bandId);
  if (reason === 'bond' || String(reason).startsWith('bond:')) return keyOf('bond', bondId);
  const unit = source?.kind === 'token' && source.ownerUnit ? source.ownerUnit : source;
  if (unit?.side === 'ally' && unit.defId) return keyOf(unit.kind === 'token' ? 'token' : 'chess', unit.defId);
  return OTHER_SOURCE;
}
