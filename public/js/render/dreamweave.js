// Persistent threads use the same snapshot and interpolated positions as the operators.
const STRANDS = [
  [0.105, 0x814bff, 0.2],
  [0.048, 0xde88ff, 0.58],
  [0.016, 0xffedff, 0.95],
];

export function drawDreamweave(g, links, units, cam, time, reducedMotion) {
  g.clear();
  if (!Array.isArray(links)) return;
  for (const link of links) {
    if (!Array.isArray(link)) continue;
    const a = units.get(link[0]),
      b = units.get(link[1]) ?? (link.length === 4 ? { x: link[2], y: link[3] } : null);
    if (!a || !b) continue;
    const p = cam.project(a.x, a.y, 0.08),
      q = cam.project(b.x, b.y, 0.08);
    const scale = (p.s + q.s) / 2;
    for (const [width, color, opacity] of STRANDS)
      g.lineStyle(Math.max(1, scale * width), color, opacity)
        .moveTo(p.x, p.y)
        .lineTo(q.x, q.y);
    // Two glints travel in opposite directions, meeting at the midpoint.
    const phase = reducedMotion ? 0.25 : (time * 0.5) % 1;
    g.lineStyle(0);
    for (const t of [phase, 1 - phase]) {
      const x = p.x + (q.x - p.x) * t,
        y = p.y + (q.y - p.y) * t;
      const r = scale * 0.045;
      g.beginFill(0xfff4ff, 0.9)
        .drawPolygon([x - r, y, x, y - 2 * r, x + r, y, x, y + 2 * r])
        .endFill();
    }
  }
}
