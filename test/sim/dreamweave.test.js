import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DataSource } from '../../server/sim/simdata.js';
import { bodyTouchesSegment } from '../../server/sim/body.js';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';

const file = new URL('../../plugins/currency-protocol/modules/bonds/dreamweave/bond.json', import.meta.url);
const [{ id, value }] = JSON.parse(readFileSync(file, 'utf8')).entries;
const points = [
  [10, 3],
  [10, 7],
  [9, 5],
  [12, 5],
  [12, 7],
];

function fixture(count = 2, layers = 0, partner = false) {
  const chess = {},
    hits = [];
  function squad(playerId, n, offset, rowOffset) {
    const units = points.slice(0, n).map(([row, col], i) => {
      const uid = offset + i + 1,
        chessId = 'member' + uid;
      chess[chessId] = chessRec({
        id: chessId,
        bonds: [id],
        stats: { atk: uid * 100, aspd: 100 + i * 10, blockCnt: 0 },
        attackKind: 'none',
        skill: null,
      });
      return { uid, chessId, row: row + rowOffset, col };
    });
    return {
      playerId,
      side: 'L',
      units,
      bonds: { [id]: { count: n, tier: n >= 5 ? 2 : n >= 2 ? 1 : 0, active: n >= 2, layers } },
    };
  }
  const players = [squad('p1', count, 0, 0)];
  if (partner) players.push(squad('p2', 2, 5, 2));
  const dummy = enemyRec({ key: 'dummy', hp: 50000, speed: 1 });
  const h = makeBattle({
    data: new DataSource({ chess, enemies: { dummy }, bonds: { [id]: value } }),
    players,
    kind: partner ? 'unite' : 'normal',
    autoFinish: false,
  });
  h.b.on('damageApplied', ({ source, dmg, hpRemoved }) => {
    if (dmg.tags?.includes('bond:dreamweave')) hits.push([source.uid, dmg.type, hpRemoved]);
  });
  h.b.start();
  function target(row = 10, col = 5) {
    const enemy = h.spawn('dummy', { pos: [row, col], ownerPlayerId: 'p1' });
    h.b.addBuff(enemy, { key: 'test:stationary', flags: { noMove: true } });
    return enemy;
  }
  return { ...h, hits, target };
}

test('Dreamweave shares live stats without self-amplification, reconnecting after a KO', () => {
  const h = fixture(5);
  const a = h.unit(1),
    b = h.unit(2);
  assert.equal(h.snapshot().dreamweave.length, 10);
  assert.deepEqual([a.s.atk, a.s.aspd, b.s.atk, b.s.aspd], [380, 150, 460, 159]);
  h.run(2);
  assert.deepEqual([a.s.atk, a.s.aspd], [380, 150]);
  h.b.getPlayer('p1').bonds[id].layers = 50;
  h.b.addBuff(b, { key: 'external', mods: { atkPct: 0.5, aspd: 20 } });
  h.step();
  assert.deepEqual([a.s.atk, a.s.aspd, b.s.atk, b.s.aspd], [475, 152, 625, 179]);
  h.b.kill(b);
  assert.equal(h.snapshot().dreamweave.length, 6);
  assert.deepEqual([a.s.atk, a.s.aspd], [400, 139]);
  assert.ok(h.b.redeploy(b, { free: true }));
  assert.equal(h.snapshot().dreamweave.length, 10);
  assert.deepEqual([a.s.atk, a.s.aspd], [450, 150]);
  assert.deepEqual(h.b.errors, []);
});

test('Dreamweave adds shared ATK after recipient percentages and before recipient multipliers', () => {
  const h = fixture(2);
  const recipient = h.unit(1);
  h.b.addBuff(recipient, { key: 'external', mods: { atkPct: 0.5, atkMul: 2 } });
  h.step(2);
  assert.equal(recipient.s.atk, (100 * 1.5 + 200 * 0.2) * 2);
  assert.equal(h.unit(2).s.atk, 200 + 300 * 0.2);
  assert.deepEqual(h.b.errors, []);
});

test('Dreamweave deals two attributed hits on contact, rate limits re-entry and removes slow immediately', () => {
  const h = fixture(2);
  const enemy = h.target();
  h.step();
  const pair = [
    [1, 'arts', 140],
    [2, 'arts', 220],
  ];
  assert.deepEqual(h.hits, pair);
  assert.equal(enemy.s.moveSpeed, 0.8);
  h.step(10);
  enemy.y += 1;
  h.step();
  assert.equal(enemy.s.moveSpeed, 1);
  enemy.y -= 1;
  h.step(18);
  assert.deepEqual(h.hits, pair);
  h.step();
  assert.deepEqual(h.hits, [...pair, ...pair]);
  h.b.retreat(h.unit(1));
  assert.equal(enemy.s.moveSpeed, 1);
  assert.equal(h.unit(2).s.atk, 200);
  assert.equal(h.snapshot().dreamweave, undefined);
  h.run(1.5);
  assert.equal(h.hits.length, 4);
  assert.deepEqual(h.b.errors, []);
});

test('Redeployment resets only rebuilt Threads, allowing a second hit within one second', () => {
  const h = fixture(4);
  h.target(); // Threads 1–2 and 3–4 cross here.
  h.step();
  assert.deepEqual(h.hits.map(([uid]) => uid).sort(), [1, 2, 3, 4]);
  const a = h.unit(1);
  h.b.retreat(a);
  assert.ok(h.b.redeploy(a, { free: true }));
  assert.equal(h.hits.length, 4);
  h.step();
  assert.ok(h.b.time < 1);
  assert.deepEqual(
    h.hits.slice(4).map(([uid]) => uid),
    [1, 2],
  );
  assert.deepEqual(h.b.errors, []);
});

test('Crossing threads hit separately, with one slow and a single hit pair per huge body per thread', () => {
  const h = fixture(4);
  const enemy = h.target();
  enemy.hitArea = { w: 1.1, h: 1.1, dx: 0, dy: 0 };
  h.step();
  assert.equal(enemy.s.moveSpeed, 0.8);
  assert.deepEqual(h.hits.map(([uid]) => uid).sort(), [1, 2, 3, 4]);
  h.b.kill(h.unit(1));
  assert.equal(enemy.s.moveSpeed, 0.8);
  h.run(1);
  assert.deepEqual(
    h.hits.slice(4).map(([uid]) => uid),
    [3, 4],
  );
  assert.deepEqual(h.b.errors, []);
});

test('Joint defense isolates squads and credits only actual HP removed to the striking endpoints', () => {
  const h = fixture(2, 0, true);
  assert.equal(h.snapshot().dreamweave.length, 2);
  assert.equal(h.unit(1).s.atk, 140);
  const enemy = h.target(12);
  enemy.hp = 800;
  h.step();
  assert.deepEqual(h.hits, [
    [6, 'arts', 740],
    [7, 'arts', 60],
  ]);
  const { p1, p2 } = h.result().perPlayer;
  assert.deepEqual([p1.damageDealt, p1.creditedKills, p2.damageDealt, p2.creditedKills], [0, 0, 800, 1]);
  assert.deepEqual(h.b.errors, []);
});

test('Inactive Dreamweave has no links, damage or stat sharing', () => {
  const h = fixture(2);
  const target = h.target();
  h.b.getPlayer('p1').bonds[id].active = false;
  h.step();
  assert.equal(h.snapshot().dreamweave, undefined);
  assert.deepEqual([target.s.moveSpeed, h.unit(1).s.atk, h.unit(2).s.atk], [1, 100, 200]);
  assert.deepEqual(h.hits, []);
});

test('Thread contact uses a finite diagonal, circular colliders and offset rectangles', () => {
  const touches = (x, y, hitArea) => bodyTouchesSegment({ x, y, hitArea }, { x: 3, y: 8 }, { x: 7, y: 12 });
  assert.ok(touches(5, 10.14));
  assert.ok(!touches(5, 10.15));
  assert.ok(touches(7.1, 12));
  assert.ok(!touches(8, 13));
  const rect = { w: 2, h: 1, dx: -1, dy: 1 };
  assert.ok(touches(6, 10.49, rect));
  assert.ok(!touches(6, 10.51, rect));
  assert.ok(!touches(10, 13, rect));
});

test('A walker crossing a Thread for less than one second takes one pair of hits at 50 layers', () => {
  function run() {
    const h = fixture(2, 50);
    const enemy = h.spawn('dummy', { route: { motion: 'WALK', start: [9, 5], end: [12, 5], checkpoints: [] } });
    assert.ok(h.runUntil(() => enemy.s.moveSpeed === 0.8, 3));
    const entered = h.b.time;
    assert.ok(h.runUntil(() => enemy.y > 10.1 + 1e-9, 1));
    assert.equal(enemy.s.moveSpeed, 1);
    assert.ok(h.b.time - entered < 1);
    assert.deepEqual(h.hits, [
      [1, 'arts', 150],
      [2, 'arts', 225],
    ]);
    assert.deepEqual(h.b.errors, []);
    return [entered, h.b.time, enemy.hp, h.hits];
  }
  assert.deepEqual(run(), run());
});
