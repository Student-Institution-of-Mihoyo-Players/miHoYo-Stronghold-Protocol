import { COLORS } from '../style.js';

const { koCyan: CYAN, koLight: LIGHT, koEdge: EDGE, koInk: INK } = COLORS;
const clamp = (v) => Math.max(0, Math.min(1, v));

// Same centreline as HP. The notch marks the threshold even when only a few pixels remain.
export function updateKoBar(view, bar, show, x, y, width, height, dt, time, top = y - height / 2) {
  if (!show || !view.ko) {
    if (view.koFill) {
      view.koFill.visible = view.koLine.visible = view.koGlow.visible = false;
      view.koGrid.visible = view.koMarker.visible = false;
    }
    return top;
  }
  const { P, hud, hp, maxHp, ko } = view;
  view.koFill ??= bar(P, hud, COLORS.koFill);
  view.koGlow ??= bar(P, hud, CYAN);
  view.koLine ??= bar(P, hud, LIGHT);
  const { koFill, koGlow, koLine } = view;
  koFill.visible = koLine.visible = koGlow.visible = true;
  const remaining = maxHp > 0 ? clamp(hp / maxHp) : 0;
  const end = width * Math.min(remaining, ko);
  const pulse = remaining <= ko * 1.3 ? 0.2 + 0.16 * Math.sin(time * 9) : 0;
  const flash = view.koFlash / 0.16;
  view.koFlash = Math.max(0, view.koFlash - dt);
  koFill.position.set(x, y);
  koFill.width = end;
  koFill.height = height;
  koGlow.position.set(x, y);
  koGlow.width = end;
  koGlow.height = height;
  koGlow.alpha = Math.max(pulse, flash * 0.75);
  koLine.width = Math.max(1.5, height * 0.27);
  koLine.height = height + 2 + flash * 2;
  koLine.position.set(x + Math.max(0, end - koLine.width / 2), y);

  // Cache the dot pattern in local coordinates. Moving a unit only moves its HUD.
  if (!view.koGrid) {
    view.koGrid = new P.Graphics();
    view.koMarker = new P.Graphics();
    hud.addChild(view.koGrid, view.koMarker);
    const marker = view.koMarker;
    polygon(marker, CYAN, [0, -8, 8, 0, 0, 8, -8, 0]);
    polygon(marker, INK, [0, -5, 5, 0, 0, 5, -5, 0]);
    polygon(marker, LIGHT, [0, -2.5, 2.5, 0, 0, 2.5, -2.5, 0]);
  }
  const grid = view.koGrid,
    marker = view.koMarker;
  grid.visible = marker.visible = true;
  grid.position.set(x, y);
  if (view.koEnd !== end || view.koHeight !== height) {
    view.koEnd = end;
    view.koHeight = height;
    grid.clear();
    const rim = Math.max(0.5, height * 0.15);
    grid
      .beginFill(CYAN, 0.85)
      .drawRect(0, -height / 2, end, rim)
      .drawRect(0, height / 2 - rim, end, rim)
      .endFill();
    const step = Math.max(6, height * 1.08),
      radius = Math.max(0.85, height * 0.15);
    for (let i = step * 0.7; i < end - radius - 1; i += step) {
      polygon(grid, CYAN, [i - radius, 0, i, -radius, i + radius, 0, i, radius], 0.95);
    }
  }
  const glow = Math.max(flash, pulse * 2);
  const size = Math.max(4, height * 0.62);
  marker.scale.set(size / 8);
  marker.alpha = 0.84 + 0.16 * glow;
  marker.position.set(x + end, top - size - 2 - glow * 1.8);
  return marker.y - size;
}

function polygon(g, color, points, alpha = 1) {
  g.beginFill(color, alpha).drawPolygon(points).endFill();
}

// Vector lettering keeps the outline and counters consistent without loading another font.
function lettering(P) {
  const g = new P.Graphics();
  polygon(g, INK, [-53, 14, -39, -17, 51, -17, 37, 16, -46, 16]);
  polygon(g, EDGE, [-51, 17, 39, 14, 36, 18, -54, 19]);
  polygon(g, CYAN, [-47, -15, -39, -19, 58, -21, 38, -17]);
  polygon(
    g,
    LIGHT,
    [-36, -13, -28, -13, -28, -3, -18, -13, -7, -13, -21, -1, -12, 12, -23, 12, -29, 3, -29, 12, -37, 12],
  );
  polygon(g, CYAN, [-11, 6, -5, 6, -5, 12, -11, 12]);
  polygon(g, LIGHT, [5, -13, 23, -13, 28, -8, 28, 6, 22, 12, 4, 12, -1, 7, -1, -7]);
  polygon(g, INK, [9, -7, 18, -7, 20, -5, 20, 4, 18, 6, 9, 6, 7, 4, 7, -5]);
  polygon(g, CYAN, [31, 6, 37, 6, 37, 12, 31, 12]);
  polygon(g, LIGHT, [0, -8, 5, -13, 23, -13, 26, -10, 7, -10]);
  polygon(g, CYAN, [39, -8, 41, -14, 47, -16, 42, -17, 41, -22, 39, -17, 33, -16, 38, -14]);
  g.skew.x = 0.19;
  g.rotation = -0.045;
  return g;
}

function blade(P, angle) {
  const g = new P.Graphics();
  polygon(g, EDGE, [-80, 0, -6, -9, 86, 0, 5, 9], 0.45);
  polygon(g, CYAN, [-80, 0, -5, -5, 86, 0, 5, 5]);
  polygon(g, LIGHT, [-76, 0, 0, -2, 82, 0, 0, 2]);
  g.rotation = angle;
  return g;
}

function makeBurst(P) {
  const root = new P.Container();
  const first = blade(P, -0.71),
    second = blade(P, 0.86);
  const label = lettering(P);
  const diamond = new P.Graphics();
  diamond.lineStyle(2, CYAN, 0.9).drawPolygon([0, -40, 54, 0, 0, 40, -54, 0, 0, -40]);
  diamond.lineStyle(1, LIGHT, 0.6).drawPolygon([0, -35, 48, 0, 0, 35, -48, 0, 0, -35]);
  const sparks = new P.Graphics();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + 0.18;
    const r = 42 + ((i * 17) % 27);
    const x = Math.cos(a),
      y = Math.sin(a);
    polygon(sparks, CYAN, [x * r, y * r - 4, x * r + 2.6, y * r, x * r, y * r + 4, x * r - 2.6, y * r]);
  }
  root.addChild(diamond, first, second, sparks, label);
  return { root, diamond, first, second, sparks, label };
}

// Keep the impact point after the victim view disappears. Reproject it as the camera moves.
export class KoBursts {
  constructor(ctx) {
    this.ctx = ctx;
    this.active = [];
    this.free = [];
  }
  add(x, y, z, head, boss) {
    const burst = this.free.pop() ?? (this.active.length >= 12 ? this.active.shift() : makeBurst(this.ctx.P));
    Object.assign(burst, { x, y, z, head, boss, age: 0 });
    this.ctx.layers.text.addChild(burst.root);
    this.active.push(burst);
    this.draw(burst);
  }
  draw(b) {
    const { root, diamond, first, second, label, sparks, age } = b;
    const p = this.ctx.cam().project(b.x, b.y, b.z);
    root.position.set(p.x, p.y - p.s * b.head * 0.56);
    root.scale.set(Math.max(0.42, Math.min(1.25, p.s / 104)) * (b.boss ? 1.24 : 1));
    const fade = clamp((0.44 - age) / 0.13);
    root.alpha = fade;
    diamond.scale.set(0.3 + clamp(age * 7) * 0.85);
    diamond.alpha = clamp(age * 10) * fade;
    for (const slash of [first, second]) {
      const progress = clamp((age - (slash === first ? 0 : 0.043)) / 0.24);
      slash.scale.set(0.3 + 0.8 * clamp(progress * 3), Math.sin(progress * Math.PI));
      slash.alpha = 1 - progress;
    }
    const pop = clamp((age - 0.055) / 0.12);
    label.alpha = clamp(pop * 3);
    label.scale.set(0.55 + 0.45 * pop + 0.33 * Math.sin(Math.PI * pop) + 0.12 * (1 - fade));
    label.y = -age * 48;
    sparks.scale.set(0.3 + age * 2.6);
    sparks.alpha = clamp(age * 13) * fade;
  }
  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const b = this.active[i];
      b.age += dt;
      if (b.age < 0.44) this.draw(b);
      else {
        this.ctx.layers.text.removeChild(b.root);
        this.active.splice(i, 1);
        this.free.push(b);
      }
    }
  }
  clear() {
    for (const b of this.active) b.root.destroy({ children: true });
    for (const b of this.free) b.root.destroy({ children: true });
    this.active.length = this.free.length = 0;
  }
}
