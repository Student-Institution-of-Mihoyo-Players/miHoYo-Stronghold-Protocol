// Galactic Voyager. Coordinates are CSS pixels, time is in seconds.
export const VOYAGER = 'bond_x_currency_protocol_stellar_travelers';
export const duration = 2.1;
const ice = '#91dfff',
  gold = '#ffd582',
  white = '#fffbe2';
const ramp = (x) => Math.min(1, Math.max(0, x));

function star(c, x, y, r, color, turn = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.shadowColor = color;
  c.shadowBlur = r * 0.9;
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, -r);
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(r * 0.12, -r * 0.12, r, 0);
    c.rotate(Math.PI / 2);
  }
  c.fill();
  c.restore();
}
function twins(c, p, t) {
  const u = ramp((t - 0.37) / 0.46),
    split = u * u * (3 - 2 * u);
  const k = Math.max(0.67, Math.min(1.5, (p.s || 64) / 64));
  c.save();
  c.translate(p.x, p.y);
  c.scale(k, k);
  c.globalAlpha = ramp(t * 4) * ramp((duration - t) * 2);
  const y = -4 * Math.sin(Math.PI * u) - 6 * split;
  // The first flash belongs to the normal trigger, the second to the repeat.
  for (const side of [-1, 1]) {
    const pulse = Math.max(0, 1 - Math.abs(t - (side < 0 ? 0.88 : 1.26)) / 0.26);
    const x = side * 12 * split;
    const color = side < 0 ? ice : gold;
    if (pulse) {
      c.save();
      c.globalAlpha *= pulse * 0.7;
      c.strokeStyle = color;
      c.lineWidth = 1.1;
      c.beginPath();
      c.arc(x, y, 13 + 6 * (1 - pulse), 0, 2 * Math.PI);
      c.stroke();
      c.restore();
    }
    star(c, x, y, 10 + pulse * 6, color, side * 0.15 * split);
    star(c, x, y, 5 + pulse * 4, white);
  }
  c.restore();
}
function meteor(c, from, to, t, delay) {
  const u = ramp((t - 0.1 - delay) / 0.74);
  if (!u) return;
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const height = 32 + Math.min(86, Math.hypot(dx, dy) * 0.32);
  const point = (v) => {
    const arc = 4 * v * (1 - v) * height;
    return [from.x + dx * v + (vertical ? arc : 0), from.y + dy * v + (vertical ? 0 : from.y < 100 ? arc : -arc)];
  };
  if (u < 1 && (dx || dy)) {
    c.save();
    c.lineCap = 'round';
    for (let i = 15; i > 0; i--) {
      const v = u - i * 0.022;
      if (v < 0) continue;
      const [x, y] = point(v),
        [a, b] = point(v + 0.022);
      const f = 1 - i / 16;
      c.globalAlpha = f * f;
      c.strokeStyle = i < 4 ? white : ice;
      c.lineWidth = 1 + f * 2.4;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(a, b);
      c.stroke();
      if (i % 3 === 0) star(c, x + 5 * Math.sin(i * 3), y + 6 * Math.cos(i * 4), 2.3, ice);
    }
    const [x, y] = point(u);
    c.globalAlpha = 1;
    star(c, x, y, 11, gold, 0.25);
    star(c, x, y, 6, white);
    c.restore();
  }
  const hit = t - 0.84 - delay;
  if (hit < 0) return;
  c.save();
  c.globalAlpha = ramp((1 - hit) * 2.6) * ramp(hit * 14);
  const r = 14 + 19 * ramp(hit * 2);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.55;
    star(c, to.x + r * Math.cos(a), to.y + r * Math.sin(a), 5 * ramp(1 - hit * 1.6), gold);
  }
  c.font = 'bold 18px sans-serif';
  c.fillStyle = white;
  c.shadowColor = '#091632';
  c.shadowBlur = 5;
  c.lineWidth = 3;
  c.strokeStyle = '#11213c';
  const x = to.labelX ?? to.x + 23,
    y = to.y + 10 - 13 * hit;
  c.strokeText('+' + to.add, x, y);
  c.fillText('+' + to.add, x, y);
  c.restore();
}
// Stylised outlines in strip-local coordinates, not astronomical positions.
const patterns = [
  {
    name: 'Cassiopeia',
    sky: [
      [0.04, 0.25, 4],
      [0.24, 0.69, 5],
      [0.49, 0.38, 6],
      [0.72, 0.68, 4],
      [0.96, 0.18, 5],
    ],
    paths: [[0, 1, 2, 3, 4]],
  },
  {
    name: 'Orion',
    sky: [
      [0.13, 0.08, 6],
      [0.82, 0.16, 4],
      [0.34, 0.52, 3],
      [0.5, 0.47, 4],
      [0.66, 0.42, 3],
      [0.18, 0.88, 4],
      [0.88, 0.95, 5],
    ],
    paths: [
      [0, 1, 4, 3, 2, 0],
      [2, 5, 6, 4],
    ],
  },
  {
    name: 'Big Dipper',
    sky: [
      [0.04, 0.09, 4],
      [0.24, 0.18, 4],
      [0.34, 0.38, 3],
      [0.52, 0.5, 5],
      [0.94, 0.41, 6],
      [0.86, 0.83, 4],
      [0.57, 0.86, 4],
    ],
    paths: [[0, 1, 2, 3, 4, 5, 6, 3]],
  },
  {
    name: 'Cygnus',
    sky: [
      [0.7, 0.07, 6],
      [0.54, 0.34, 5],
      [0.38, 0.62, 3],
      [0.19, 0.94, 4],
      [0.07, 0.11, 4],
      [0.96, 0.56, 4],
    ],
    paths: [
      [0, 1, 2, 3],
      [4, 1, 5],
    ],
  },
  {
    name: 'Lyra',
    sky: [
      [0.18, 0.09, 7],
      [0.47, 0.16, 3],
      [0.32, 0.36, 4],
      [0.71, 0.45, 4],
      [0.86, 0.92, 5],
      [0.47, 0.83, 4],
    ],
    paths: [
      [0, 1, 2, 0],
      [2, 3, 4, 5, 2],
    ],
  },
  {
    name: 'Scorpius',
    sky: [
      [0.76, 0.04, 3],
      [0.87, 0.17, 4],
      [0.93, 0.33, 3],
      [0.61, 0.25, 6],
      [0.45, 0.37, 4],
      [0.41, 0.59, 3],
      [0.37, 0.81, 4],
      [0.19, 0.91, 4],
      [0.06, 0.77, 3],
      [0.12, 0.63, 5],
    ],
    paths: [
      [0, 1, 2],
      [1, 3, 4, 5, 6, 7, 8, 9],
    ],
  },
  {
    name: 'Corona Borealis',
    sky: [
      [0.04, 0.26, 4],
      [0.12, 0.51, 3],
      [0.29, 0.69, 4],
      [0.52, 0.76, 6],
      [0.75, 0.68, 4],
      [0.9, 0.46, 3],
      [0.96, 0.19, 4],
    ],
    paths: [[0, 1, 2, 3, 4, 5, 6]],
  },
  {
    name: 'Leo',
    sky: [
      [0.94, 0.19, 3],
      [0.8, 0.08, 4],
      [0.62, 0.19, 4],
      [0.6, 0.39, 5],
      [0.77, 0.56, 4],
      [0.79, 0.81, 6],
      [0.26, 0.73, 4],
      [0.06, 0.83, 5],
      [0.29, 0.48, 4],
    ],
    paths: [
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 3],
      [6, 8],
    ],
  },
  {
    name: 'Delphinus',
    sky: [
      [0.12, 0.93, 4],
      [0.44, 0.49, 4],
      [0.36, 0.24, 5],
      [0.68, 0.1, 6],
      [0.85, 0.33, 4],
    ],
    paths: [[0, 1, 2, 3, 4, 1]],
  },
  {
    name: 'Cepheus',
    sky: [
      [0.4, 0.06, 4],
      [0.87, 0.35, 4],
      [0.75, 0.9, 5],
      [0.13, 0.77, 6],
      [0.19, 0.3, 4],
    ],
    paths: [[0, 1, 2, 3, 4, 0]],
  },
];

// Roll only once per cue, independently of the game's RNG.
export function chooseChart(random = Math.random) {
  const chart = chooseOutline(random);
  // Keep field stars separate from both the bright vertices and their connecting lines.
  const dust = [];
  const count = 9 + Math.floor(random() * 4);
  for (let attempt = 0; attempt < 64 && dust.length < count; attempt++) {
    const x = 0.03 + random() * 1.07,
      y = random() * 1.12 - 0.06;
    if ([...chart.sky, ...dust].some(([a, b]) => Math.hypot(x - a, y - b) < 0.11)) continue;
    const onLine = chart.paths.some((path) =>
      path.slice(1).some((end, i) => {
        const [ax, ay] = chart.sky[path[i]],
          [bx, by] = chart.sky[end];
        const dx = bx - ax,
          dy = by - ay;
        const u = ramp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
        return Math.hypot(x - ax - u * dx, y - ay - u * dy) < 0.055;
      }),
    );
    if (!onLine) dust.push([x, y, 0.7 + random() * 0.55, random() * Math.PI * 2]);
  }
  return { ...chart, dust };
}

function chooseOutline(random) {
  if (random() < 0.4) return patterns[Math.floor(random() * patterns.length)];
  const sky = [],
    paths = [];
  const count = 5 + Math.floor(random() * 3);
  // A jittered 3x3 lattice keeps neighbours apart even on narrow screens.
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  for (let i = 0; i < count; i++) {
    const [cell] = cells.splice(Math.floor(random() * cells.length), 1);
    sky.push([
      0.1 + (cell % 3) * 0.4 + (random() - 0.5) * 0.15,
      0.1 + Math.floor(cell / 3) * 0.4 + (random() - 0.5) * 0.15,
      i === 0 ? 6 : 3 + random() * 2,
    ]);
  }
  // Join the nearest unconnected point, avoiding crossings and disconnected clusters.
  const linked = new Set([0]);
  while (linked.size < count) {
    let best = Infinity,
      a = 0,
      b = 0;
    for (const i of linked)
      for (let j = 0; j < count; j++) {
        if (linked.has(j)) continue;
        const d = Math.hypot(sky[i][0] - sky[j][0], sky[i][1] - sky[j][1]);
        if (d < best) {
          best = d;
          a = i;
          b = j;
        }
      }
    linked.add(b);
    paths.push([a, b]);
  }
  return { name: 'Random', sky, paths };
}

function constellation(c, t, nodes, vertical, edge, width, height, { sky, paths, dust = [] }) {
  const along = (p) => (vertical ? p.y : p.x);
  const cross = (p) => (vertical ? p.x : p.y);
  const sorted = [...nodes].sort((a, b) => along(a) - along(b));
  const first = along(sorted[0]),
    last = along(sorted[sorted.length - 1]);
  const limit = vertical ? height : width;
  const span = Math.min(limit - 22, 175, Math.max(135, last - first + 12));
  const start = Math.max(11, Math.min(limit - span - 11, (first + last - span) / 2));
  const side = vertical ? width : height;
  const direction = cross(sorted[0]) < side / 2 ? 1 : -1;
  const base = edge ?? cross(sorted[0]) + direction * (vertical ? 130 : 38);
  const depth = direction * Math.max(0, Math.min(146, side * 0.17, (direction === 1 ? side - base : base) - 15));
  const xy = (d, s) => (vertical ? { x: d, y: s } : { x: s, y: d });
  const points = sky.map(([d, s]) => xy(base + depth * d, start + span * s));
  const fade = ramp(t * 5) * ramp((duration - t) * 2);
  c.save();
  for (const [d, s, r, phase] of dust) {
    const { x, y } = xy(base + depth * d, start + span * s);
    c.globalAlpha = fade * (0.51 + 0.23 * Math.sin(t * 3.6 + phase));
    c.fillStyle = phase < 1 ? white : ice;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    if (r > 1.14) star(c, x, y, 2.9, white, 0.12);
  }
  c.lineCap = 'round';
  c.strokeStyle = ice;
  c.shadowColor = '#478bff';
  c.shadowBlur = 4;
  function link(a, b, delay, alpha) {
    const u = ramp((t - delay) * 4);
    if (!u) return;
    c.globalAlpha = fade * alpha;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u);
    c.stroke();
  }
  c.lineWidth = 1.1;
  const attached = new Set();
  let previous;
  sorted.forEach((p, i) => {
    const y = along(p);
    const offset = y > limit - 35 ? -24 : y < 35 ? 24 : i % 2 ? 22 : -22;
    const joint = xy(base - direction * 7, y + offset);
    const dist = (q) => Math.hypot(q.x - joint.x, q.y - joint.y);
    const nearest = points.reduce((a, b) => (dist(a) < dist(b) ? a : b));
    const elbow = xy(cross(p) + direction * 26, y + offset * 0.85);
    link(p, elbow, 0, 0.45);
    link(elbow, joint, 0.05, 0.36);
    // Keep a crowded strip from drawing a fan across the figure.
    if (previous && (attached.has(nearest) || attached.size >= 2)) link(previous, joint, 0.12, 0.37);
    else {
      link(joint, nearest, 0.12, 0.46);
      attached.add(nearest);
    }
    previous = joint;
    c.globalAlpha = fade;
    star(c, joint.x, joint.y, 2.7, ice);
    star(c, p.x, p.y, 5, white);
  });
  c.lineWidth = 0.95;
  for (const path of paths)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i];
      link(points[a], points[b], 0.18 + 0.32 * Math.min(sky[a][0], sky[b][0]), 0.73);
    }
  points.forEach(({ x, y }, i) => {
    const [d, , size] = sky[i];
    const pulse = 0.5 + 0.5 * Math.sin(6 * t + i * 4);
    c.globalAlpha = fade * ramp((t - 0.13 - d * 0.37) * 6);
    if (size >= 6) {
      c.strokeStyle = gold;
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(x, y, size + 3 + pulse * 2, 0, Math.PI * 2);
      c.stroke();
    }
    star(c, x, y, size * (0.87 + 0.34 * pulse), size >= 6 ? gold : ice, 0.18);
    star(c, x, y, size * 0.55, white);
  });
  c.restore();
}
export function drawVoyager(
  c,
  t,
  {
    from,
    targets,
    actors,
    chart = patterns[0],
    anchors = targets,
    vertical = true,
    edge,
    width = c.canvas.width,
    height = c.canvas.height,
  },
) {
  if (!from) {
    for (const p of actors) twins(c, p, t);
    return;
  }
  const nodes = [from, ...anchors.filter((p) => p.id !== VOYAGER)];
  constellation(c, t, nodes, vertical, edge, width, height, chart);
  for (const p of actors) twins(c, p, t);
  c.save();
  c.globalAlpha = ramp(t * 4) * ramp((duration - t) * 2);
  star(c, from.x, from.y, 6 + 12 * ramp(1 - t), gold, t * 0.45);
  star(c, from.x, from.y, 5, white);
  c.restore();
  const distance = (p) => Math.hypot(p.x - from.x, p.y - from.y);
  const flights = targets.filter((p) => p.id !== VOYAGER).sort((a, b) => distance(b) - distance(a));
  const home = targets.find((p) => p.id === VOYAGER);
  if (home) meteor(c, from, home, t, 0);
  flights.forEach((to, i) => meteor(c, from, to, t, (0.25 * i) / Math.max(1, flights.length - 1)));
}
