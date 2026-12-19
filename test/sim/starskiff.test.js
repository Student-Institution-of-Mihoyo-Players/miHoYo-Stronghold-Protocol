import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';
import { getVersionData } from '../../server/data.js';
import { gameData, setGameData, isMember, unitBonds } from '../../server/sim/content/support/index.js';
import { FLEET } from '../../shared/starskiff.js';
function fixture(count, layers, items = [], carrier = false, morphPairing, hp = 100000) {
  const units = Array.from({ length: count }, (_, i) => ({
    chessId: 'fleet' + i,
    uid: i + 1,
    row: 9,
    col: 3 + i,
    items: carrier && i === 0 ? ['chess_item_1_02_e_a'] : [],
  }));
  const chess = Object.fromEntries(
    units.map(({ chessId: id }) => [
      id,
      chessRec({ id, bonds: [FLEET], stats: { atk: carrier ? 100 : 0 }, skill: null }),
    ]),
  );
  return makeBattle({
    defs: { chess, enemies: { dummy: enemyRec({ key: 'dummy', hp, speed: 0, res: 0 }) } },
    players: [
      {
        playerId: 'p1',
        side: 'L',
        units,
        bonds: { [FLEET]: { count, active: count >= 3, layers, tier: count >= 5 ? 2 : 1 } },
        starskiff: { items },
      },
    ],
    enemies: [
      [11, 7],
      [11, 7],
      [11, 8],
    ].map((pos) => ({ key: 'dummy', pos })),
    morphPairing,
    autoFinish: false,
    verbose: true,
  });
}
test('laser hits one locked tile after warning', () => {
  const h = fixture(3, 50);
  h.run(5.2);
  assert.equal(h.b.starskiffs[0].atk, 500);
  assert.deepEqual(
    h.b.enemies.map((u) => u.hp),
    [100000, 100000, 100000],
  );
  h.run(1.4);
  assert.equal(h.hooks.damaged.length, 2, 'one damage event per enemy for the single beam');
  assert.equal(h.hooks.attack.length, 1);
  assert.deepEqual(
    h.b.enemies.map((u) => u.hp),
    [98500, 98500, 100000],
  );
});
test('fleet tier five increases attack, inactive fleet has no ship', () => {
  assert.equal(fixture(2, 0).b.starskiffs, undefined);
  assert.equal(fixture(5, 0).b.starskiffs[0].atk, 600);
});

test('equipped hammer increases the actual laser damage', () => {
  const h = fixture(3, 0, ['chess_item_1_01_e_a']);
  h.run(5.7);
  assert.equal(h.b.starskiffs[0].atk, 575);
  assert.equal(h.b.enemies[0].hp, 98850);
});
test('a moving target leaves the locked tile behind', () => {
  const h = fixture(3, 0);
  h.run(5.2);
  h.b.enemies[0].x += 1;
  h.run(0.5);
  assert.equal(h.b.enemies[0].hp, 100000);
  assert.equal(h.b.enemies[1].hp, 99000);
});

test('five members: equipped allies and ship count both inventories, empty allies get no attack', () => {
  const h = fixture(5, 0, ['chess_item_1_02_e_a'], true);
  h.run(0.1);
  assert.equal(h.b.starskiffs[0].atk, 630);
  assert.equal(h.b.allyUnits[0].atk, 126);
  assert.equal(h.b.allyUnits[1].atk, 100);
});

test('lock chooses highest current max HP, not remaining HP, and retargets next shot', () => {
  const h = fixture(3, 0);
  h.run(0.2);
  const [first, second, tank] = h.b.enemies;
  h.b.addBuff(tank, { key: 'extraHP', duration: 7, mods: { hpPct: 1 } });
  assert.equal(tank.maxHp, 200000);
  tank.hp = 9000;
  h.run(5.6);
  assert.deepEqual([first.hp, second.hp, tank.hp], [100000, 100000, 8000]);
  h.run(5);
  assert.equal(tank.maxHp, 100000);
  assert.deepEqual([first.hp, second.hp], [99000, 99000]);
});
test('highest max HP enemy cannot draw a lock while hidden', () => {
  const h = fixture(3, 0);
  h.run(0.2);
  const tank = h.b.enemies[2];
  h.b.addBuff(tank, { key: 'extraHP', duration: 9, mods: { hpPct: 1 } });
  tank.hidden = true;
  h.run(5.6);
  assert.equal(h.b.enemies[0].hp, 99000);
  assert.equal(tank.hp, 200000);
});

test('V3 heavy blade and two solvents drain to 1 HP without stopping the Starskiff', (t) => {
  const prev = gameData();
  t.after(() => setGameData(prev));
  setGameData(getVersionData('act3autochess@V3_1'));
  const h = fixture(3, 0, ['chess_item_3_06_e_a', 'chess_item_1_05_e_a', 'chess_item_1_05_e_b']);
  const ship = h.b.starskiffs[0];
  h.run(8.5);
  assert.equal(ship.hp, 40);
  assert.equal(ship.s.aspd, 90);
  assert.equal(ship.atk, 1200);
  assert.equal(h.hooks.attack.length, 1);
  h.run(21.5);
  assert.equal(ship.hp, 1);
  assert.ok(ship.alive);
  assert.equal(h.hooks.attack.length, 5);
  assert.equal(h.b.enemies[0].hp, 88000);
  h.b.dealHPLose({ source: null, target: ship, amount: 5000 });
  assert.equal(ship.hp, 1);
  const other = h.b.allyUnits[0];
  h.b.dealHPLose({ source: null, target: other, amount: other.maxHp * 2 });
  assert.equal(other.alive, false);
});

test('the ship cannot inherit Summon through equipment or count as a deployed ally', (t) => {
  const prev = gameData();
  t.after(() => setGameData(prev));
  const summon = 'bond_x_currency_protocol_summon';
  setGameData({
    ...prev,
    bonds: { ...prev.bonds, [summon]: { isCore: false } },
    items: { ...prev.items, morph: { canGiveBond: true }, grant: { giveBondId: summon } },
  });
  const h = fixture(3, 0);
  const ship = h.b.starskiffs[0];
  ship.items = ['morph', 'grant'];
  const other = h.b.allyUnits[0];
  other.items = [...ship.items];
  assert.ok(isMember(h.b, other, summon));
  assert.ok(!isMember(h.b, ship, summon));
  assert.deepEqual(unitBonds(ship), [FLEET]);
  assert.ok(!h.b.allyUnits.includes(ship));
});

test('redeployment and SP effects do not shorten the laser cycle, but attack speed does', (t) => {
  const prev = gameData();
  t.after(() => setGameData(prev));
  setGameData(getVersionData('act3autochess@V3_1'));
  for (const id of ['2_01', '2_04', '3_04', '3_12', '4_09', '4_11', '3_01']) {
    const h = fixture(3, 0, ['chess_item_' + id + '_e_a']);
    h.run(30);
    const ship = h.b.starskiffs[0];
    assert.equal(ship.s.interval, 500 / (id === '3_01' ? 115 : 100));
    assert.equal(h.hooks.attack.length, id === '3_01' ? 6 : 5);
    if (id === '3_12') assert.equal(ship.atk, 600);
    if (id === '2_01') assert.equal(ship.maxHp, 700);
  }
});

test('ship equipment kills and damage count toward fleet statistics', (t) => {
  const prev = gameData();
  t.after(() => setGameData(prev));
  setGameData(getVersionData('act3autochess@V3_1'));
  const h = fixture(3, 0, ['chess_item_3_14_e_a'], false, undefined, 1100);
  h.run(6);
  const pp = h.b._buildResult().perPlayer.p1;
  assert.equal(pp.creditedKills, 2);
  assert.equal(pp.damageDealt, 2200);
  assert.equal(
    pp.unitStats.reduce((n, u) => n + u.dmg, 0),
    2200,
  );
  assert.ok(h.hooks.damaged.length > 2);
  assert.ok(h.hooks.damaged.every((e) => e.source === h.b.starskiffs[0]));
});

test('plus keeps the Morph and all three regular items in combat', () => {
  const items = ['chess_item_6_09_e_a', 'chess_item_1_01_e_a', 'chess_item_1_02_e_a', 'chess_item_1_03_e_a'];
  assert.deepEqual(fixture(3, 0, items, false, 'plus').b.starskiffs[0].items, items);
});
