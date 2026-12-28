import { test } from 'node:test';
import assert from 'node:assert/strict';
import { voyagerActorScreen } from '../../public/js/ui/voyagerStage.js';
import { bossPrepField } from '../../public/js/render/prepfield.js';

for (const side of ['L', 'R']) {
  test(`Galactic Voyager stays on its ${side} boss-half character through prep-to-battle`, () => {
    let mode = 'prep';
    const seen = [];
    const view = {
      tileScreen(row, col) {
        seen.push([row, col]);
        const tile = mode === 'prep' ? bossPrepField(side).toDisp(row, col) : { row, col };
        return { x: tile.col * 64, y: tile.row * 64, s: 64 };
      },
    };
    const board = { area: 'board', row: 10, col: 3 };
    const before = voyagerActorScreen(view, board, 'boss' + side, mode);
    mode = 'battle';
    const after = voyagerActorScreen(view, board, 'boss' + side, mode);
    const col = side === 'L' ? 3 : 17;
    assert.deepEqual(seen, [
      [10, 3],
      [3, col],
    ]);
    assert.deepEqual(before, after);
    assert.equal(after.x, col * 64);
    assert.equal(after.y, 3 * 64 - 64 * 1.05);
    assert.equal(voyagerActorScreen(view, { area: 'hand', idx: 0 }, 'boss' + side, mode), null);
  });
}

test('Galactic Voyager normal combat retains the board coordinates and waits for a mounted view', () => {
  const seen = [];
  const view = { tileScreen: (row, col) => (seen.push([row, col]), { x: col, y: row, s: 1 }) };
  const piece = { area: 'board', row: 10, col: 3 };
  assert.equal(voyagerActorScreen(view, piece, 'normal', null), null);
  voyagerActorScreen(view, piece, 'normal', 'prep');
  voyagerActorScreen(view, piece, 'normal', 'battle');
  assert.deepEqual(seen, [
    [10, 3],
    [10, 3],
  ]);
});
