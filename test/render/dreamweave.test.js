import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SnapshotBuffer } from '../../public/js/render/interp.js';
import { drawDreamweave } from '../../public/js/render/dreamweave.js';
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
});
