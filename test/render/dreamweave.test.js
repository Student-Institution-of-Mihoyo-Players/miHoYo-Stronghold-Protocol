import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SnapshotBuffer } from '../../public/js/render/interp.js';
import { drawDreamweave } from '../../public/js/render/dreamweave.js';
import { createQuintetVisual } from '../../public/js/render/quintet.js';
import { presetCamera } from '../../public/js/render/projection.js';

test('Dreamweave follows the sampled thread endpoints on late join, pause, reduced motion and disappearance', () => {
  const buffer = new SnapshotBuffer();
  const units = [
    [1, 3, 10, 100, 100, 0, 0, 0, 0],
    [2, 7, 10, 100, 100, 0, 0, 0, 0],
  ];
  buffer.push(
    {
      t: 9,
      units,
      dreamweave: [
        [1, 2],
        [2, 3],
      ],
    },
    0,
  );
  buffer.push({ t: 9.2, units }, 0.1);
  const cam = presetCamera('normal', { width: 1280, height: 720 });
  const lines = [],
    glints = [];
  const g = {
    clear() {
      lines.length = glints.length = 0;
    },
    moveTo(x, y) {
      lines.push([x, y]);
      return this;
    },
    lineTo(x, y) {
      lines.at(-1).push(x, y);
      return this;
    },
    lineStyle() {
      return this;
    },
    beginFill() {
      return this;
    },
    drawPolygon(v) {
      glints.push(v);
      return this;
    },
    endFill() {
      return this;
    },
  };
  function frame(t, reduced = false) {
    drawDreamweave(g, buffer.dreamweaveAt(t), buffer.sample(t), cam, t, reduced);
    return [...glints];
  }
  const initial = frame(9);
  const a = cam.project(3, 10, 0.08),
    b = cam.project(7, 10, 0.08);
  assert.deepEqual(lines[0], [a.x, a.y, b.x, b.y]);
  assert.deepEqual(frame(9), initial);
  assert.notDeepEqual(frame(9.1), initial);
  assert.deepEqual(frame(9, true), frame(9.1, true));
  assert.deepEqual(frame(9.2), []);
  assert.deepEqual(lines, []);
  // The dead summon is absent from the sample. Use the fixed tile carried by the link.
  drawDreamweave(g, [[1, 2, 7, 10]], new Map([[1, { x: 3, y: 10 }]]), cam, 10, true);
  assert.deepEqual(lines[0], [a.x, a.y, b.x, b.y]);
});

test('Quintet restores a banked sword from the sampled snapshot without replaying the sweep', () => {
  class Container {
    children = [];
    position = { set() {} };
    addChild(c) {
      this.children.push(c);
    }
    destroy() {
      this.destroyed = true;
    }
  }
  class Graphics {
    clear() {
      return this;
    }
    lineStyle() {
      return this;
    }
    beginFill() {
      return this;
    }
    drawCircle() {
      return this;
    }
    endFill() {
      return this;
    }
    moveTo() {
      return this;
    }
    lineTo() {
      return this;
    }
  }
  const layer = new Container();
  const unitId = 7;
  const hud = new Container();
  const views = new Map([[unitId, { hud, hpBg: { x: 0, y: 0, visible: true } }]]);
  const quintet = createQuintetVisual({ Container, Graphics }, layer, views);
  const buffer = new SnapshotBuffer();
  const units = [[unitId, 3, 10, 100, 100, 0, 0, 0, 0]];
  const vp = { width: 1280, height: 720 };
  const draw = (time, reduced = false) => {
    quintet.sync(buffer.quintetPendingAt(time));
    quintet.update(time, vp, reduced);
  };
  buffer.push({ t: 12, units, quintetPending: [unitId] }, 0);
  draw(12);
  const first = hud.children.at(-1);
  assert.equal(first.alpha, 1);
  assert.equal(layer.children.length, 0, 'no cinematic/canvas generated for a restored mark');
  quintet.clear();
  buffer.reset();
  assert.ok(first.destroyed);
  buffer.push({ t: 14, units, quintetPending: [unitId] }, 0);
  draw(14);
  const restored = hud.children.at(-1);
  assert.notEqual(restored, first);
  assert.equal(restored.alpha, 1);
  assert.equal(layer.children.length, 0);
  const spent = 14 + 2 / 30;
  quintet.event('quintetSpent', { id: unitId, count: 0, at: spent }, spent);
  buffer.push({ t: 14.067, units, quintetPending: [] }, 0.1);
  draw(14.0668);
  draw(14.1);
  assert.equal(restored.destroyed, undefined, 'live spend survives the older pending snapshot');
  assert.ok(restored.alpha < 1 && restored.alpha > 0, 'the pulse animates after the clearing snapshot');
  draw(15);
  assert.ok(restored.destroyed);
  // Dropped clearing snapshots must not resurrect the sword even after the pulse expires.
  quintet.clear();
  buffer.reset();
  buffer.push({ t: 16, units, quintetPending: [unitId] }, 0);
  draw(16);
  const dropped = hud.children.at(-1);
  quintet.event('quintetSpent', { id: unitId, count: 0, at: 16.2 }, 16.2);
  draw(16.3);
  assert.ok(dropped.alpha < 1);
  draw(17);
  assert.ok(dropped.destroyed);
  const childCount = hud.children.length;
  draw(17.1);
  assert.equal(hud.children.length, childCount, 'an expired pulse is not resurrected from stale data');
  buffer.push({ t: 17.2, units, quintetPending: [] }, 1);
  draw(17.2);
  // Conversely a grant should not vanish while the sampled snapshot still has no pending ID.
  const granted = 18 + 2 / 30;
  quintet.event('quintetSynergy', { members: [{ id: unitId, count: 1 }], at: granted }, granted);
  draw(18.0668, true);
  const fresh = hud.children.at(-1);
  assert.notEqual(fresh, dropped);
  assert.equal(fresh.alpha, 1);
  buffer.push({ t: 18.067, units, quintetPending: [unitId] }, 1.1);
  draw(18.1, true);
  assert.equal(fresh.destroyed, undefined);
  assert.equal(layer.children.length, 0);
});
