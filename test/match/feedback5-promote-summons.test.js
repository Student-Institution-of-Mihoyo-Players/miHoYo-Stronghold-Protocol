// Promote in place (升华 / 博士投影: PlayerState.promote) of a summoner standing on the board tops its summon stacks up
// to the ELITE's deploy limit, like an elite merged onto a tile (_mergeChess → grantTokensFor). 0.2.0 review round 17:
// 麦哲伦 with SUM-Y fields 3 drones as a normal piece and 4 as an elite; the promote used to leave the hand at 3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getData } from '../../server/data.js';
import { hasGeneratedData } from '../../server/sim/simdata.js';
import { operatorFixture } from '../helpers/battleHarness.js';
import { makeMatch, legalTileFor } from './harness.js';

const REAL = { skip: !hasGeneratedData() && 'needs the generated data (npm run build-data)' };
const MGLLAN = 'char_248_mgllan';
const SUM_Y = 'uniequip_003_mgllan';

/** Summon copies of `uid` the player holds: placed on the board plus the stacks in the hand and 临时整备区. */
function summonsOf(ps, uid) {
  let n = 0;
  for (const p of [...ps.board.values(), ...ps.hand, ...ps.temp])
    if (p && p.kind === 'token' && p.ownerUid === uid) n += p.count || 1;
  return n;
}

/** A match data set with one normal/elite pair composed from the operator fixture, plus the pair's summons. */
function summonerData() {
  const data = structuredClone(getData());
  const normal = operatorFixture(MGLLAN, { tier: 6, elite: false, skillIndex: 0 });
  const elite = operatorFixture(MGLLAN, { tier: 6, elite: true, skillIndex: 0, moduleId: SUM_Y });
  const pair = { normalId: normal.chessId, goldenId: elite.chessId, charId: MGLLAN };
  const identity = (f, golden) => ({
    ...f.record,
    baseId: pair.normalId,
    goldenId: pair.goldenId,
    isGolden: golden,
    visible: true,
    isHidden: false,
    chessType: 'PRESET',
    identifier: 9900,
    shopSortId: 9900,
    price: 5,
    sellPrice: 1,
    upgradeNum: golden ? 0 : 3,
    upgradeChessId: golden ? null : pair.goldenId,
    backup: { charId: MGLLAN, tmplId: null, skillIndex: 0, uniEquipId: null, potRank: 0 },
  });
  data.chess[pair.normalId] = identity(normal, false);
  data.chess[pair.goldenId] = identity(elite, true);
  for (const tokenId of new Set([...Object.keys(normal.defs.tokens), ...Object.keys(elite.defs.tokens)])) {
    const a = normal.defs.tokens[tokenId],
      b = elite.defs.tokens[tokenId];
    data.tokens[tokenId] = {
      ...(a ?? b),
      ...(b ?? a),
      owners: [...new Set([...(a?.owners ?? []), ...(b?.owners ?? [])])],
      variants: { ...(a?.variants ?? {}), ...(b?.variants ?? {}) },
    };
  }
  return { data, ...pair };
}

test("a promoted summoner on the board gets the elite's summon count (麦哲伦 SUM-Y: 3 → 4 drones)", REAL, () => {
  const { data, normalId } = summonerData();
  const h = makeMatch({ data, mode: 'solo', seed: 21 }).start();
  try {
    h.toPrep(1);
    const ps = h.ps('p_0');
    const piece = ps.acquireChess(normalId, { source: 'buy' });
    assert.ok(piece, 'the summoner was gained');
    const tile = legalTileFor(h.m, ps, piece.id);
    assert.deepEqual(
      h.m.handle('p_0', {
        t: 'g.move',
        uid: piece.uid,
        to: { area: 'board', row: tile[0], col: tile[1] },
        dir: 'RIGHT',
      }),
      { ok: true },
    );
    const limit = (p) => ps.gd.placeableTokens(p.id, ps.loadoutFor(ps.gd.chess(p.id))).reduce((a, t) => a + t.count, 0);
    const normal = limit(piece);
    assert.equal(summonsOf(ps, piece.uid), normal, 'placing the normal piece brings its own count');
    assert.equal(ps.promote(piece), true);
    const elite = limit(piece);
    assert.ok(elite > normal, `the elite's limit (${elite}) is above the normal one (${normal})`);
    assert.equal(summonsOf(ps, piece.uid), elite, 'the promote tops the stacks up to the elite limit');
  } finally {
    h.m.dispose();
  }
});
