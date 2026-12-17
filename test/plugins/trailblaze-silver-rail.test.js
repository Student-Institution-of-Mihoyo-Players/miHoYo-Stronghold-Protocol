import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DATA, makeMatch, give, chessOfTier } from '../match/harness.js';
import { buildBattleSpec } from '../../server/sim/spec.js';
import { validateC2S } from '../../shared/protocol.js';
import {
  SPACE_ANCHOR_DEFAULT,
  TRAILBLAZE_SILVER_RAIL_BOND,
  spaceAnchorLane,
} from '../../shared/trailblazeSilverRail.js';
import { railSeconds, spaceAnchorTileAt } from '../../public/js/ui/spaceAnchor.js';

test('departure clock follows active prep layers and only the selected player in a shared battle', () => {
  const bond = { bondId: TRAILBLAZE_SILVER_RAIL_BOND, active: true, layers: 50 };
  assert.equal(railSeconds([bond], null, 'p1'), 23);
  assert.equal(railSeconds([{ ...bond, active: false }], null, 'p1'), null);
  const clocks = [
    ['p1', 0],
    ['p2', 17],
  ];
  assert.equal(railSeconds(null, clocks, 'p1'), 0);
  assert.equal(railSeconds(null, clocks, 'p2'), 17);
  assert.equal(railSeconds(null, clocks, 'p3'), null);
  assert.equal(railSeconds(null, undefined, 'p1'), null);
});

const record = JSON.parse(
  readFileSync(
    new URL('../../plugins/currency-protocol/modules/bonds/trailblaze-silver-rail/bond.json', import.meta.url),
  ),
).entries[0].value;

test('Space Anchor activates at three members, overlaps a unit, persists and supplies a lane to battle input', () => {
  const ids = chessOfTier(1, (c) => c.position === 'MELEE' && !c.tokens?.length).slice(0, 3);
  assert.equal(ids.length, 3);
  const chess = { ...DATA.chess };
  for (const id of ids) chess[id] = { ...chess[id], bonds: [...chess[id].bonds, TRAILBLAZE_SILVER_RAIL_BOND] };
  const h = makeMatch({
    mode: 'solo',
    fake: true,
    data: { ...DATA, chess, bonds: { ...DATA.bonds, [TRAILBLAZE_SILVER_RAIL_BOND]: record } },
  });
  h.start().toPrep(1);
  const ps = h.ps('p_0');
  assert.equal(ps.spaceAnchor, null);
  const members = ids.map((id, i) => give(h.m, ps, id, 'board', [9, 3 + i]));
  assert.equal(ps.bonds[TRAILBLAZE_SILVER_RAIL_BOND].count, 3);
  assert.deepEqual(ps.spaceAnchor, SPACE_ANCHOR_DEFAULT);
  assert.equal(ps.deployCount, 3);
  assert.equal(ps.privateView().board.length, 3, 'anchor does not take a deploy tile or population');

  const move = { t: 'g.spaceAnchor', row: 9, col: 3, dir: 'LEFT' };
  assert.equal(validateC2S(move), null);
  assert.deepEqual(h.m.handle('p_0', move), { ok: true }, 'anchor may overlap a member');
  assert.deepEqual(ps.privateView().spaceAnchor, { row: 9, col: 3, dir: 'LEFT' });
  assert.deepEqual(spaceAnchorLane(ps.spaceAnchor), { axis: 'row', index: 9, dir: 'LEFT' });
  assert.deepEqual(ps.battleInput().spaceAnchors, [ps.spaceAnchor]);
  const spec = buildBattleSpec({ kind: 'normal', seed: 3, players: [ps.battleInput()], routes: [], spawns: [] });
  assert.deepEqual(spec.players[0].spaceAnchors, [ps.spaceAnchor]);

  assert.deepEqual(h.m.handle('p_0', { t: 'g.spaceAnchor', row: 12, col: 10, dir: 'UP' }), { ok: true });
  assert.deepEqual(spaceAnchorLane(ps.spaceAnchor), { axis: 'col', index: 10, dir: 'UP' });
  assert.equal(ps.deployCount, 3);
  assert.notEqual(validateC2S({ t: 'g.spaceAnchor', row: 8, col: 10, dir: 'UP' }), null);
  assert.notEqual(validateC2S({ t: 'g.spaceAnchor', row: 12, col: 10, dir: 'NORTH' }), null);

  assert.deepEqual(h.m.handle('p_0', { t: 'g.ready', ready: true }), { ok: true });
  h.toPrep(2);
  assert.deepEqual(ps.spaceAnchor, { row: 12, col: 10, dir: 'UP' }, 'position survives the round');
  ps.board.delete('9,5');
  ps.recompute();
  assert.equal(ps.spaceAnchor, null, 'dropping below three removes the anchor immediately');
  assert.equal(ps.privateView().spaceAnchor, undefined);
  assert.equal(ps.battleInput().spaceAnchors, undefined);
  assert.equal(h.m.handle('p_0', move).error, 'BAD_TARGET');
  ps.bondCountBonus[TRAILBLAZE_SILVER_RAIL_BOND] = 1;
  ps.recompute();
  assert.equal(ps.spaceAnchor, null, 'a count bonus cannot replace a third deployed character');
  delete ps.bondCountBonus[TRAILBLAZE_SILVER_RAIL_BOND];
  ps.board.set('9,5', members[2]);
  ps.recompute();
  assert.deepEqual(ps.spaceAnchor, SPACE_ANCHOR_DEFAULT, 'reactivation gives one free anchor');
  h.m.dispose();
});

test('anchor picking covers occupied tile centres without depending on the renderer', () => {
  const view = { tileScreen: (row, col) => ({ x: col * 40, y: row * 40, s: 40 }) };
  assert.deepEqual(spaceAnchorTileAt(view, 160, 400), { row: 10, col: 4 });
  assert.equal(spaceAnchorTileAt(view, 0, 0), null);
});
