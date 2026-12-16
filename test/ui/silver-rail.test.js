import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSilverRailVisual } from '../../public/js/render/silverRail.js';
import { createRailStarlight } from '../../public/js/render/railStarlight.js';
import { presetCamera } from '../../public/js/render/projection.js';
import { TileField } from '../../public/js/render/tiles.js';
import { rng } from '../../public/js/render/textures.js';

class Container {
  children = [];
  scale = { x: 1, y: 1 };
  addChild(child) {
    this.children.push(child);
  }
  addChildAt(child, index) {
    this.children.splice(index, 0, child);
  }
  destroy() {
    this.destroyed = true;
  }
}
class Sprite extends Container {
  constructor(texture) {
    super();
    this.texture = texture;
    this.anchor = {
      set(x, y) {
        this.x = x;
        this.y = y;
      },
    };
  }
}
class Graphics extends Container {
  clear() {
    this.polygons = [];
  }
  beginFill() {}
  lineStyle() {}
  drawPolygon(points) {
    this.polygons.push(points);
  }
  endFill() {}
}

const P = {
  SimpleMesh: class extends Sprite {
    constructor(texture, vertices) {
      super(texture);
      this.vertices = vertices;
    }
  },
  Container,
  Sprite,
  Graphics,
  ALPHA_MODES: { PMA: 1 },
  BLEND_MODES: { ADD: 1 },
  Texture: {
    from: (url) => ({ url, width: 1200, height: 384 }),
    fromBuffer: (pixels, width, height) => ({ pixels, width, height }),
  },
};

function makeTiles() {
  return Object.assign(Object.create(TileField.prototype), {
    highlights: new Map(),
    rowSurfaces: new Map(),
    hlGfx: new Graphics(),
  });
}

test('starlight reverses train travel, pauses and disperses beyond both rail edges', () => {
  for (const [dir, dx, dy] of [
    ['UP', 0, -1],
    ['DOWN', 0, 1],
    ['LEFT', 1, 0],
    ['RIGHT', -1, 0],
  ]) {
    const overlay = new Container();
    const surface = new Container();
    surface.addChild = (s) => {
      s.parent = surface;
      surface.children.push(s);
    };
    const fx = createRailStarlight(P, { layers: { overlay }, heightAt: () => 0.3, surfaceLayer: () => surface });
    const cam = {
      scaleAt: () => 100,
      project(x, y, z, out) {
        out.x = x * 100;
        out.y = y * 100;
      },
    };
    const frame = (t) => {
      fx.update(t, cam, [[0, 0, [dir]]]);
      return surface.children
        .filter((s) => s.width < 60)
        .map((s) => [s.x * dx + s.y * dy, s.y * dx - s.x * dy, s.alpha]);
    };
    const before = frame(1);
    assert.deepEqual(frame(1), before);
    const after = frame(1.01);
    assert.ok(after.length > 0);
    assert.ok(
      after.every(([u], i) => u > before[i][0] || u - before[i][0] < -95),
      dir,
    );
    const samples = Array.from({ length: 20 }, (_, i) => frame(i / 10)).flat();
    for (const side of [-1, 1]) assert.ok(samples.some(([, v, alpha]) => v * side > 50 && alpha > 0.2));
    assert.equal(overlay.children.length, 0);
    fx.clear();
    assert.ok(surface.children.every((s) => s.destroyed));
  }
});

test('rail light follows train coverage and fades after the tail on the battle clock', () => {
  const overlay = new Container();
  overlay.addChild = (s) => {
    s.parent = overlay;
    overlay.children.push(s);
  };
  const fx = createRailStarlight(P, { layers: { overlay }, heightAt: () => 0 });
  const cam = {
    scaleAt: () => 100,
    project(x, y, z, out) {
      out.x = x * 100;
      out.y = y * 100;
    },
  };
  const tracks = [
    [10, 0, ['RIGHT']],
    [10, 3, ['RIGHT']],
    [11, 3, ['RIGHT']],
  ];
  const read = (t) => {
    fx.update(t, cam, tracks);
    return overlay.children.filter((s) => !s.destroyed && s.width > 100 && s.height > 100).map((s) => s.alpha);
  };
  const lane = { axis: 'row', index: 10, dir: 'RIGHT', from: -0.5, to: 3.5 };
  fx.depart(lane, 1, 10, 4);
  fx.update(1, cam, []);
  const base = read(1);
  const early = read(2);
  assert.ok(early[0] > base[0]);
  assert.deepEqual(early.slice(1), base.slice(1));
  assert.deepEqual(read(10), [early[0], early[0], base[2]]);
  const fade = read(12.3);
  assert.ok(fade[0] > base[0] && fade[0] < early[0]);
  assert.equal(fade[1], early[0]);
  assert.deepEqual(read(12.3), fade);
  assert.deepEqual(read(17), base);
  fx.depart(lane, 18, 10, 4);
  fx.clear();
  assert.deepEqual(read(20), base);
});

test('crossing tracks retain both particle streams with reduced additive brightness', () => {
  const overlay = new Container();
  overlay.addChild = (s) => {
    s.parent = overlay;
    overlay.children.push(s);
  };
  const fx = createRailStarlight(P, { layers: { overlay }, heightAt: () => 0 });
  const cam = {
    scaleAt: () => 100,
    project(x, y, z, out) {
      out.x = x * 100;
      out.y = y * 100;
    },
  };
  const frame = (dirs) => {
    fx.update(1, cam, [[0, 0, dirs]]);
    return overlay.children.filter((s) => s.visible).map((s) => s.alpha);
  };
  const one = frame(['RIGHT']);
  const both = frame(['RIGHT', 'UP']);
  assert.equal(both.length, 2 * one.length);
  assert.ok(one.every((alpha, i) => Math.abs(both[i] - alpha / Math.sqrt(2)) < 1e-6));
  assert.deepEqual(frame(['RIGHT']), one);
  fx.clear();
});

test('tracks follow raised surfaces, recover after a selection clear and leave other highlights alone', () => {
  const tiles = makeTiles();
  const raised = { _hl: new Graphics() };
  tiles.rowSurfaces.set(10, raised);
  tiles.surfaceLayer = (row) => tiles.rowSurfaces.get(row);
  tiles.heightAt = (_, col) => (col === 4 ? 0.3 : 0);
  tiles._p = {};
  tiles.cam = {
    project(x, y, z, out) {
      out.x = x;
      out.y = y - z;
    },
    scaleAt: () => 64,
  };
  const visual = createSilverRailVisual({ Container, Sprite, Graphics }, new Container(), tiles, {});
  const tracks = [
    [10, 4],
    [10, 5],
  ];
  visual.update(30, tiles.cam, tracks);
  assert.equal(tiles.hlGfx.polygons.length, 1);
  assert.equal(raised._hl.polygons.length, 1);
  assert.ok(Math.abs(tiles.hlGfx.polygons[0][1] - raised._hl.polygons[0][1] - 0.3) < 1e-6);
  tiles.clearHighlights();
  visual.update(31, tiles.cam, tracks);
  assert.equal(raised._hl.polygons.length, 1);
  tiles.setHighlights([[9, 5]], 'hover');
  visual.clear();
  assert.equal(raised._hl.polygons.length, 0);
  assert.deepEqual([...tiles.highlights.keys()], ['hover']);
});

test('train art is assembled and translated along the projected lane; tracks remain drawn', () => {
  const trainLayer = new Container();
  const tiles = makeTiles();
  const visual = createSilverRailVisual(P, trainLayer, tiles, {
    'silver-rail-engine': 'engine.png',
    'silver-rail-car-one': 'car1.png',
    'silver-rail-car-two': 'car2.png',
  });
  const camera = { tx: 5, ty: 10, scaleAt: () => 30, project: (x, y) => ({ x: x * 10, y: y * 10 }) };
  visual.depart({ axis: 'row', index: 10, dir: 'RIGHT', from: 1.5, to: 10.5, dur: 2 }, 25);
  visual.update(26, camera, [[10, 5]]);
  assert.equal(trainLayer.children.length, 1);
  assert.deepEqual(
    trainLayer.children[0].children.slice(0, -1).map((s) => s.texture.url),
    ['engine.png', 'car1.png', 'car2.png'],
  );
  assert.equal(trainLayer.children[0].x, 60);
  for (const car of trainLayer.children[0].children.slice(0, -1)) {
    assert.equal(car.width, 300);
    assert.equal(car.height, 96);
    assert.equal(car.y, -76);
  }
  assert.ok(trainLayer.children[0].children[0].height > 60, 'engine art exceeds a two-tile character silhouette');
  assert.equal(trainLayer.children[0].rotation, 0);
  assert.equal(trainLayer.children[0].scale.x, -1);
  visual.depart({ axis: 'row', index: 10, dir: 'LEFT', from: 10.5, to: 1.5, dur: 2 }, 25);
  visual.update(26, camera, [[10, 5]]);
  assert.equal(trainLayer.children[1].rotation, 0);
  assert.equal(trainLayer.children[1].scale.x, 1);
  assert.equal(tiles.highlights.size, 1);
  visual.update(30, camera, [[10, 5]]);
  assert.equal(trainLayer.children[0].destroyed, undefined, 'the enlarged tail is still crossing');
  visual.update(32, camera, [[10, 5]]);
  assert.ok(!trainLayer.children[0].destroyed, 'the new tail survives the old end time');
  visual.update(34, camera, [[10, 5]]);
  assert.equal(trainLayer.children[0].destroyed, true);
  assert.equal(trainLayer.children[1].destroyed, true);
  assert.equal(tiles.highlights.size, 1);
  visual.clear();
  assert.equal(tiles.highlights.size, 0);
});

test('only middle cars repeat and the tail stays visible through its own crossing', () => {
  const layer = new Container();
  const visual = createSilverRailVisual(P, layer, makeTiles(), {
    'silver-rail-engine': 'engine',
    'silver-rail-car-one': 'one',
    'silver-rail-car-two': 'two',
  });
  const camera = { scaleAt: () => 30, project: (x, y) => ({ x: x * 30, y: -y * 30 }) };
  const lane = { axis: 'row', index: 10, dir: 'RIGHT', from: -0.5, to: 10.5, dur: 2 };
  visual.depart({ ...lane, carCount: 2 }, 0);
  assert.equal(layer.children.length, 0);
  for (const carCount of [3, 4, 5]) visual.depart({ ...lane, carCount }, 0);
  assert.deepEqual(
    layer.children.map((t) => t.children.slice(0, -1).map((s) => s.texture.url)),
    [
      ['engine', 'one', 'two'],
      ['engine', 'one', 'one', 'two'],
      ['engine', 'one', 'one', 'one', 'two'],
    ],
  );
  const longest = layer.children[2];
  visual.update(1 + (4 * 9.7 * 2) / 11, camera);
  assert.ok(Math.abs(longest.x - longest.children[4].x - camera.project(5, 10).x) < 1e-6);
  visual.update(8.5, camera);
  assert.ok(layer.children[0].destroyed);
  assert.ok(!longest.destroyed, 'the five-member tail is still on screen');
  visual.update(11, camera);
  assert.ok(longest.destroyed);
});

const railArt = { 'silver-rail-engine': 'engine', 'silver-rail-car-one': 'one', 'silver-rail-car-two': 'two' };
const railCamera = { scaleAt: () => 100, project: (x, y) => ({ x: x * 100, y: -y * 100 }) };

test('all four directions add one middle car per extra member at the same spacing', () => {
  const art = { ...railArt };
  for (const suffix of ['up', 'down']) {
    art[`silver-rail-engine-${suffix}`] = 'engine';
    art[`silver-rail-middle-${suffix}`] = 'one';
    art[`silver-rail-tail-${suffix}`] = 'two';
  }
  for (const dir of ['RIGHT', 'LEFT', 'UP', 'DOWN']) {
    const row = dir === 'LEFT' || dir === 'RIGHT';
    const forward = dir === 'RIGHT' || dir === 'UP';
    const start = row ? -0.5 : 8.5,
      end = row ? 10.5 : 12.5;
    for (const carCount of [2, 3, 4, 5, 7]) {
      const layer = new Container();
      const visual = createSilverRailVisual(P, layer, makeTiles(), art);
      visual.depart(
        {
          axis: row ? 'row' : 'col',
          dir,
          index: row ? 10 : 6,
          from: forward ? start : end,
          to: forward ? end : start,
          dur: (end - start) / 5.5,
          carCount,
        },
        0,
      );
      if (carCount === 2) {
        assert.equal(layer.children.length, 0);
        continue;
      }
      visual.update(0.3, railCamera);
      const cars = layer.children[0].children.slice(0, -1);
      if (dir === 'DOWN') cars.reverse();
      assert.deepEqual(
        cars.map((c) => c.texture.url),
        ['engine', ...Array(carCount - 2).fill('one'), 'two'],
      );
      for (const [i, car] of cars.entries()) {
        const distance = row ? car.x : (car.vertices[1] - cars[0].vertices[1]) * (forward ? 1 : -1);
        assert.ok(Math.abs(distance - i * 970) < 0.001, dir);
      }
    }
  }
});
const right = { axis: 'row', index: 10, dir: 'RIGHT', from: -0.5, to: 10.5, dur: 2, at: 25 };

test('only the headlight precedes the train by one real second and stays attached on all four routes', () => {
  for (const [dir, dx, dy] of [
    ['LEFT', -1, 0],
    ['RIGHT', 1, 0],
    ['UP', 0, -1],
    ['DOWN', 0, 1],
  ]) {
    for (const speed of [1, 2]) {
      const layer = new Container();
      const visual = createSilverRailVisual(P, layer, makeTiles(), railArt);
      const positive = dx > 0 || dy < 0;
      const span = dx ? 11 : 4;
      const lane = {
        ...right,
        dir,
        axis: dx ? 'row' : 'col',
        from: positive ? 0 : span,
        to: positive ? span : 0,
        dur: span / 5.5,
      };
      visual.approach(lane);
      const train = layer.children[0];
      const lamp = train.children[0];
      visual.update(25 - speed * 1.01, railCamera, [], speed);
      assert.equal(lamp.visible, false);
      assert.equal(visual.update(25 - speed * 0.95, railCamera, [], speed), null, 'no shake before entry');
      assert.equal(train.children.length, 1);
      assert.ok(lamp.visible && lamp.alpha > 0 && lamp.alpha < 0.95);
      visual.update(25 - speed * 0.8, railCamera, [], speed);
      assert.equal(lamp.alpha, 0.95, 'the beam reaches full intensity while the engine is still outside');
      assert.equal(lamp.blendMode, P.BLEND_MODES.ADD);
      const before = train.x * dx + train.y * dy;
      visual.update(25, railCamera, [], speed);
      const at = train.x * dx + train.y * dy;
      assert.ok(at > before);
      assert.ok(lamp.width * lamp.anchor.x > lamp.x, 'beam projects past the nose');
      assert.ok(Math.abs(-train.scale.x * Math.cos(train.rotation) - dx) < 1e-6);
      assert.ok(Math.abs(-train.scale.x * Math.sin(train.rotation) - dy) < 1e-6);
      visual.depart(lane, 25);
      visual.update(25, railCamera, [], speed);
      assert.equal(layer.children.length, 1);
      assert.equal(train.children.at(-1), lamp);
      assert.equal(train.x * dx + train.y * dy, at, 'entry does not jump');
      assert.equal(train.children[0].texture.url, 'engine');
      visual.update(26, railCamera, [], speed);
      assert.ok(
        Math.abs(train.x * dx + train.y * dy - at - 550) < 1e-6,
        '5.5 tiles per game second in every direction',
      );
      visual.clear();
      assert.ok(train.destroyed);
    }
  }
});

test('rumble freezes on pause, peaks once on impact and fades with the tail without summing multiple trains', () => {
  const visual = createSilverRailVisual(P, new Container(), makeTiles(), railArt);
  const sample = (t) => visual.update(t, railCamera, [], 2);
  visual.depart(right, 25);
  const rolling = sample(26);
  assert.ok(Math.abs(rolling.y) <= 1.1 && Math.abs(rolling.x) <= 0.36);
  assert.deepEqual(sample(26), rolling);
  visual.depart({ ...right, index: 11 }, 25);
  assert.deepEqual(sample(26), rolling);
  visual.impact(26);
  assert.equal(sample(26).y, 4.6);
  assert.ok(Math.abs(sample(26.5).y) <= 1.1);
  const end = 27 + (29.4 * 2) / 11;
  assert.ok(Math.abs(sample(end - 0.01).y) < 0.02);
  assert.equal(sample(end + 0.01), null);
  visual.impact(33);
  visual.clear();
  assert.equal(sample(33), null);
});

test('a missed departure removes the preview without spawning a train or shaking the field', () => {
  const layer = new Container();
  const visual = createSilverRailVisual(P, layer, makeTiles(), railArt);
  visual.approach(right);
  assert.equal(visual.update(25.2, railCamera), null);
  assert.equal(layer.children[0].destroyed, true);
});

test('row previews keep the hot core beyond both screen edges even on a centred narrow board', () => {
  for (const dir of ['LEFT', 'RIGHT']) {
    const layer = new Container();
    const visual = createSilverRailVisual(P, layer, makeTiles(), railArt);
    const lane = dir === 'RIGHT' ? right : { ...right, dir, from: right.to, to: right.from };
    const camera = { scaleAt: () => 64, project: (x) => ({ x: 960 + (x - 5) * 64, y: 400 }) };
    const vp = { width: 1920, height: 800 };
    visual.approach(lane);
    const train = layer.children[0];
    const lamp = train.children[0];
    const source = () => train.x + train.scale.x * lamp.x;
    for (const time of [23.1, 24.9, 25, 25.1]) {
      visual.update(time, camera, [], 2, vp);
      assert.ok(lamp.visible && (dir === 'LEFT' ? source() > vp.width : source() < 0));
      assert.ok(Math.abs(source() - 960) < lamp.anchor.x * lamp.width);
    }
    visual.depart(lane, 25);
    const engine = train.children[0];
    engine.texture.baseTexture = { valid: false };
    visual.update(25.1, camera, [], 2, vp);
    assert.equal(lamp.visible, false);
    engine.texture.baseTexture.valid = true;
    visual.update(25.2, camera, [], 2, vp);
    assert.ok(lamp.visible && source() > 0 && source() < vp.width);
  }
});

test('entry preserves the preview beam and fades to the mounted lamp at either playback speed', () => {
  const vp = { width: 1366, height: 768 };
  const camera = presetCamera('unite', vp);
  for (const dir of ['LEFT', 'RIGHT', 'UP', 'DOWN']) {
    for (const speed of [1, 2]) {
      const row = dir === 'LEFT' || dir === 'RIGHT';
      const [from, to] = { LEFT: [20.5, -0.5], RIGHT: [-0.5, 20.5], UP: [8.5, 12.5], DOWN: [12.5, 8.5] }[dir];
      const lane = { axis: row ? 'row' : 'col', index: 9, dir, from, to, at: 25, dur: Math.abs(to - from) / 5.5 };
      const layer = new Container();
      const art = { ...railArt };
      for (const part of ['engine', 'middle', 'tail']) art[`silver-rail-${part}-${dir.toLowerCase()}`] = part;
      const visual = createSilverRailVisual(P, layer, makeTiles(), art);
      visual.approach(lane);
      visual.update(24.99, camera, [], speed, vp);
      const train = layer.children[0],
        lamp = train.children[0];
      const before = [
        row ? train.x + train.scale.x * lamp.x : lamp.x,
        row ? train.y + lamp.y : lamp.y,
        lamp.width,
        lamp.height,
        lamp.alpha,
      ];
      visual.depart(lane, 25);
      visual.update(25, camera, [], speed, vp);
      const glow = layer.children[1];
      assert.deepEqual([glow.x, glow.y, glow.width, glow.height, glow.alpha], before);
      assert.equal(lamp.alpha, 0);
      visual.update(25 + 0.13 * speed, camera, [], speed, vp);
      assert.ok(Math.abs(lamp.alpha - 0.5) < 1e-6);
      assert.ok(Math.abs(glow.alpha + train.alpha * lamp.alpha - before[4]) < 1e-6);
      visual.update(25 + 0.3 * speed, camera, [], speed, vp);
      assert.ok(glow.destroyed);
      assert.equal(lamp.alpha, 1);
    }
  }
});

test('column previews stay beyond the viewport, then the lamp and roof follow the same perspective', () => {
  for (const vp of [
    { width: 1342, height: 710 },
    { width: 720, height: 960 },
  ]) {
    const cam = presetCamera('normal', vp);
    for (const dir of ['UP', 'DOWN']) {
      const up = dir === 'UP';
      const layer = new Container();
      const art = { ...railArt };
      for (const part of ['engine', 'middle', 'tail']) art[`silver-rail-${part}-${dir.toLowerCase()}`] = part;
      const visual = createSilverRailVisual(P, layer, makeTiles(), art);
      const lane = {
        dir,
        axis: 'col',
        index: up ? 9 : 1,
        from: up ? 8.5 : 12.5,
        to: up ? 12.5 : 8.5,
        dur: 4 / 5.5,
        at: 25,
      };
      visual.approach(lane);
      const train = layer.children[0],
        lamp = train.children[0];
      for (const t of [23.2, 24, 24.99, 25]) {
        visual.update(t, cam, [], 2, vp);
        assert.ok(lamp.visible && (up ? lamp.y > vp.height : lamp.y < 0));
        assert.ok(lamp.y * Math.sign(up ? 1 : -1) - (up ? vp.height : 0) < lamp.width * 0.85);
      }
      visual.depart(lane, 25);
      visual.update(25 + 2 / 5.5, cam, [], 2, vp);
      const car = up ? train.children[0] : train.children.at(-2);
      const v = car.vertices;
      assert.ok(v[2] - v[0] < v.at(-2) - v.at(-4));
      for (let j = 0; j < v.length; j += 4) assert.equal(v[j + 1], v[j + 3]);
      const source = cam.project(lane.index, 10.5 + (up ? 0.33 : 2.08), 0);
      assert.ok(Math.hypot(lamp.x - source.x, lamp.y - source.y) < 0.01);
    }
  }
});

test('arched trains interleave one gangway per join and keep the lamp attached', () => {
  const vp = { width: 960, height: 540 };
  const cam = presetCamera('normal', vp);
  for (const dir of ['UP', 'DOWN'])
    for (const carCount of [3, 5, 7]) {
      const up = dir === 'UP';
      const layer = new Container();
      const art = { ...railArt, 'silver-rail-gangway': 'joint' };
      for (const part of ['engine', 'middle', 'tail']) art[`silver-rail-${part}-${dir.toLowerCase()}`] = part;
      const visual = createSilverRailVisual(P, layer, makeTiles(), art);
      const lane = {
        dir,
        axis: 'col',
        index: up ? 9 : 2,
        from: up ? 8.5 : 12.5,
        to: up ? 12.5 : 8.5,
        dur: 4 / 5.5,
        carCount,
      };
      visual.depart(lane, 0);
      visual.update(2 / 5.5, cam, [], 1, vp);
      const train = layer.children[0],
        parts = train.children.slice(0, -1);
      if (!up) parts.reverse();
      assert.deepEqual(
        parts.map((p) => p.texture.url),
        [
          'engine',
          ...Array(carCount - 2)
            .fill(['joint', 'middle'])
            .flat(),
          'joint',
          'tail',
        ],
      );
      const lamp = train.children.at(-1);
      const source = cam.project(lane.index, 10.5 + (up ? -0.14 : 2.42), 1.65);
      assert.ok(Math.hypot(lamp.x - source.x, lamp.y - source.y) < 0.01);
      for (let i = 1; i < carCount; i++) {
        visual.update((2 + 9.7 * i) / 5.5, cam, [], 1, vp);
        const v = parts[2 * i - 1].vertices;
        const center = cam.project(lane.index, 10.5, 1.65);
        assert.ok(v[1] < center.y && v.at(-1) > center.y);
        assert.ok(parts.every((p) => p.vertices.every(Number.isFinite)));
      }
      visual.clear();
      assert.ok(train.destroyed);
    }
});

test('pre-rendered columns use their own centred meshes, near-car order, lights and two wheel lines', () => {
  for (const dir of ['UP', 'DOWN']) {
    const layer = new Container(),
      smoke = new Container(),
      suffix = dir.toLowerCase();
    const art = { ...railArt, 'silver-rail-smoke-top': 'smoke' };
    for (const part of ['engine', 'middle', 'tail']) art[`silver-rail-${part}-${suffix}`] = part + suffix;
    const visual = createSilverRailVisual(P, layer, makeTiles(), art, smoke, () => 0.4);
    const up = dir === 'UP';
    const lane = {
      dir,
      axis: 'col',
      index: 6,
      from: up ? 8.5 : 12.5,
      to: up ? 12.5 : 8.5,
      dur: 4 / 5.5,
      carCount: 4,
      at: 25,
    };
    visual.approach(lane);
    visual.update(24.8, railCamera);
    const train = layer.children[0],
      lamp = train.children[0];
    assert.equal(lamp.x, 600);
    visual.depart(lane, 25);
    visual.update(25.3, railCamera);
    assert.equal(train.children.at(-1), lamp);
    const cars = train.children.slice(0, -1);
    if (!up) cars.reverse();
    assert.deepEqual(
      cars.map((c) => c.texture.url),
      ['engine', 'middle', 'middle', 'tail'].map((s) => s + suffix),
    );
    for (const [i, car] of cars.entries()) {
      const v = car.vertices;
      assert.ok(Math.abs((v[0] + v[2]) / 2 - 600) < 0.001);
      assert.ok(Math.abs(v.at(-1) - v[1] - 1200) < 0.001);
      assert.ok(Math.abs(v[1] - cars[0].vertices[1] - (up ? 1 : -1) * 970 * i) < 0.001);
    }
    const puffs = smoke.children[0].children;
    assert.ok(puffs.some((p) => p.x < 530) && puffs.some((p) => p.x > 670));
    visual.update(36, railCamera);
    assert.ok(train.destroyed);
  }
});

test('both vertical directions follow their own screen path at a fixed size', () => {
  const layer = new Container();
  const visual = createSilverRailVisual(P, layer, makeTiles(), {
    'silver-rail-engine': 'engine.png',
    'silver-rail-car-one': 'car1.png',
    'silver-rail-car-two': 'car2.png',
  });
  // A perspective-like projection: local tile size varies by row.
  const samples = [];
  const camera = {
    tx: 5,
    ty: 10,
    scaleAt: (x, y) => {
      samples.push([x, y]);
      return 30;
    },
    project: (x, y) => ({ x: x * (20 + y), y: -y * (20 + y) }),
  };
  visual.depart({ axis: 'col', index: 6, dir: 'UP', from: 8.5, to: 12.5, dur: 4 / 5.5 }, 0);
  visual.update(0.5, camera);
  const up = layer.children[0];
  const upY = up.y;
  const upWidth = up.children[0].width;
  visual.update(1.5, camera);
  assert.ok(up.y < upY, 'UP moves toward the screen top');
  assert.equal(up.children[0].width, upWidth, 'perspective does not resize the train along its route');
  assert.ok(up.rotation > 0, 'UP keeps the engine at the leading end');

  visual.depart({ axis: 'col', index: 9, dir: 'DOWN', from: 12.5, to: 8.5, dur: 4 / 5.5 }, 0);
  visual.update(0.5, camera);
  const down = layer.children[1];
  const downY = down.y;
  visual.update(1.5, camera);
  assert.ok(down.y > downY, 'DOWN moves toward the screen bottom');
  assert.ok(down.rotation < 0, 'DOWN keeps the engine at the leading end');
  assert.equal(down.children[0].width, upWidth, 'different lanes use the same train size');
  assert.ok(
    samples.every(([x, y]) => x === 5 && y === 10),
    'sprite size samples only the camera reference',
  );
  visual.clear();
});

test('wheel smoke has an engine-heavy entrance burst, then engine and carriage puffs drifting behind', () => {
  const layer = new Container();
  const overLayer = new Container();
  const visual = createSilverRailVisual(
    P,
    layer,
    makeTiles(),
    {
      'silver-rail-engine': 'engine.png',
      'silver-rail-car-one': 'car1.png',
      'silver-rail-car-two': 'car2.png',
      'silver-rail-smoke-top': 'smoke-top.png',
      'silver-rail-smoke-plume': 'smoke-plume.png',
      'silver-rail-smoke-blue': 'smoke-blue.png',
    },
    overLayer,
    rng(42),
  );
  const camera = { tx: 5, ty: 10, scaleAt: () => 30, project: (x, y) => ({ x: x * 10, y: -y * 10 }) };
  visual.depart({ axis: 'row', index: 10, dir: 'RIGHT', from: 1.5, to: 10.5, dur: 2 }, 0);
  visual.update(0.3, camera);
  const smokeLayer = overLayer.children[0];
  assert.equal(layer.children.length, 1, 'the smoke uses a separate layer above the train');
  assert.equal(smokeLayer.children.length, 10);
  const burst = smokeLayer.children;
  assert.deepEqual(
    new Set(burst.map((p) => p.texture.url)),
    new Set(['smoke-top.png', 'smoke-plume.png', 'smoke-blue.png']),
  );
  const plumes = burst.filter((p) => p.texture.url === 'smoke-plume.png');
  assert.ok(plumes.every((p) => p.height > p.width));
  assert.ok(new Set(plumes.map((p) => p.width)).size > 1, 'the same texture varies in scale');
  const frame = () => burst.map((p) => [p.x, p.y, p.width, p.rotation, p.alpha]);
  const paused = frame();
  visual.update(0.3, camera);
  assert.deepEqual(frame(), paused, 'a paused frame does not resample the smoke');
  const first = smokeLayer.children[0];
  const firstX = first.x;
  assert.ok(smokeLayer.children[6].x < firstX, 'both carriages emit smoke at entry');
  visual.update(0.39, camera);
  assert.equal(smokeLayer.children.length, 10);
  visual.update(0.56, camera);
  assert.equal(smokeLayer.children.length, 12, 'the engine and a carriage each emit a travel puff');
  assert.ok(first.x < firstX, 'smoke drifts opposite the rightward train');
  assert.ok(smokeLayer.children[11].alpha > 0, 'carriage travel smoke stays visible');
  visual.update(2, camera);
  assert.equal(first.destroyed, true, 'old smoke fades and is removed');
  visual.clear();
});

test('smoke tips start at the lower wheel faces or just below the rims in all four directions', () => {
  // Axle positions in the 1200 px side renders, front to back.
  const axles = [
    [240, 306, 443, 888, 955, 1090],
    [299, 881],
    [299, 881],
  ];
  for (const dir of ['LEFT', 'RIGHT', 'UP', 'DOWN']) {
    const layer = new Container();
    const over = new Container();
    const visual = createSilverRailVisual(
      P,
      layer,
      makeTiles(),
      { ...railArt, 'silver-rail-smoke-top': 'white' },
      over,
      rng(195),
    );
    const positive = dir === 'RIGHT' || dir === 'UP';
    const axis = dir === 'LEFT' || dir === 'RIGHT' ? 'row' : 'col';
    visual.depart({ axis, index: 0, dir, from: positive ? 0 : 11, to: positive ? 11 : 0, dur: 2 }, 0);
    const train = layer.children[0];
    const puffs = over.children[0].children;
    const seen = new Set();
    for (const t of [0.25, 0.56, 0.8, 2.9, 5.5]) {
      const before = puffs.length;
      visual.update(t, railCamera);
      const cos = Math.cos(train.rotation);
      const sin = Math.sin(train.rotation);
      for (const puff of puffs.slice(before)) {
        const dx = puff.x - train.x;
        const dy = puff.y - train.y;
        const x = (cos * dx + sin * dy) * train.scale.x;
        const y = cos * dy - sin * dx;
        const carIndex = train.children.findLastIndex((car) => car.texture.url && car.x <= x);
        const car = train.children[carIndex];
        const px = ((x - car.x) / car.width) * 1200;
        const py = ((y - car.y) / car.height) * 384;
        assert.ok(
          axles[carIndex].some((a) => Math.abs(a - px) <= (carIndex ? 10 : 14)),
          dir,
        );
        assert.ok(carIndex ? py >= 335 && py <= 352 : py >= 338 && py <= 357, dir);
        seen.add(carIndex);
      }
    }
    assert.deepEqual([...seen], [0, 1, 2]);
    visual.clear();
  }
});

test('long trails vary in density at equal length, keep their thickness and follow wheels to the tail', () => {
  for (const [dir, dx, dy] of [
    ['LEFT', -1, 0],
    ['RIGHT', 1, 0],
    ['UP', 0, -1],
    ['DOWN', 0, 1],
  ]) {
    const over = new Container();
    const visual = createSilverRailVisual(
      P,
      new Container(),
      makeTiles(),
      { ...railArt, 'silver-rail-smoke-plume': 'plume' },
      over,
      () => 0.45,
    );
    const positive = dx > 0 || dy < 0;
    visual.depart(
      { axis: dx ? 'row' : 'col', dir, index: 0, from: positive ? 0 : 11, to: positive ? 11 : 0, dur: 2 },
      0,
    );
    const trails = () => over.children[0].children.filter((p) => p.children.length && !p.destroyed);
    visual.update(0.3, railCamera);
    assert.equal(trails().length, 0, 'the entrance burst uses original proportions');
    const alphas = [];
    for (const at of [0.6, 1, 1.4]) {
      visual.update(at, railCamera);
      const trail = trails().at(-1);
      const start = trail.x * dx + trail.y * dy;
      assert.equal(trail.scale.x, 1);
      visual.update(at + 0.21, railCamera);
      assert.ok(Math.abs(trail.scale.x - 2.475) < 1e-6);
      assert.equal(trail.scale.y, 1);
      const plume = trail.children[0];
      assert.equal(plume.scale.y, dir === 'RIGHT' ? 1 : -1, 'the plume dips toward the wheel side of the train');
      const tip = Math.atan2(
        (plume.anchor.y - 0.5) * plume.height * Math.sign(plume.scale.y),
        (plume.anchor.x - 0.5) * plume.width,
      );
      assert.ok(Math.abs(tip + plume.rotation) < 1e-6, 'the reflected tip stays on the stretch axis');
      assert.ok(Math.cos(trail.rotation - Math.atan2(dy, dx)) > 0.99);
      assert.ok(trail.x * dx + trail.y * dy < start, 'drifts opposite travel');
      alphas.push(trail.alpha);
      visual.update(at + 0.21, railCamera);
      assert.equal(trail.alpha, alphas.at(-1), 'pause freezes opacity');
    }
    assert.ok(alphas[1] > alphas[0] + 0.2 && alphas[0] > alphas[2] + 0.2, 'medium, dense and faint trails');
    visual.update(5.4, railCamera);
    assert.equal(trails().length, 1, 'the final carriage still emits trails after the engine exits');
    visual.clear();
    assert.equal(trails().length, 0);
  }
});

test('the same roll favours a broad plume at the engine and a low white trail at the carriages', () => {
  const over = new Container();
  const visual = createSilverRailVisual(
    P,
    new Container(),
    makeTiles(),
    {
      'silver-rail-engine': 'engine',
      'silver-rail-car-one': 'one',
      'silver-rail-car-two': 'two',
      'silver-rail-smoke-top': 'white',
      'silver-rail-smoke-plume': 'plume',
      'silver-rail-smoke-blue': 'blue',
    },
    over,
    () => 0.45,
  );
  const camera = { scaleAt: () => 40, project: (x, y) => ({ x: x * 40, y: -y * 40 }) };
  visual.depart({ axis: 'row', index: 10, dir: 'LEFT', from: 10.5, to: 1.5, dur: 2 }, 0);
  visual.update(0.25, camera);
  const [plume, trail] = [over.children[0].children[0], over.children[0].children[6]];
  assert.equal(plume.texture.url, 'plume');
  assert.equal(trail.texture.url, 'white');
  visual.update(0.7, camera);
  assert.ok(plume.y < trail.y, 'the broad plume rises faster than the low trail');
  visual.clear();
});

test('all three smoke tips face forward and drift backward in all four train directions', () => {
  const camera = { tx: 5, ty: 10, scaleAt: () => 30, project: (x, y) => ({ x: x * 10 + y * 3, y: -y * 10 }) };
  const tipCorners = { 'smoke-top.png': [1, 0], 'smoke-plume.png': [0, 0], 'smoke-blue.png': [1, 1] };
  for (const [dir, axis, from, to, sign] of [
    ['RIGHT', 'row', 1.5, 10.5, -1],
    ['LEFT', 'row', 10.5, 1.5, 1],
    ['UP', 'col', 8.5, 12.5, 1],
    ['DOWN', 'col', 12.5, 8.5, -1],
  ]) {
    const layer = new Container();
    const overLayer = new Container();
    const visual = createSilverRailVisual(
      P,
      layer,
      makeTiles(),
      {
        'silver-rail-engine': 'engine.png',
        'silver-rail-car-one': 'car1.png',
        'silver-rail-car-two': 'car2.png',
        'silver-rail-smoke-top': 'smoke-top.png',
        'silver-rail-smoke-plume': 'smoke-plume.png',
        'silver-rail-smoke-blue': 'smoke-blue.png',
      },
      overLayer,
      rng(123),
    );
    visual.depart({ axis, index: axis === 'row' ? 10 : 6, dir, from, to, dur: 2 }, 0);
    visual.update(0.3, camera);
    const puffs = overLayer.children[0].children;
    const puff = puffs[0];
    const train = layer.children[0];
    const start = { x: train.x, y: train.y };
    const position = axis === 'row' ? puff.x : puff.y;
    visual.update(0.5, camera);
    assert.ok((axis === 'row' ? puff.x : puff.y) * sign > position * sign, `${dir} smoke drifts behind`);
    const heading = Math.atan2(train.y - start.y, train.x - start.x);
    for (const p of puffs) {
      const [x, y] = tipCorners[p.texture.url];
      assert.ok(Math.hypot(p.anchor.x - x, p.anchor.y - y) < 0.1, 'smoke grows from its narrow tip');
      const flipped = p.texture.url === 'smoke-plume.png' && dir !== 'RIGHT';
      assert.equal(Math.sign(p.scale.y), flipped ? -1 : 1);
      const tip =
        Math.atan2((p.anchor.y - 0.5) * p.height * Math.sign(p.scale.y), (p.anchor.x - 0.5) * p.width) + p.rotation;
      assert.ok(
        Math.cos(tip - heading) >= Math.cos((8 * Math.PI) / 180),
        `${p.texture.url} points along ${dir} travel`,
      );
    }
    visual.clear();
  }
});
