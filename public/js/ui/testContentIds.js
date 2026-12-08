// The test dock shows character names, while g.test accepts only chess IDs.
export function testChessOptions(chess, localize = (name) => name) {
  return Object.entries(chess ?? {})
    .filter(([, rec]) => rec?.visible && !rec.isGolden && !rec.isDiy && !rec.isHidden)
    .map(([id, rec]) => ({ id, name: localize(rec.name || id), sourceName: rec.name || id }));
}

export function resolveTestChessId(raw, options) {
  const value = String(raw ?? '').trim();
  if (!value || options.some((option) => option.id === value)) return value;
  const matches = options.filter((option) => option.name === value || option.sourceName === value);
  return matches.length === 1 ? matches[0].id : value;
}
