// The test dock shows character names and IDs, while g.test accepts only chess IDs.
export function testChessOptions(chess, localize = (name) => name, rawChess = chess) {
  return Object.entries(chess ?? {})
    .filter(([id, rec]) => {
      if (!rec || rec.isDiy || rec.isHidden) return false;
      if (!rec.isGolden) return rec.visible;
      // Elite forms are not shop-visible, but the test console can grant them directly.
      return id.endsWith('_b') && chess[id.replace(/_b$/, '_a')]?.visible === true;
    })
    .map(([id, rec]) => ({
      id,
      name: localize(rec.name || id),
      sourceName: rawChess?.[id]?.name || rec.name || id,
      isGolden: !!rec.isGolden,
    }));
}

export const testChessOptionLabel = (option, eliteName = 'Elite') =>
  `${option.name}${option.sourceName !== option.name ? ` / ${option.sourceName}` : ''}${option.isGolden ? ` · ${eliteName}` : ''} (${option.id})`;

export function resolveTestChessId(raw, options) {
  const value = String(raw ?? '').trim();
  if (!value || options.some((option) => option.id === value)) return value;
  const selected = options.find((option) => value.endsWith(` (${option.id})`));
  if (selected) return selected.id;
  const matches = options.filter((option) => option.name === value || option.sourceName === value);
  const normal = matches.filter((option) => !option.isGolden);
  return normal.length === 1 ? normal[0].id : value;
}
