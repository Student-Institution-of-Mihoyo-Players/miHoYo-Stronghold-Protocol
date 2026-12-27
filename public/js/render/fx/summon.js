function star(g, x, y, r, color, alpha = 1) {
  const d = r * 0.24;
  g.beginFill(color, alpha)
    .drawPolygon([
      x,
      y - r,
      x + d,
      y - d,
      x + r * 0.82,
      y,
      x + d,
      y + d,
      x,
      y + r,
      x - d,
      y + d,
      x - r * 0.82,
      y,
      x - d,
      y - d,
    ])
    .endFill();
}

export function updateSummonBadge(v, show, x, y, width, t) {
  const { P, hud, summonCounts: counts } = v;
  if (!show || !counts) {
    if (v.summonBadge) v.summonBadge.visible = false;
    return 0;
  }
  if (!v.summonBadge) {
    const badge = (v.summonBadge = new P.Container());
    hud.addChild(badge);
    const bg = new P.Graphics();
    const glyph = new P.Graphics();
    // A split fletching and a second chevron keep the downward direction clear at HUD size.
    glyph
      .beginFill(0xffffff)
      .drawPolygon([-19, 2, -13, 4, -7, 2, -8, 5, -13, 7, -18, 5])
      .drawPolygon([-19, 6, -13, 9, -7, 6, -8, 10, -13, 14, -18, 10])
      .endFill();
    const label = new P.Text('', { fontFamily: 'Arial', fontWeight: 'bold', fontSize: 12, fill: 0xffffff });
    label.resolution = 2;
    label.anchor.set(0.5);
    label.position.set(8, 8);
    badge.addChild(bg, glyph, label);
    v.summonBg = bg;
    v.summonLabel = label;
    v.summonGlyph = glyph;
  }
  const badge = v.summonBadge;
  badge.visible = true;
  const [n, max] = counts;
  const pulse = v.summonPulseAt != null ? Math.min(1, Math.max(0, 1 - (t - v.summonPulseAt) / 0.23)) : 0;
  const color = n >= max ? 0xffcf63 : 0xa1eaff;
  const text = n + '/' + max;
  if (v.summonLabel.text !== text) {
    v.summonLabel.text = text;
    // Reserve room for the glyph and padding independently of measured text width.
    const pillWidth = Math.max(44, Math.ceil(v.summonLabel.width) + 26);
    v.summonBg
      .clear()
      .beginFill(0x0b1124, 0.93)
      .drawRoundedRect(-pillWidth / 2, 0, pillWidth, 16, 6)
      .endFill();
    v.summonGlyph.position.x = 22 - pillWidth / 2;
  }
  v.summonGlyph.tint = v.summonLabel.tint = pulse > 0.65 ? 0xfff9e1 : color;
  const scale = Math.min(1.1, Math.max(0.78, width / 54));
  badge.scale.set(scale * (1 + 0.15 * pulse));
  badge.position.set(x, y);
  return 2 + 19 * scale;
}

export function updateSummonEntry(v, x, y, s, t) {
  const f = Math.max(0, (t - v.summonEntryAt) / 0.82);
  if (f >= 1) {
    v.summonEntry?.destroy();
    v.summonEntry = null;
    v.summonEntryAt = null;
    return;
  }
  if (!v.summonEntry) {
    v.summonEntry = new v.P.Graphics();
    v.hud.addChild(v.summonEntry);
  }
  const g = v.summonEntry;
  g.clear();
  g.position.set(x, y);
  const glow = Math.sin(Math.PI * f);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.18 + 0.12 * f;
    const r = s * (0.2 + (0.58 + 0.08 * (i % 3)) * (1 - (1 - f) ** 2));
    const dx = r * Math.cos(a);
    const dy = r * 0.65 * Math.sin(a) - s * (0.44 + 0.1 * f);
    const size = s * (0.032 + 0.01 * (i % 3)) * glow;
    star(g, dx, dy, size, i % 2 ? 0xffd278 : 0xffedb5, 0.62 * glow);
  }
}
