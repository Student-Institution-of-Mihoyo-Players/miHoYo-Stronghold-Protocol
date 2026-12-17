// Single discharge followed by a fading ground shockwave, in battle seconds.
const LASER_DURATION = 0.84;
const JADE = 0x70ffed;

const GOLD = 0xffda83;

// Four sight marks close around the target during the lock.
function sight(g, p, f) {
  const radius = p.s * (0.52 - 0.33 * f);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + (1 - f) * 0.72;
    const u = Math.cos(angle),
      v = Math.sin(angle);
    const x = p.x + u * radius,
      y = p.y + v * radius * 0.72;
    const w = p.s * 0.07;
    g.lineStyle(Math.max(1, p.s * 0.024), GOLD, 0.95)
      .moveTo(x + w * (u - v), y + w * (v + u))
      .lineTo(x, y)
      .lineTo(x + w * (u + v), y + w * (v - u));
  }
}

function flare(g, p, s, t) {
  const a = (1 - t) ** 2;
  const x = p.x,
    y = p.y;
  g.lineStyle(0);
  for (let i = 6; i > 0; i--) {
    const r = s * i * 0.072 * (1 - t * 0.65);
    g.beginFill(i < 3 ? 0xffffff : JADE, a * (i < 3 ? 0.55 : 0.13))
      .drawEllipse(x, y, r, r * 0.72)
      .endFill();
  }
  const span = s * 0.87 * a,
    w = s * 0.048 * a;
  g.beginFill(0xffffff, a)
    .drawPolygon([
      x - span,
      y,
      x - w,
      y - w,
      x,
      y - span * 0.62,
      x + w,
      y - w,
      x + span,
      y,
      x + w,
      y + w,
      x,
      y + span * 0.62,
      x - w,
      y + w,
    ])
    .endFill();

  const r = s * (0.15 + 0.59 * Math.sqrt(t));
  g.lineStyle(Math.max(1, s * 0.025 * (1 - t)), GOLD, a).drawEllipse(x, y, r, r * 0.56);
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6 + 0.35 * t;
    const u = Math.cos(angle) * r,
      v = Math.sin(angle) * r * 0.56;
    g.lineStyle(Math.max(1, s * 0.016), JADE, a)
      .moveTo(x + u, y + v)
      .lineTo(x + u * 1.13, y + v * 1.13);
  }
}

function drawLaser(g, point, t) {
  const s = point.s * 1.6;
  const a = 1 - t;
  // A fast opening flash, a sustained core, then a single continuous collapse.
  const beam = Math.min(1, Math.max(0, (0.59 - t) * 3.6));
  const width = s * (0.45 + beam * 0.55) * (1 + 0.35 * Math.exp(-t * 17));
  if (beam > 0) {
    const height = point.y + Math.max(12, s * 0.35);
    const startX = point.x + height * 0.34;
    for (const [w, tint, opacity] of [
      [0.56, 0x168fff, 0.09],
      [0.42, 0x18ccff, 0.15],
      [0.3, 0x16ede4, 0.24],
      [0.21, 0x23e2ff, 0.45],
      [0.13, JADE, 0.85],
      [0.075, 0xffffff, 1],
    ]) {
      g.lineStyle(width * w, tint, beam * opacity)
        .moveTo(startX, point.y - height)
        .lineTo(point.x, point.y);
    }
    // Twin strands of light travel down the shaft into the impact.
    for (const side of [-1, 1]) {
      g.lineStyle(Math.max(1, s * 0.012), side === 1 ? GOLD : JADE, beam * 0.9);
      const steps = Math.min(96, Math.max(12, Math.ceil(height / 9)));
      g.moveTo(point.x, point.y);
      for (let k = 1; k <= steps; k++) {
        const q = k / steps;
        const offset = side * s * 0.16 * Math.sin((q * height * 5) / s + t * 15) * Math.min(1, q * 9);
        g.lineTo(point.x + (startX - point.x) * q + offset, point.y - q * height);
      }
    }
    // Bright fragments run down both edges of the main beam.
    for (let i = 0; i < 12; i++) {
      const q = (1 + i / 12 - ((t * 2.2) % 1)) % 1;
      const side = i % 2 ? 1 : -1;
      const px = point.x + (startX - point.x) * q + side * width * (0.12 + 0.035 * (i % 3));
      const py = point.y - q * height;
      const len = Math.min(s * (0.07 + 0.04 * (i % 4)), q * height);
      g.lineStyle(Math.max(1, s * 0.009), i % 3 ? 0xffffff : GOLD, beam * 0.8)
        .moveTo(px, py)
        .lineTo(px - len * 0.34, py + len);
    }
  }
  const radius = s * (0.09 + 0.34 * Math.sqrt(t));
  g.lineStyle(Math.max(1, s * 0.032 * a), JADE, a)
    .beginFill(JADE, 0.23 * a)
    .drawEllipse(point.x, point.y, radius, radius * 0.56)
    .endFill();
  g.lineStyle(0)
    .beginFill(0xffffff, a * a)
    .drawCircle(point.x, point.y, s * 0.12 * a)
    .endFill();
  flare(g, point, s, t);
  for (let n = 0; n < 18; n++) {
    const angle = (n * Math.PI) / 9;
    const reach = 0.9 + (n % 4) * 0.27;
    const vx = Math.cos(angle) * s * 0.32 * reach,
      vy = Math.sin(angle) * s * 0.16 * reach;
    const px = point.x + vx * t,
      py = point.y + vy * t - s * 0.22 * reach * Math.sin(Math.PI * t);
    g.lineStyle(Math.max(1, s * 0.018), n % 3 === 0 ? GOLD : n % 2 ? JADE : 0xffffff, a)
      .moveTo(px, py)
      .lineTo(px + vx * 0.16, py + vy * 0.16 - s * 0.04 * a);
  }
}

// Project every frame so the lock and beam stay on the impact tile during camera motion.
export function createSkiffFx(P, layer) {
  const g = new P.Graphics();
  layer.addChild(g);
  const shots = [];
  function clear() {
    shots.length = 0;
    g.clear();
  }
  function update(now, cam, reducedMotion = false) {
    if (!shots.length) return;
    g.clear();
    for (let i = shots.length - 1; i >= 0; i--) {
      const { x, y, laser, start, dur } = shots[i];
      const f = (now - start) / dur;
      if (f >= 1) {
        shots.splice(i, 1);
        continue;
      }
      const p = cam.project(x, y, 0.06);
      const s = p.s;
      const a = laser ? 1 - f : 0.55 + 0.4 * f;
      const color = laser ? JADE : 0xffce65;
      const corners = [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ].flatMap(([dx, dy]) => {
        const q = cam.project(x + dx, y + dy, 0.06);
        return [q.x, q.y];
      });
      g.lineStyle(2, color, a)
        .beginFill(color, a * 0.22)
        .drawPolygon(corners)
        .endFill();
      if (!laser) {
        g.drawCircle(p.x, p.y, s * (0.42 - 0.25 * f));
        if (!reducedMotion) sight(g, p, f);
      } else if (reducedMotion) g.drawCircle(p.x, p.y, s * 0.28);
      else drawLaser(g, p, f);
    }
  }
  return {
    clear,
    update,
    add(e, now) {
      const laser = e[1] === 'skiffLaser';
      shots.push({ x: e[2], y: e[3], laser, start: now, dur: laser ? LASER_DURATION : (e[4]?.dur ?? 0.5) });
    },
  };
}
