import { flightFrame, launchSkiff } from '../../public/js/ui/starskiffFlight.js';
import { createSkiffFx } from '../../public/js/render/starskiff.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FLEET, DOCK } from '../../shared/starskiff.js';
import {
  dockRequest,
  equipDock,
  dockSlots,
  replacementValid,
  placementContext,
  boardTargets,
} from '../../public/js/ui/gameLogic/placement.js';
import { fillShowTags } from '../../public/js/ui/showTags.js';
import { richTextPlain } from '../../public/js/ui/richText.js';

test('dock glows only for usable gear with a free slot during prep', () => {
  function lit(n, cap, item, editable = true) {
    const ctx = placementContext({
      editable,
      priv: { starskiff: { items: Array(n).fill({}), cap }, hand: [{ uid: 1, kind: 'item', id: 'gear' }] },
      getItem: () => item,
    });
    return boardTargets(ctx, 1).legal.some(([r, c]) => r === DOCK.row && c === DOCK.col);
  }
  const gear = { itemType: 'EQUIP', kind: 'passive' };
  assert.ok(lit(2, 3, gear));
  assert.ok(!lit(3, 3, gear));
  assert.ok(lit(3, 4, gear));
  assert.ok(!lit(4, 4, gear));
  assert.ok(!lit(0, 3, gear, false));
  assert.ok(!lit(0, 3, { itemType: 'MAGIC' }));
  assert.ok(!lit(0, 3, { itemType: 'EQUIP', kind: 'consume_on_equip' }));
});

test('fleet thresholds survive localized popup formatting', () => {
  const read = (name) => JSON.parse(readFileSync(new URL('../../plugins/currency-protocol/' + name, import.meta.url)));
  const zh = read('modules/bonds/xianzhou-fleet/bond.json').entries.find((e) => e.id === FLEET).value;
  const en = read('i18n/en.json').files.bonds[FLEET];
  for (const [record, labels] of [
    [zh, ['<3人口>', '<每30层>', '<5人口>']],
    [en, ['<3 members>', '<Every 30 layers>', '<5 members>']],
  ]) {
    const plain = richTextPlain(fillShowTags(record.descRaw || record.desc, []));
    assert.equal(plain, record.desc);
    assert.deepEqual(
      plain.split('\n').map((line) => line.split('>')[0] + '>'),
      labels,
    );
  }
});

test('one laser stays on the tile center until the shockwave fades', () => {
  const points = [];
  class Graphics {
    clear() {
      points.length = 0;
    }
    lineStyle() {
      return this;
    }
    beginFill() {
      return this;
    }
    endFill() {
      return this;
    }
    drawPolygon() {
      return this;
    }
    drawCircle() {
      return this;
    }
    drawEllipse(x, y) {
      points.push([x, y]);
      return this;
    }
    moveTo() {
      return this;
    }
    lineTo() {
      return this;
    }
  }
  const fx = createSkiffFx({ Graphics }, { addChild() {} });
  const camera = { project: (x, y) => ({ x, y, s: 1 }) };
  fx.add(['fx', 'skiffLaser', 4, 9], 0);
  for (const t of [0, 0.12, 0.24, 0.36, 0.48, 0.62, 0.79]) {
    fx.update(t, camera);
    assert.ok(points.length > 0);
    assert.ok(points.every(([x, y]) => x === 4 && y === 9));
  }
  fx.update(0.85, camera);
  assert.equal(points.length, 0);
  fx.add(['fx', 'skiffLaser', 4, 9], 1);
  fx.update(1.25, camera, true);
  assert.equal(points.length, 0);
});

test('the exhaust tapers from the engine to an earlier point on its accelerating flight', () => {
  for (const [width, height] of [
    [820, 460],
    [1440, 900],
    [420, 780],
  ]) {
    let length = 0;
    for (const ms of [310, 420, 620, 870]) {
      const frame = flightFrame(ms, width, height, 160);
      const past = flightFrame(Math.max(220, ms - 0.31 * 880), width, height, 160);
      const { left, right, x, y } = frame;
      assert.ok(Math.abs((left[0][0] + right[0][0]) / 2 - x) < 0.001);
      assert.ok(Math.abs((left[0][1] + right[0][1]) / 2 - y) < 0.001);
      assert.ok(Math.hypot(left.at(-1)[0] - past.x, left.at(-1)[1] - past.y) < 0.001);
      assert.ok(left.at(-1).every((n, i) => n === right.at(-1)[i]));
      const distance = Math.hypot(x - past.x, y - past.y);
      assert.ok(distance > length);
      length = distance;
    }
  }
});

test('ignition dips before traveling and leaves the exhaust off until release', () => {
  const sample = (ms) => flightFrame(ms, 1280, 720, 180);
  assert.equal(sample(0).y, 0);
  const low = sample(220);
  assert.equal(low.x, 0);
  assert.equal(low.opacity, 0);
  assert.ok(low.y > sample(110).y);
  assert.ok(sample(450).y < 0);
  assert.ok(sample(450).opacity > 0);
  assert.equal(sample(1100).opacity, 0);
});

test('launch sound starts once at ignition, not on the initial dip', (t) => {
  const prior = globalThis.window;
  const oldFrame = globalThis.requestAnimationFrame;
  const oldCancel = globalThis.cancelAnimationFrame;
  t.after(() => {
    for (const [name, value] of Object.entries({
      window: prior,
      requestAnimationFrame: oldFrame,
      cancelAnimationFrame: oldCancel,
    })) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  });
  let next,
    starts = 0;
  globalThis.window = { innerWidth: 1280, innerHeight: 720, matchMedia: () => ({ matches: false }) };
  globalThis.requestAnimationFrame = (fn) => {
    next = fn;
    return 1;
  };
  globalThis.cancelAnimationFrame = () => {};
  const style = { setProperty() {}, removeProperty() {} };
  const child = { style, children: Array.from({ length: 4 }, () => ({ setAttribute() {} })) };
  const body = { style, getBoundingClientRect: () => ({ width: 160 }), querySelector: () => child };
  const cleanup = launchSkiff(body, () => starts++);
  const now = performance.now();
  assert.equal(starts, 0);
  next(now + 240);
  next(now + 500);
  next(now + 1100);
  assert.equal(starts, 1);
  cleanup();
});

test('full dock keeps the replacement prompt open and protects the free Morph', async () => {
  const item = { uid: 8, kind: 'item', id: 'gear' };
  const ship = { uid: 9, cap: 3, items: [1, 2, 3, 4].map((uid) => ({ uid, id: uid === 1 ? 'morph' : 'gear' })) };
  const ctx = placementContext({
    editable: true,
    priv: { starskiff: ship, hand: [item] },
    morphMode: 'plus',
    getItem: (id) => ({ itemType: 'EQUIP', canGiveBond: id === 'morph' }),
  });
  assert.equal(dockSlots(ctx).length, 4);
  const r = dockRequest(ctx, item, '星槎');
  assert.deepEqual(
    r.options.map((it) => it.uid),
    [2, 3, 4],
  );
  assert.ok(replacementValid(ctx, r));
  const sent = [];
  await equipDock(r, async (req) => req.options[1].uid, { equip: (...args) => sent.push(args) });
  assert.deepEqual(sent, [[8, 9, 3]]);
  ship.items.pop();
  assert.ok(!replacementValid(ctx, r));
  assert.ok(!dockRequest(ctx, { ...item, id: 'morph' }, '星槎'));
});
