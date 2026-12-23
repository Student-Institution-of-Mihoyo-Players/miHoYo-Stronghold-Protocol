import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';
import { COMBO } from '../../server/sim/content/combo.js';

function setup(tier) {
  const h = makeBattle({
    defs: {
      chess: {
        a: chessRec({ id: 'a', bonds: [COMBO], stats: { atk: 100 } }),
        other: chessRec({ id: 'other', bonds: [] }),
      },
      enemies: { dummy: enemyRec({ key: 'dummy', speed: 0, hp: 99999 }) },
    },
    units: [
      { uid: 'a', chessId: 'a', row: 10, col: 5 },
      { uid: 'other', chessId: 'other', row: 11, col: 5 },
    ],
    enemies: [{ key: 'dummy', pos: [10, 10] }],
    bonds: { [COMBO]: { active: !!tier, tier, layers: 0, count: [1, 2, 3, 5][tier] } },
    kits: { a: () => ({ skill: { kind: 'instant', spType: 'none', spCost: 10, trigger: 'NEVER', endCooldown: 10 } }) },
  });
  h.step();
  return h;
}
for (const [tier, expected] of [
  [0, 1],
  [1, 2],
  [2, 2],
  [3, 3],
]) {
  test('Combo uses live bond layers and retains the correct fraction at tier ' + tier, () => {
    const h = setup(tier),
      b = h.b,
      s = h.unit('a').skill;
    const bond = b.players[0].bonds[COMBO];
    bond.layers = 80;
    b.rng = () => 0.55;
    s.sp = 7;
    assert.ok(s.activate('manual', { free: true }));
    for (let i = 0; i < 5; i++) h.step();
    assert.equal(s.activations, expected);
    assert.equal(s.sp, 7);
    assert.equal(bond.layers, 80);
  });
}
test('Non-member casts grant capped ATK only to members and decay every five seconds', () => {
  const h = setup(2),
    a = h.unit('a'),
    unit = h.unit('other'),
    other = unit.s.atk;
  for (let i = 0; i < 22; i++) h.b.emit('skillStart', { unit, skill: unit.skill });
  assert.equal(a.s.atk, 180);
  assert.equal(unit.s.atk, other);
  const until = h.b.time + 5.1;
  for (let i = 0; i < 200 && h.b.time < until; i++) h.step();
  assert.equal(a.s.atk, 176);
});
