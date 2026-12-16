// Display-only Astral Express crossing and persistent Silver Rail ground.
import { createRailStarlight } from './railStarlight.js';
import {
  TRAIN_CAR_STEP,
  TRAIN_CAR_WIDTH,
  TRAIN_TILES_PER_SECOND,
  trainLength,
} from '../../../shared/trailblazeSilverRail.js';

// Each source has a different narrow tip. Broad plumes favour the engine; low white
// trails and the smaller blue wisps are more common along the carriages.
const SMOKE_ART = [
  { key: 'silver-rail-smoke-top', aspect: 165 / 506, size: 1, tip: [0.99, 0.04], engine: 30, carriage: 60, lift: 0.02 },
  {
    key: 'silver-rail-smoke-plume',
    dipAtWheel: true,
    aspect: 576 / 313,
    size: 0.55,
    tip: [0.02, 0.01],
    engine: 55,
    carriage: 15,
    lift: 0.11,
  },
  {
    key: 'silver-rail-smoke-blue',
    aspect: 299 / 169,
    size: 0.41,
    tip: [0.96, 0.97],
    engine: 15,
    carriage: 25,
    lift: 0.07,
  },
];
const SMOKE_BURST_AT = 0.25;
const MAX_SMOKE_ANGLE = (8 * Math.PI) / 180;
const MAX_SMOKE = 72;
const TRAIL_OPACITY = [
  [0.22, 0.34],
  [0.5, 0.64],
  [0.82, 0.98],
];
// All three views share axle positions along each ten-tile module.
const ENGINE_WHEELS = [0.255, 0.796];
const ENGINE_BURST = [0.2, 0.255, 0.369, 0.74, 0.796, 0.908];
const CAR_WHEELS = [0.249, 0.734];
// Ground line and headlight centre in the 32-degree orthographic side render.
const SIDE = { baseline: 304 / 384, lampX: 105 / 1200, lampY: 95 / 384 };
const TRACK_STYLE = { group: 'silverRail', color: 0x409cff, fill: 0.18, line: 0.13 };
const LIGHT_LEAD = 1; // real seconds at the selected playback speed
const LIGHT_FADE_IN = 0.15;
const LIGHT_HANDOFF = 0.26;
const LIGHT_TILT = 0.095;
const LIGHT_REACH = 0.85;
const clamp01 = (n) => Math.max(0, Math.min(1, n));
// Earlier media packs have no separate gangway.
const ROOF = {
  UP: { anchor: 197.588 / 1440, light: -0.33 },
  DOWN: { anchor: 1397.588 / 1440, light: 2.08 },
};

// Project the roof in half-tile strips. Horizontal cross sections stay parallel to
// board rows even on the outside columns. Never project the long tail behind the camera.
const STRIPS = 24;
const ROOF_WIDTH = 0.84;
const ROOF_HEIGHT = 1.65;
// The up-facing engine alone was baked with the normal battle camera. Remove
// its perspective in UV space before projecting the entire consist together.
const BAKED_DIST = 9.65329650085054;
const COS = Math.cos(Math.PI / 6);
function bakedDepth(q) {
  return BAKED_DIST - ROOF_HEIGHT * COS + q * 0.5;
}
const ROOF_SEGMENTS = 8;
function roofMesh(P, texture, segments, perspective = false) {
  const uv = [],
    indices = [];
  for (let i = 0; i <= STRIPS; i++) {
    const v = i / STRIPS;
    const q = 5.5 - v * 11;
    const px = (120 * BAKED_DIST) / bakedDepth(q);
    const y = perspective ? 0.5 - (px * (q * COS + ROOF_HEIGHT * 0.5)) / 1572 : v;
    const half = perspective ? (1.6 * px) / 730 : 0.5;
    for (let x = 0; x <= segments; x++) {
      uv.push(0.5 + ((2 * x) / segments - 1) * half, y);
      const j = i * (segments + 1) + x,
        next = j + segments + 1;
      if (i < STRIPS && x < segments) indices.push(j, j + 1, next, j + 1, next + 1, next);
    }
  }
  return new P.SimpleMesh(texture, new Float32Array(uv.length), new Float32Array(uv), new Uint16Array(indices));
}

function projectColumn(train, camera, head) {
  const { extra: e, roof } = train;
  const sign = e.dir === 'UP' ? 1 : -1;
  const low = Math.min(e.from, e.to) - 3,
    high = Math.max(e.from, e.to) + 3;
  const scratch = {};
  const height = train.links ? ROOF_HEIGHT : 0;
  const point = (behind, side = 0, out = {}) => {
    const row = e.from + sign * (head - behind);
    const y = Math.max(low, Math.min(high, row));
    const x = e.index + side * (train.links ? 1 : ROOF_WIDTH);
    const p = camera.project(x, y, height, out);
    if (y !== row) {
      const step = Math.sign(row - y);
      const q = camera.project(x, y - step, height, scratch);
      const d = Math.abs(row - y);
      p.x += (p.x - q.x) * d;
      p.y += (p.y - q.y) * d;
    }
    return p;
  };
  train.columnPoint = point;
  const left = {},
    right = {};
  function projectPart(car, center, length, halfWidth) {
    const vertices = car.vertices;
    const segments = vertices.length / (2 * (STRIPS + 1)) - 1;
    let cursor = 0;
    for (let j = 0; j <= STRIPS; j++) {
      const offset = center + sign * length * (j / STRIPS - 0.5);
      const a = point(offset, -halfWidth, left),
        b = point(offset, halfWidth, right);
      for (let x = 0; x <= segments; x++) {
        vertices[cursor++] = a.x + ((b.x - a.x) * x) / segments;
        vertices[cursor++] = a.y + ((b.y - a.y) * x) / segments;
      }
    }
  }
  for (const [i, car] of train.cars.entries()) {
    const start = i * TRAIN_CAR_STEP;
    if (!train.links) {
      projectPart(car, start + sign * 12 * (0.5 - roof.anchor), 12, 1.6);
      continue;
    }
    projectPart(car, start + 5, i === 0 && sign === 1 ? 11 : 13.2, 1.6);
    if (i) {
      // Gangway crown at y=120 of 300. Tuck the far lip under the roof.
      const px = (120 * BAKED_DIST) / bakedDepth(0);
      projectPart(train.links[i - 1], start + sign * (0.075 + 30 / px), 300 / px, 120 / px);
    }
  }
}

// One premultiplied additive texture, in the left-facing engine's coordinates.
// The beam widens and falls slightly towards the rails, with a soft edge and a white-hot lamp.
function headlightTexture(P) {
  const width = 480,
    height = 288;
  const pixels = new Uint8Array(width * height * 4);
  for (let x = 0; x < width; x++) {
    const d = (width * LIGHT_REACH - x) / 96;
    const spread = 0.075 + Math.max(0, d) * 0.235;
    const falloff = d < 0 ? 0 : (1 - d / 4.25) ** 0.95;
    for (let y = 0; y < height; y++) {
      const h = (y - height / 2) / 96;
      const r2 = d * d + h * h;
      const core = Math.exp(-r2 / 0.006);
      const halo = Math.exp(-r2 / 0.125);
      const edge = h / spread;
      const beam = falloff * Math.exp(-(edge ** 4) * 1.6);
      const glow = 0.68 * halo + 0.86 * beam + 0.35 * Math.exp(-h * h * 1800 - d * d * 3);
      const i = (y * width + x) * 4;
      pixels[i] = 255 * clamp01(core + glow);
      pixels[i + 1] = 255 * clamp01(core + glow * 0.8);
      pixels[i + 2] = 255 * clamp01(core + glow * 0.49);
      pixels[i + 3] = pixels[i];
    }
  }
  return P.Texture.fromBuffer(pixels, width, height, { alphaMode: P.ALPHA_MODES.PMA });
}

export function createSilverRailVisual(P, trainLayer, tiles, art, smokeParent = trainLayer, random = Math.random) {
  const between = (min, max) => min + random() * (max - min);
  const urls = ['silver-rail-engine', 'silver-rail-car-one', 'silver-rail-car-two'].map((key) => art?.[key]);
  const textures = urls.map((url) => (url ? P.Texture.from(url) : null));
  const overhead = {};
  const gangway = art?.['silver-rail-gangway'] ? P.Texture.from(art['silver-rail-gangway']) : null;
  for (const dir of Object.keys(ROOF)) {
    const set = ['engine', 'middle', 'tail'].map((part) => art?.[`silver-rail-${part}-${dir.toLowerCase()}`]);
    if (set.every(Boolean)) overhead[dir] = set.map((url) => P.Texture.from(url));
  }
  const active = [];
  const starlight = createRailStarlight(P, tiles);
  let lightTexture;
  let lastHit = -Infinity;
  const smokeVariants = SMOKE_ART.filter(({ key }) => art?.[key]).map((v) => ({
    ...v,
    texture: P.Texture.from(art[v.key]),
    tipAngle: Math.atan2((v.tip[1] - 0.5) * v.aspect, v.tip[0] - 0.5),
  }));
  const smokeLayer = smokeVariants.length ? new P.Container() : null;
  // Smoke must draw over the long train. Behind it, each puff expires before the following carriages pass.
  if (smokeLayer) smokeParent.addChild(smokeLayer);
  const smoke = [];

  function pickSmoke(source) {
    const ready = smokeVariants.filter(({ texture }) => !texture.baseTexture || texture.baseTexture.valid);
    let roll = random() * ready.reduce((sum, variant) => sum + variant[source], 0);
    for (const variant of ready) {
      roll -= variant[source];
      if (roll < 0) return variant;
    }
  }

  function syncTracks(tracks) {
    // TileField handles raised surfaces and camera changes. A UI clear can remove the
    // group independently, so compare against what the field is actually displaying.
    const shown = tiles.highlights.get(TRACK_STYLE.group)?.tiles;
    if (!tracks?.length) {
      if (shown) tiles.clearHighlights(TRACK_STYLE.group);
      return;
    }
    if (shown?.length === tracks.length && shown.every(([r, c], i) => tracks[i][0] === r && tracks[i][1] === c)) return;
    tiles.setHighlights(tracks, TRACK_STYLE);
  }

  function clear() {
    lastHit = -Infinity;
    for (const train of active) {
      train.afterglow?.destroy();
      train.sprite.destroy({ children: true });
    }
    active.length = 0;
    for (const puff of smoke) puff.sprite.destroy({ children: true });
    smoke.length = 0;
    syncTracks(null);
    starlight.clear();
  }

  function makeLamp() {
    lightTexture ??= headlightTexture(P);
    const lamp = new P.Sprite(lightTexture);
    lamp.anchor.set(LIGHT_REACH, 0.5);
    lamp.blendMode = P.BLEND_MODES.ADD;
    return lamp;
  }

  function approach(extra) {
    if (!Number.isFinite(extra?.at) || !textures.every(Boolean)) return;
    const sprite = new P.Container();
    const roof = extra.axis === 'col' && overhead[extra.dir] ? ROOF[extra.dir] : null;
    const lamp = makeLamp();
    lamp.visible = false;
    sprite.addChild(lamp);
    trainLayer.addChild(sprite);
    const train = { sprite, lamp, roof, extra, start: extra.at, cars: [], length: 0 };
    if (roof && gangway) train.links = [];
    active.push(train);
    return train;
  }

  function depart(extra, gameTime) {
    if (!textures.every(Boolean) || !extra || !Number.isFinite(gameTime)) return;
    const count = extra.carCount ?? 3; // Older replays used a fixed engine and two carriages.
    if (!Number.isInteger(count) || count < 3) return;
    const start = Number.isFinite(extra.at) ? extra.at : gameTime;
    // Promote one matching preview per departure. Older replays can start directly at entry.
    const train =
      active.find(
        (t) =>
          !t.cars.length &&
          t.extra.index === extra.index &&
          t.extra.dir === extra.dir &&
          Math.abs(t.start - start) < 0.1,
      ) ?? approach({ ...extra, at: start });
    const { sprite, cars, roof } = train;
    // Keep the last visible offscreen beam in screen coordinates while the
    // engine's own light takes over. Never move a visible hot core across the gap.
    if (train.previewBeam && train.lamp.visible) {
      const glow = makeLamp();
      Object.assign(glow, train.previewBeam);
      glow.width = train.lamp.width;
      glow.height = train.lamp.height;
      glow.alpha = train.lamp.alpha;
      trainLayer.addChild(glow);
      train.afterglow = glow;
      train.previewAlpha = glow.alpha;
    }
    const parts = roof ? overhead[extra.dir] : textures;
    const wheels = [];
    for (let i = 0; i < count; i++) {
      const texture = parts[i === 0 ? 0 : i === count - 1 ? 2 : 1];
      const car = roof
        ? roofMesh(P, texture, train.links ? ROOF_SEGMENTS : 1, !!train.links && i === 0 && extra.dir === 'UP')
        : new P.Sprite(texture);
      const reverse = roof && extra.dir === 'DOWN';
      if (i && train.links) {
        const link = roofMesh(P, gangway, 1);
        train.links.push(link);
        sprite.addChildAt(link, reverse ? 0 : sprite.children.length - 1);
      }
      cars.push(car);
      sprite.addChildAt(car, reverse ? 0 : sprite.children.length - 1);
      if (i > 0) {
        const offset = (i * TRAIN_CAR_STEP) / TRAIN_CAR_WIDTH;
        for (const wheel of CAR_WHEELS) wheels.push(offset + wheel);
      }
    }
    sprite.alpha = 0.95;
    const length = trainLength(count);
    starlight.depart(
      extra,
      start,
      length,
      Number(extra.dur) || Math.abs(extra.to - extra.from) / TRAIN_TILES_PER_SECOND,
    );
    const emitters = [ENGINE_WHEELS, wheels].map((positions) => ({
      positions,
      index: Math.floor(random() * positions.length),
      next: start + SMOKE_BURST_AT + between(0.15, 0.3),
    }));
    const trails = { wheels: [...ENGINE_WHEELS, ...wheels], next: start + 0.6, band: null };
    Object.assign(train, { extra, start, length, wheels, burstDone: false, emitters, trails });
  }

  function emitTrail(train, scale, gameTime, head, span) {
    const trails = train.trails;
    if (gameTime < trails.next) return;
    // Follow the wheels crossing the field, including the tail of a long train.
    const visible = trails.wheels.filter((wheel) => {
      const distance = head - wheel * TRAIN_CAR_WIDTH;
      return distance >= 0 && distance <= span + 0.5;
    });
    if (!visible.length) return;
    const wheel = visible[Math.floor(random() * visible.length)];
    // Keep neighbouring trails distinct. Length is sampled independently of density.
    const n = TRAIL_OPACITY.length;
    trails.band =
      trails.band == null ? Math.floor(random() * n) : (trails.band + 1 + Math.floor(random() * (n - 1))) % n;
    emitSmoke(train, scale, gameTime, wheel, false, between(...TRAIL_OPACITY[trails.band]));
    trails.next = gameTime + between(0.24, 0.38);
  }

  function emitSmoke(train, scale, gameTime, wheel, burst, trailAlpha = null) {
    const engine = wheel < 1;
    const variant = pickSmoke(engine ? 'engine' : 'carriage');
    if (!variant) return;
    const trail = trailAlpha != null;
    const image = new P.Sprite(variant.texture);
    // Pin the narrow end to the wheel at emission so expansion grows back along the wake.
    image.anchor.set(...variant.tip);
    // The broad plume dips by the wheel and curls up at the rear. The rightward train
    // already mirrors the body, so only the native left-facing pose and its rotations need a flip.
    const flip = variant.dipAtWheel && train.sprite.scale.x > 0;
    if (flip) image.scale.y = -1;
    const tipAngle = flip ? -variant.tipAngle : variant.tipAngle;
    const baseSize = burst ? (engine ? 1.5 : 1.28) : engine ? 1.08 : 0.96;
    const width = scale * baseSize * variant.size * between(0.8, 1.25);
    // Align each original tip before stretching, so even diagonal plumes keep their thickness.
    const sprite = trail ? new P.Container() : image;
    if (trail) {
      image.rotation = -tipAngle;
      sprite.addChild(image);
    }
    const angle = train.sprite.rotation;
    // Sample once in train-local coordinates, so turning the train turns the spread too.
    const jitter = engine ? 0.11 : 0.08;
    const x = train.sprite.scale.x * scale * (TRAIN_CAR_WIDTH * wheel + between(-jitter, jitter));
    // Alternate between the two wheel lines visible from above.
    if (train.roof) train.smokeSide = -(train.smokeSide || 1);
    const y = train.roof
      ? scale * train.smokeSide * ((engine ? 0.91 : 0.78) + between(-0.05, 0.08))
      : scale * (engine ? between(0.29, 0.44) : between(0.26, 0.4));
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const projected = train.columnPoint?.(x / scale, y / scale);
    const originX = projected?.x ?? train.sprite.x + cosine * x - sine * y;
    const originY = projected?.y ?? train.sprite.y + sine * x + cosine * y;
    const { vx, vy } = train;
    const drift = scale * 0.28 * between(0.75, 1.3);
    sprite.x = originX;
    sprite.y = originY;
    const spread = trail ? MAX_SMOKE_ANGLE / 2 : MAX_SMOKE_ANGLE;
    sprite.rotation = Math.atan2(vy, vx) - (trail ? 0 : tipAngle) + between(-spread, spread);
    sprite.alpha = 0;
    smokeLayer.addChild(sprite);
    smoke.push({
      sprite,
      image,
      stretch: trail ? between(1.8, 3.3) : 1,
      x: originX,
      y: originY,
      vx: -vx * drift,
      vy: -vy * drift - scale * variant.lift,
      born: gameTime,
      life: trail ? between(1.15, 1.85) : between(burst ? 1.1 : 0.8, 1.5),
      alpha: trailAlpha ?? (burst ? (engine ? 0.76 : 0.68) : between(0.32, engine ? 0.86 : 0.78)),
      width,
      aspect: variant.aspect,
    });
    if (smoke.length > MAX_SMOKE) smoke.shift().sprite.destroy({ children: true });
  }

  function update(gameTime, camera, tracks, speed = 2, viewport = null) {
    syncTracks(tracks);
    starlight.update(gameTime, camera, tracks);
    let rumble = 0;
    for (let i = active.length - 1; i >= 0; i--) {
      const train = active[i];
      const e = train.extra;
      const span = Math.abs(e.to - e.from);
      const duration = Number(e.dur) || span / TRAIN_TILES_PER_SECOND;
      const tailTime = (train.length * duration) / span;
      const elapsed = gameTime - train.start;
      const preview = !train.cars.length;
      const remaining = duration + tailTime - elapsed;
      if (preview ? elapsed > 0.15 : remaining < 0) {
        train.afterglow?.destroy();
        train.sprite.destroy({ children: true });
        active.splice(i, 1);
        continue;
      }
      const fade = clamp01(1 + elapsed / (speed * LIGHT_LEAD));
      if (preview && !fade) {
        train.lamp.visible = false;
        continue;
      }
      // The lane midpoint and exit determine the screen direction for lights and smoke.
      const mid = (e.from + e.to) / 2;
      const rx = e.axis === 'row' ? mid : e.index;
      const ry = e.axis === 'row' ? e.index : mid;
      const centre = camera.project(rx, ry, 0);
      const exit = e.axis === 'row' ? camera.project(e.to, ry, 0) : camera.project(rx, e.to, 0);
      if (!centre || !exit) continue;
      const distance = Math.hypot(exit.x - centre.x, exit.y - centre.y);
      if (!distance) continue;
      train.vx = (exit.x - centre.x) / distance;
      train.vy = (exit.y - centre.y) / distance;
      const cameraScale = camera.scaleAt?.(camera.tx, camera.ty, 0);
      const scale = Number.isFinite(cameraScale) && cameraScale > 0 ? cameraScale : 64;
      const carWidth = scale * TRAIN_CAR_WIDTH;
      const lamp = train.lamp;
      lamp.visible = true;
      // Shorten more slowly than the engine advances so the beam tip never snaps back.
      const travelled = (Math.max(0, elapsed) * span) / duration;
      lamp.width = scale * Math.max(5, (preview ? 6 : (train.entryWidth ?? 6)) - travelled * 0.75);
      lamp.height = scale * 3;
      lamp.alpha = preview ? 0.95 * clamp01((fade * LIGHT_LEAD) / LIGHT_FADE_IN) : 1;
      if (train.roof) {
        projectColumn(train, camera, preview && viewport?.height ? 0 : (elapsed / duration) * span);
        const source = train.columnPoint(train.links ? (e.dir === 'DOWN' ? 2.42 : 0.14) : train.roof.light);
        lamp.rotation = Math.atan2(-train.vy, -train.vx);
        lamp.x = source.x;
        lamp.y = source.y;
      } else {
        for (const [index, car] of train.cars.entries()) {
          car.x = scale * TRAIN_CAR_STEP * index;
          if (car.texture?.baseTexture && !car.texture.baseTexture.valid) continue;
          car.width = carWidth;
          car.height = carWidth * (car.texture.height / car.texture.width);
          car.y = -car.height * SIDE.baseline;
        }
        lamp.x = carWidth * SIDE.lampX;
        lamp.y = carWidth * (384 / 1200) * (SIDE.lampY - SIDE.baseline);
        const travel = (preview ? -span / 2 - (1 - fade) * 1.35 : (elapsed / duration - 0.5) * span) * scale;
        train.sprite.x = centre.x + train.vx * travel;
        train.sprite.y = centre.y + train.vy * travel;
        if (e.axis === 'row') {
          lamp.rotation = -LIGHT_TILT;
          // Source art faces left. Reflect rightward trains horizontally; rotating by π turns them upside down.
          train.sprite.rotation = 0;
          train.sprite.scale.x = e.dir === 'RIGHT' ? -1 : 1;
        } else {
          train.sprite.rotation = Math.atan2(-train.vy, -train.vx);
          train.sprite.scale.x = 1;
        }
      }
      if (preview && e.axis === 'row' && viewport?.width) {
        // The board can end well inside a wide viewport. Clamp the mirrored
        // lamp centre in screen space, keeping the beam at its normal height.
        const rear = train.sprite.scale.x;
        const edge = rear > 0 ? viewport.width : 0;
        const margin = scale * (0.55 + (1 - fade) * 1.35);
        const sourceX = train.sprite.x + rear * lamp.x;
        const shift = Math.max(0, margin + rear * (edge - sourceX));
        train.sprite.x += rear * shift;
        lamp.y -= shift * Math.tan(LIGHT_TILT);
        const reach = LIGHT_REACH * Math.cos(LIGHT_TILT);
        lamp.width = Math.max(lamp.width + shift / reach, (rear * (sourceX - centre.x) + shift + scale * 1.4) / reach);
        train.entryWidth = (lamp.width - shift / reach) / scale;
        train.previewBeam = {
          x: sourceX + rear * shift,
          y: train.sprite.y + lamp.y,
          rotation: rear > 0 ? -LIGHT_TILT : Math.PI + LIGHT_TILT,
        };
      }
      if (preview && e.axis === 'col' && viewport?.height && Math.abs(train.vy) > 0.001) {
        // Board entry is often well inside the viewport. Keep the hot core outside
        // the screen until the engine exists, extending only the beam into view.
        const boundary = train.vy > 0 ? 0 : viewport.height;
        const margin = scale * (0.55 + (1 - fade) * 1.35);
        const y = boundary - Math.sign(train.vy) * margin;
        const source = train.roof ? lamp : centre;
        const x = source.x + ((y - source.y) * train.vx) / train.vy;
        const offset = train.roof ? (source.y - y) / train.vy : 0;
        if (train.roof) {
          lamp.x = x;
          lamp.y = y;
        } else {
          train.sprite.x = x;
          train.sprite.y = y;
          lamp.x = lamp.y = 0;
        }
        lamp.width = Math.max(
          lamp.width + offset / LIGHT_REACH,
          (Math.hypot(x - centre.x, y - centre.y) + scale * 1.4) / LIGHT_REACH,
        );
        train.entryWidth = (lamp.width - offset / LIGHT_REACH) / scale;
        train.previewBeam = { x, y, rotation: Math.atan2(-train.vy, -train.vx) };
      }
      if (preview) continue;
      // A departure can arrive before the engine image has finished loading.
      if (train.cars[0].texture?.baseTexture?.valid === false) lamp.visible = false;
      if (train.afterglow) {
        const u = clamp01(elapsed / (speed * LIGHT_HANDOFF));
        lamp.alpha = u * u * (3 - 2 * u);
        train.afterglow.alpha = train.previewAlpha * (1 - lamp.alpha);
        if (u === 1) {
          train.afterglow.destroy();
          train.afterglow = null;
        }
      }
      // Concurrent trains share the strongest envelope, including the last carriage's fade-out.
      const entry = clamp01(1 - elapsed / (speed * 0.2));
      rumble = Math.max(rumble, (1.1 + 1.6 * entry) * clamp01(remaining / (speed * 0.35)));
      if (smokeVariants.length && !train.burstDone && elapsed >= SMOKE_BURST_AT) {
        train.burstDone = true;
        if (elapsed < 1.5)
          for (const wheel of [...ENGINE_BURST, ...train.wheels]) emitSmoke(train, scale, gameTime, wheel, true);
      }
      if (!smokeLayer) continue;
      emitTrail(train, scale, gameTime, (elapsed / duration) * span, span);
      for (const emitter of train.emitters) {
        if (gameTime < emitter.next) continue;
        emitSmoke(train, scale, gameTime, emitter.positions[emitter.index], false);
        emitter.index = (emitter.index + 1) % emitter.positions.length;
        emitter.next = gameTime + between(0.15, 0.3);
      }
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      const puff = smoke[i];
      const age = gameTime - puff.born;
      if (age >= puff.life) {
        puff.sprite.destroy({ children: true });
        smoke.splice(i, 1);
        continue;
      }
      const fade = Math.max(0, 1 - age / puff.life);
      const size = 1 + (age / puff.life) * 0.35;
      puff.sprite.x = puff.x + puff.vx * age;
      puff.sprite.y = puff.y + puff.vy * age;
      puff.image.width = puff.width * size;
      puff.image.height = puff.width * puff.aspect * size;
      if (puff.stretch > 1) puff.sprite.scale.x = 1 + (puff.stretch - 1) * clamp01(age / 0.2);
      puff.sprite.alpha = puff.alpha * fade * Math.min(1, 0.6 + age / 0.12);
    }
    const hitAge = (gameTime - lastHit) / speed;
    const hit = 4.6 * clamp01(1 - hitAge / 0.25);
    if (!(rumble || hit)) return null;
    const t = gameTime / speed;
    const bounce =
      hit > rumble ? hit * Math.cos(hitAge * 78) : rumble * (0.72 * Math.sin(t * 62) + 0.28 * Math.sin(t * 103));
    return { x: Math.max(rumble, hit) * 0.32 * Math.sin(t * 47), y: bounce };
  }

  function destroy() {
    clear();
    lightTexture?.destroy(true);
    starlight.destroy();
  }

  return {
    clear,
    destroy,
    approach,
    depart,
    update,
    impact: (time) => {
      lastHit = time;
    },
  };
}
