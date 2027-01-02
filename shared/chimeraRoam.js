// A four-neighbour ground component shared by prep and battle companions.
// Prefer the rally point's component; if absent, choose the largest available component.
const tileKey = (r, c) => `${r},${c}`;
const neighbors = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

export function chimeraRoamComponent(tiles, rally = null) {
  const seen = new Set(),
    allowed = new Set(tiles.map(([r, c]) => tileKey(r, c)));
  let largest = new Set();
  for (const [row, col] of tiles) {
    const start = tileKey(row, col);
    if (seen.has(start)) continue;
    const queue = [[row, col]],
      component = new Set([start]);
    seen.add(start);
    for (let i = 0; i < queue.length; i++) {
      const [r, c] = queue[i];
      for (const [dr, dc] of neighbors) {
        const key = tileKey(r + dr, c + dc);
        if (!allowed.has(key) || seen.has(key)) continue;
        seen.add(key);
        component.add(key);
        queue.push([r + dr, c + dc]);
      }
    }
    if (rally && component.has(tileKey(rally.row, rally.col))) return component;
    if (component.size > largest.size) largest = component;
  }
  return largest;
}
