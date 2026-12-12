import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle, operatorFixture } from '../helpers/battleHarness.js';

test('operator fixtures keep tier and potential configurations and summon owners distinct', () => {
  const low = operatorFixture('char_2023_ling', { tier: 5, potential: 1 });
  const full = operatorFixture('char_2023_ling', { tier: 5, potential: 6 });
  const higher = operatorFixture('char_2023_ling', { tier: 6, potential: 6 });
  assert.equal(new Set([low.chessId, full.chessId, higher.chessId]).size, 3);
  assert.equal(operatorFixture('char_2023_ling', { tier: 5 }).chessId, full.chessId);
  for (const fixtures of [
    [low, full, higher],
    [higher, full, low],
  ]) {
    const h = makeBattle({ units: fixtures.map((operator, i) => ({ operator, row: 10, col: 3 + i })) });
    for (const fixture of fixtures) {
      assert.ok(h.unit(fixture.chessId));
      for (const [tokenId, token] of Object.entries(fixture.defs.tokens)) {
        if (token.variants?.[fixture.chessId]) assert.ok(h.b.data.raw.tokens[tokenId].variants[fixture.chessId]);
      }
    }
  }
});

test('conflicting operator fixture records are rejected', () => {
  const fixture = operatorFixture('char_2023_ling');
  const conflicting = {
    ...fixture,
    defs: { ...fixture.defs, chess: { [fixture.chessId]: { ...fixture.record, tier: 6 } } },
  };
  assert.throws(
    () =>
      makeBattle({
        units: [
          { operator: fixture, row: 10, col: 3 },
          { operator: conflicting, row: 10, col: 4 },
        ],
      }),
    /conflicting chess record/,
  );
});
