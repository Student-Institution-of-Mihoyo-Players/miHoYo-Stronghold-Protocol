// Projected ground effects only. Positive travel here points back towards the train's entry.
const FLOW = { RIGHT: [-1, 0], LEFT: [1, 0], UP: [0, -1], DOWN: [0, 1] };
const GOLD = 0xffbc4c,
  BLUE = 0x389fff;
const INNER_SPARKS = 44;
const EDGE_SPARKS = 12;
const WAVE_SPARKS = 20;
const AFTERGLOW = 1.6;
const fract = (v) => v - Math.floor(v);
const noise = (v) => fract(Math.sin(v * 37.17 + 9.14) * 43758.5453);

function texture(P, shape) {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = Math.abs((i + 0.5) / 32 - 1);
      const y = Math.abs((j + 0.5) / 32 - 1);
      const r = x * x + y * y;
      let light = Math.exp(-r * 5) * 0.38 + Math.exp(-r * 48);
      if (shape === 'star') light += Math.exp(-32 * x * y - 2.8 * (x + y)) * 2.2 * (1 - Math.max(x, y));
      if (shape === 'line') light = Math.exp(-y * y * 7) * 0.42 + Math.exp(-y * y * 120) * 0.58;
      const offset = 4 * (j * size + i);
      pixels.fill(Math.min(255, light * 255), offset, offset + 4);
    }
  }
  return P.Texture.fromBuffer(pixels, size, size, { alphaMode: P.ALPHA_MODES.PMA });
}

export function createRailStarlight(P, tiles) {
  const textures = {};
  const pool = [];
  const passes = [];
  let used = 0;
  function draw(parent, shape, x, y, w, h, angle, color, alpha) {
    const tex = (textures[shape] ??= texture(P, shape));
    let s = pool[used++];
    if (!s) {
      s = new P.Sprite(tex);
      s.anchor.set(0.5, 0.5);
      s.blendMode = P.BLEND_MODES.ADD;
      pool.push(s);
    }
    if (s.parent !== parent) parent.addChild(s);
    s.texture = tex;
    s.x = x;
    s.y = y;
    s.width = w;
    s.height = h;
    s.rotation = angle;
    s.tint = color;
    s.alpha = alpha;
    s.visible = true;
  }

  const a = {},
    b = {},
    p = {};
  // Each tile lights as the nose arrives. Hold under the cars so that the
  // fading wake remains visible even after a seven-car train has cleared it.
  function glowAt(t, row, col, dir) {
    let glow = 0;
    for (const pass of passes) {
      if (pass.dir !== dir || pass.index !== (pass.row ? row : col)) continue;
      const fraction = ((pass.row ? col : row) - pass.from) / pass.span;
      if (fraction < 0 || fraction > 1) continue;
      const age = t - pass.start - fraction * pass.duration;
      const f = Math.max(0, Math.min(1, (age - pass.covered) / AFTERGLOW));
      const rise = Math.max(0, Math.min(1, (age + pass.tileTime / 2) / pass.tileTime));
      glow = Math.max(glow, rise * (1 - f * f * (3 - 2 * f)));
    }
    return glow;
  }

  function lane(t, cam, row, col, dir, intensity) {
    const [dx, dy] = FLOW[dir];
    const z = tiles.heightAt(row, col) + 0.012;
    const ground = (z > 0.013 && tiles.surfaceLayer(row)) || tiles.layers.overlay;
    const scale = cam.scaleAt(col, row, z);
    const along = dx * col + dy * row;
    const cross = dx * row - dy * col;
    const glow = glowAt(t, row, col, dir);
    const project = (u, v, out) => cam.project(col + dx * u - dy * v, row + dy * u + dx * v, z, out);
    // Pale blue bed, with fine gold and electric blue strands following the ground perspective.
    for (const offset of [0, -0.39, 0.39, -0.33, 0.33]) {
      project(-0.5, offset, a);
      project(0.5, offset, b);
      const width = Math.hypot(b.x - a.x, b.y - a.y);
      const edge = Math.abs(offset) > 0.35;
      draw(
        ground,
        'line',
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
        width + 0.5,
        scale * (edge ? 0.15 : offset ? 0.075 : 1.22) * (1 + glow * 0.35),
        Math.atan2(b.y - a.y, b.x - a.x),
        edge ? BLUE : offset ? GOLD : 0x257aff,
        (offset ? 0.68 + 0.32 * glow : 0.2 + 0.46 * glow) * intensity,
      );
    }
    // Hash the moving cell, not the static tile. Sparks cross seams without changing size or phase.
    for (let i = 0; i < INNER_SPARKS + EDGE_SPARKS + WAVE_SPARKS / 2; i++) {
      const seed = i * 13 + cross * 149;
      const travel = t * (0.36 + noise(seed) * 0.64) + noise(seed + 1);
      const id = seed + (along - Math.floor(travel)) * 73;
      // Vary the spacing inside each cell, keeping the same speed and position at both seams.
      const f = fract(travel);
      const u = f - 0.5 + (noise(id + 7) - 0.5) * 0.58 * Math.sin(Math.PI * f) ** 2;
      const escape = i >= INNER_SPARKS && i < INNER_SPARKS + EDGE_SPARKS;
      const phase = fract(t * (0.48 + noise(id + 2) * 0.42) + noise(id + 3));
      const pulse = Math.sin(Math.PI * phase);
      const v = escape
        ? (i % 2 ? 1 : -1) * (0.35 + phase * phase * (0.32 + 0.2 * noise(id + 4)))
        : (noise(id + 4) - 0.5) * 0.76;
      project(u, v, p);
      const gold = noise(id + 5) > 0.53;
      const tint = gold ? GOLD : BLUE;
      const star = i === 0 || i === 13;
      const size = scale * (star ? 0.23 : 0.12) * (0.56 + noise(id + 6) * 0.7) * (0.5 + pulse * 0.5);
      // Crossfade a subset of dust over a five-tile wavelength. Sample at the
      // moving particle position so the crest stays continuous across seams.
      let density = 1;
      if (!escape && i >= INNER_SPARKS - WAVE_SPARKS / 2) {
        const wave = 0.5 + 0.5 * Math.sin(((along + u - t * 1.25) * 2 * Math.PI) / 5 + cross * 0.67);
        density = Math.max(0, Math.min(1, 0.5 + (wave - noise(id + 9)) * 3));
      }
      const alpha =
        intensity * density * Math.min(1, (1 + glow * 0.65) * (escape ? pulse * pulse : 0.22 + 0.78 * pulse * pulse));
      if (i < 26 && i % 6 === 2) {
        const length = 0.26 + 0.32 * noise(id + 8);
        project(u - length * 0.22, v, a);
        draw(
          ground,
          'dot',
          a.x,
          a.y,
          scale * length,
          scale * 0.048,
          Math.atan2(p.y - a.y, p.x - a.x),
          tint,
          alpha * 0.85,
        );
      }
      draw(ground, star ? 'star' : 'dot', p.x, p.y, size, size * 1.15, 0, tint, alpha);
      if (star) draw(ground, 'star', p.x, p.y, size * 0.57, size * 0.72, 0, gold ? 0xffefb5 : 0xcbf7ff, alpha);
    }
  }

  function clear() {
    passes.length = 0;
    for (const sprite of pool) sprite.destroy();
    pool.length = 0;
    used = 0;
  }
  return {
    depart(lane, start, length, duration) {
      const span = lane.to - lane.from;
      if (!span || !(duration > 0)) return;
      const tileTime = duration / Math.abs(span);
      passes.push({
        dir: lane.dir,
        index: lane.index,
        row: lane.axis === 'row',
        from: lane.from,
        span,
        start,
        duration,
        tileTime,
        covered: length * tileTime,
      });
    },
    update(time, cam, tracks) {
      for (let i = passes.length - 1; i >= 0; i--) {
        const pass = passes[i];
        if (time > pass.start + pass.duration + pass.covered + AFTERGLOW) passes.splice(i, 1);
      }
      if (!tracks?.length) {
        for (let i = 0; i < used; i++) pool[i].visible = false;
        used = 0;
        return;
      }
      used = 0;
      for (const [row, col, dirs] of tracks) {
        if (!dirs?.length) continue;
        // Retain both flows without washing out units at additive intersections.
        const intensity = 1 / Math.sqrt(dirs.length);
        for (const dir of dirs) if (FLOW[dir]) lane(time, cam, row, col, dir, intensity);
      }
      for (let i = used; i < pool.length; i++) pool[i].visible = false;
    },
    clear,
    destroy() {
      clear();
      for (const tex of Object.values(textures)) tex.destroy(true);
    },
  };
}
