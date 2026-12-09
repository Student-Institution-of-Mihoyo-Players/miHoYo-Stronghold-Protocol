// The test dock shows character names and IDs, while g.test accepts only chess IDs.
export function testChessOptions(chess, localize = (name) => name) {
  return Object.entries(chess ?? {})
    .filter(([id, rec]) => {
      if (!rec || rec.isDiy || rec.isHidden) return false;
      if (!rec.isGolden) return rec.visible;
      // Plugin elite forms are not shop-visible, but the test console can grant them directly.
      return id.startsWith('chess_x_') && id.endsWith('_b') && chess[id.replace(/_b$/, '_a')]?.visible === true;
    })
    .map(([id, rec]) => ({ id, name: localize(rec.name || id), sourceName: rec.name || id }));
}

export const testChessOptionLabel = (option) => `${option.name} (${option.id})`;

export function resolveTestChessId(raw, options) {
  const value = String(raw ?? '').trim();
  if (!value || options.some((option) => option.id === value)) return value;
  const selected = options.find((option) => testChessOptionLabel(option) === value);
  if (selected) return selected.id;
  const matches = options.filter((option) => option.name === value || option.sourceName === value);
  return matches.length === 1 ? matches[0].id : value;
}
