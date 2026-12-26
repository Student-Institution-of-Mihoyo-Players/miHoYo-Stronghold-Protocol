// A single short cue on entering coverage, anchored to the moving recipient.
export function updateGiantGain(v, x, y, s, t) {
  const f = Math.max(0, (t - v.giantGainAt) / 0.86);
  if (f >= 1) {
    v.giantGain?.destroy();
    v.giantGain = null;
    v.giantGainAt = null;
    return;
  }
  if (!v.giantGain) {
    v.giantGain = new v.P.Graphics();
    v.hud.addChild(v.giantGain);
  }
  const g = v.giantGain;
  const rise = 1 - (1 - f) ** 3;
  g.clear();
  g.position.set(x, y);
  g.scale.set(s / 100);
  g.alpha = Math.min(1, f * 7, (1 - f) * 3);
  const r = 20 + rise * 25;
  g.lineStyle(2, 0x87ffcd, 0.7 * (1 - f)).drawEllipse(0, 0, r, r * 0.32);
  g.lineStyle(0);
  const cy = -6 - rise * 28;
  const shield = [-13, -9, 0, -13, 13, -9, 12, 3, 9, 8, 0, 14, -9, 8, -12, 3];
  g.lineStyle(1.8, 0xbaffeb, 1)
    .beginFill(0x10534e, 0.94)
    .drawPolygon(shield.map((n, i) => (i % 2 ? n + cy : n)))
    .endFill();
  g.lineStyle(0)
    .beginFill(0x72efbb, 0.65)
    .drawPolygon([-10, cy - 6, -7, cy + 4, 0, cy + 11, 7, cy + 4, 10, cy - 6, 0, cy + 5])
    .endFill();
  const top = cy - 8 - 5 * rise;
  g.beginFill(0xffde85)
    .drawPolygon([0, top - 4, 8, top + 6, 3, top + 5, 3, top + 13, -3, top + 13, -3, top + 5, -8, top + 6])
    .endFill();
  for (const side of [-1, 1]) {
    const dx = side * (12 + rise * 11),
      dy = cy + side * 5;
    g.beginFill(0xffefb5)
      .drawPolygon([dx, dy - 5, dx + 2, dy, dx, dy + 5, dx - 2, dy])
      .endFill();
  }
}
