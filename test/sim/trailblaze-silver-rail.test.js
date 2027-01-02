import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';
import { TRAILBLAZE_SILVER_RAIL_BOND as BOND, trainLength } from '../../shared/trailblazeSilverRail.js';
import {
  install,
  trainAttack,
  trainDamage,
  trainInterval,
  silverRailSlow,
  silverRailTaken,
} from '../../server/sim/content/trailblazeSilverRail.js';

function fixture(
  count = 3,
  layers = 50,
  anchors = [{ row: 10, col: 6, dir: 'RIGHT' }],
  enemyPos = [10, 5],
  full = false,
  distinct = count,
  extraEnemies = [],
) {
  const defs = {
    chess: Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        `rail_${i}`,
        chessRec({ id: `rail_${i}`, baseId: `rail_${i % distinct}`, bonds: [BOND], stats: { atk: 0 }, skill: null }),
      ]),
    ),
    enemies: {
      dummy: enemyRec({ key: 'dummy', hp: 100000, speed: 0, def: 0 }),
      walker: enemyRec({ key: 'walker', hp: 100000, speed: 1, def: 0 }),
    },
  };
  const units = Array.from({ length: count }, (_, i) => ({
    chessId: `rail_${i}`,
    row: 9 + (i % 4),
    col: 3 + Math.floor(i / 4),
  }));
  return makeBattle({
    defs,
    units,
    players: [
      {
        playerId: 'p1',
        side: 'L',
        units: units.map((u, i) => ({ ...u, uid: i + 1 })),
        bonds: { [BOND]: { count, active: true, tier: count >= 5 ? 2 : 1, layers } },
        spaceAnchors: anchors,
      },
    ],
    enemies: [enemyPos, ...extraEnemies].map((pos) => ({ key: 'dummy', pos })),
    autoFinish: false,
    timeLimit: 120, // Allow a second departure even with a long train and a full cooldown.
    content: full ? 'full' : 'none',
    extraContent: full ? null : [install],
  });
}

test('Silver Rail numbers use percentage points per layer', () => {
  assert.equal(trainDamage(50), 4500);
  assert.equal(trainInterval(50), 25 / 1.1);
  assert.ok(Math.abs(trainAttack(50) - 0.15) < 1e-10);
  assert.ok(Math.abs(silverRailTaken(50) - 0.35) < 1e-10);
  assert.ok(Math.abs(silverRailSlow(50) - 0.15) < 1e-10);
});

test('only distinct deployed members supply vehicles, with a minimum of three', () => {
  for (const [count, distinct] of [
    [2, 2],
    [3, 2],
    [4, 3],
    [4, 4],
    [5, 5],
    [7, 7],
  ]) {
    const h = fixture(count, 0, undefined, undefined, false, distinct);
    assert.deepEqual(h.snapshot().silverRailClocks, distinct < 3 ? undefined : [['p1', 25]]);
    h.run(26);
    const trains = h.events.filter((e) => e[1] === 'silverRailTrain');
    assert.deepEqual(
      trains.map((e) => e[4].carCount),
      distinct < 3 ? [] : [distinct],
    );
  }
});

test('unite credits engine and carriage kills to the train owner without giving the hits a source', () => {
  const ids = ['rail_a', 'rail_b', 'rail_c'];
  const h = makeBattle({
    kind: 'unite',
    defs: {
      chess: Object.fromEntries(ids.map((id) => [id, chessRec({ id, bonds: [BOND], stats: { atk: 0 }, skill: null })])),
      enemies: {
        small: enemyRec({ key: 'small', hp: 1000, speed: 0, def: 0 }),
        large: enemyRec({ key: 'large', hp: 6000, speed: 0, def: 0 }),
      },
    },
    players: [
      { playerId: 'p1', side: 'L', units: [{ uid: 1, chessId: ids[0], row: 12, col: 3 }] },
      {
        playerId: 'p2',
        side: 'L',
        colOffset: 8,
        units: ids.map((chessId, i) => ({ uid: i + 2, chessId, row: 12, col: 3 + i })),
        bonds: { [BOND]: { count: 3, active: true, tier: 1, layers: 50 } },
        spaceAnchors: [{ row: 10, col: 6, dir: 'RIGHT' }],
      },
    ],
    enemies: ['small', 'large'].map((key) => ({ key, pos: [10, 5], ownerId: 'p1' })),
    autoFinish: false,
    content: 'none',
    extraContent: [install],
  });
  const hits = [];
  h.battle.on('damageApplied', ({ dmg, source, credit, hpRemoved }) => {
    if (dmg.tags?.includes('bond:trailblazeSilverRail')) hits.push([source?.id ?? null, credit?.ownerId, hpRemoved]);
  });
  h.run(32);
  assert.deepEqual(
    hits,
    [1000, 4500, 900, 600].map((amount) => [null, 'p2', amount]),
  );
  const { p1, p2 } = h.result().perPlayer;
  assert.deepEqual([p1.damageDealt, p1.creditedKills], [0, 0]);
  assert.deepEqual([p2.damageDealt, p2.creditedKills], [7000, 2]);
});

test('the engine controls once and each carriage deals its own damage without further control', () => {
  const h = fixture();
  h.step();
  const enemy = h.battle.enemies[0];
  const hp = enemy.hp;
  h.run(23);
  assert.equal(enemy.hp, hp);
  assert.ok(h.runUntil(() => enemy.hp < hp, 3));
  assert.equal(enemy.hp, hp - 4500);
  assert.ok(enemy.x > 5);
  assert.ok(enemy.findBuff('stun'));
  const pushed = enemy.x;
  const engineHit = h.battle.time;
  for (const [index, damage] of [5400, 6300].entries()) {
    const before = enemy.hp;
    // The engine displaced the enemy two tiles farther down this eleven-tile row.
    const arrival = engineHit + (9.7 * (index + 1) + 2) / 5.5;
    h.run(arrival - h.battle.time - 0.1);
    assert.equal(enemy.hp, before, 'no damage before the carriage arrives');
    assert.ok(h.runUntil(() => enemy.hp < before, 0.15));
    assert.ok(Math.abs(h.battle.time - arrival) <= 1 / 30);
    assert.equal(enemy.hp, hp - damage);
    assert.equal(enemy.x, pushed);
    assert.equal(enemy.findBuff('stun'), null);
  }
  h.run(2);
  assert.equal(enemy.hp, hp - 6300);
  assert.ok(Math.abs(h.battle.allyUnits[0].findBuff('bond:trailblazeSilverRail:attack')?.mods.atkPct - 0.15) < 1e-10);
  assert.equal(h.battle.silverRailTracks.size, 0);
  assert.equal(h.events.filter((e) => e[1] === 'silverRailImpact').length, 1);
  assert.equal(h.events.filter((e) => e[0] === 'fx' && e[1] === 'silverRailTrain').length, 1);
});

test('cooldown begins when the last car clears, even when travel takes longer than cooldown', () => {
  for (const dir of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
    for (const [count, layers] of [
      [5, 12],
      [5, 100],
      [7, 999],
    ]) {
      const h = fixture(count, layers, [{ row: 10, col: 6, dir }], [11, 8]);
      const interval = trainInterval(layers);
      h.run(interval + 0.2);
      const first = h.events.find((e) => e[1] === 'silverRailTrain')[4];
      assert.ok(Math.abs(first.at - interval) <= 1 / 30);
      const span = Math.abs(first.to - first.from);
      assert.equal(first.dur, span / 5.5);
      const exit = first.at + (span + trainLength(count)) / 5.5;
      h.run(exit - h.battle.time - 0.1);
      assert.deepEqual(h.battle.snapshot().silverRailDepartures, []);
      assert.equal(h.events.filter((e) => e[1] === 'silverRailApproach').length, 1);
      assert.equal(h.events.filter((e) => e[1] === 'silverRailTrain').length, 1);
      h.run(0.2);
      const [next] = h.battle.snapshot().silverRailDepartures;
      assert.ok(next >= exit + interval - 1e-8 && next <= exit + interval + 1 / 30);
      h.run(next + 0.1 - h.battle.time);
      const departures = h.events.filter((e) => e[1] === 'silverRailTrain').map((e) => e[4]);
      assert.equal(departures.length, 2);
      assert.ok(Math.abs(departures[1].at - next) <= 1 / 30);
    }
  }
});

test('Attack and ground start as the engine front clears the marked lane at 5.5 tiles per second', () => {
  for (const dir of ['UP', 'DOWN', 'LEFT', 'RIGHT']) {
    const h = fixture(5, 0, [{ row: 10, col: 6, dir }], [11, 8]);
    const span = dir === 'UP' || dir === 'DOWN' ? 4 : 11;
    const exit = 25 + span / 5.5;
    h.run(exit - 0.1);
    const member = h.battle.allyUnits[0];
    assert.equal(h.battle.silverRailTracks.size, 0);
    assert.equal(member.findBuff('bond:trailblazeSilverRail:attack'), null);
    assert.ok(h.runUntil(() => h.battle.silverRailTracks.size === span, 0.2));
    for (const track of h.battle.snapshot().silverRailTracks) assert.deepEqual(track[2], [dir]);
    assert.ok(Math.abs(h.battle.time - exit) <= 1 / 30);
    assert.ok(member.findBuff('bond:trailblazeSilverRail:attack'));
    assert.deepEqual(h.battle.snapshot().silverRailDepartures, []);
  }
});

test('a walking enemy is hit on entering an engine from the side after its nose has exited', () => {
  const h = fixture(3, 0, [{ row: 10, col: 6, dir: 'UP' }], [11, 8]);
  h.run(25.8);
  const enemy = h.spawn('walker', { pos: [9, 7], routeIndex: 0 });
  const hp = enemy.hp;
  assert.ok(h.runUntil(() => enemy.x <= 6.5, 1.2));
  assert.equal(enemy.hp, hp - 4000);
  assert.ok(enemy.findBuff('stun'));
  assert.ok(enemy.y > 9);
  h.run(0.3);
  assert.equal(enemy.hp, hp - 4000);
  assert.equal(h.events.filter((e) => e[1] === 'silverRailImpact').length, 1);
});

test('the current car hits a late entrant once, including the last car after its front leaves the field', () => {
  for (const dir of ['RIGHT', 'LEFT', 'UP', 'DOWN']) {
    const h = fixture(3, 0, [{ row: 10, col: 6, dir }], [11, 5]);
    h.run(25);
    const enemy = h.battle.enemies[0];
    const lane = h.events.find((e) => e[1] === 'silverRailTrain')[4];
    const step = 9.7 / 5.5;
    const across = lane.axis === 'row' ? 'y' : 'x';
    const outside = enemy[across];
    for (const car of [1, 2]) {
      h.run(lane.at + car * step + lane.dur + 0.1 - h.battle.time);
      const hp = enemy.hp;
      assert.equal(hp, enemy.s.maxHp - (car - 1) * 800);
      enemy[across] = lane.index;
      h.step();
      assert.equal(enemy.hp, hp - 800, dir);
      assert.equal(enemy.findBuff('stun'), null);
      enemy[across] = outside;
      h.step();
      enemy[across] = lane.index;
      h.step();
      assert.equal(enemy.hp, hp - 800, 're-entering the same car does not repeat damage');
      enemy[across] = outside;
    }
    assert.equal(h.events.filter((e) => e[1] === 'silverRailImpact').length, 1);
  }
});

test('a coupler belongs to the arriving carriage and cleared tiles no longer deal damage', () => {
  const h = fixture(3, 0, undefined, [11, 5], false, 3, [[11, 5]]);
  h.step(832); // The next tick reaches the coupler at column 5, 25 + (5.5 + 9.7) / 5.5 seconds.
  const [atJoin, afterTail] = h.battle.enemies;
  atJoin.y = 10;
  h.step();
  assert.equal(atJoin.hp, atJoin.s.maxHp - 800);
  assert.equal(atJoin.findBuff('stun'), null);
  h.run(3.7); // The tail still covers the far end of the row, but has cleared column 5.
  afterTail.y = 10;
  h.run(1);
  assert.equal(afterTail.hp, afterTail.s.maxHp);
});

test('a four-member train checks the lane anew for each carriage, including the final car', () => {
  const h = fixture(4, 0, [{ row: 10, col: 6, dir: 'LEFT' }], [11, 5]);
  h.run(28.2); // The first carriage now covers column 5.
  assert.equal(h.events.filter((e) => e[1] === 'silverRailImpact').length, 0);
  const enemy = h.battle.enemies[0];
  assert.equal(enemy.hp, enemy.s.maxHp);
  enemy.y = 10;
  h.step();
  assert.equal(enemy.hp, enemy.s.maxHp - 800);
  assert.deepEqual(
    h.events.filter((e) => e[1] === 'silverRailImpact'),
    [['fx', 'silverRailImpact', 5, 10, {}]],
  );
  assert.equal(enemy.findBuff('stun'), null);
  assert.equal(enemy.x, 5);
  enemy.y = 11;
  h.run(3.5); // Skip the second carriage, then enter the final one.
  assert.equal(enemy.hp, enemy.s.maxHp - 800);
  enemy.y = 10;
  h.run(2);
  assert.equal(enemy.hp, enemy.s.maxHp - 1600);
  assert.equal(h.events.filter((e) => e[1] === 'silverRailImpact').length, 1);
});

test('each anchor previews its own route before the first and subsequent departures without early hits', () => {
  const h = fixture(3, 0, [
    { row: 10, col: 6, dir: 'RIGHT' },
    { row: 10, col: 6, dir: 'UP' },
  ]);
  // The eleven-tile row takes longer to clear. Both anchors wait for its tail.
  for (const at of [25, 50 + (11 + 29.4) / 5.5]) {
    h.run(at - 3 - h.battle.time); // Let the previous train clear both lanes before observing this approach.
    h.events.length = 0;
    h.run(at - 2.1 - h.battle.time); // The route must be known before the light starts at 2×.
    const preview = h.events.filter((e) => e[1] === 'silverRailApproach');
    assert.deepEqual(
      preview.map((e) => e[4].dir),
      ['RIGHT', 'UP'],
    );
    assert.ok(preview.every((e) => Math.abs(e[4].at - at) <= 1 / 30));
    assert.equal(preview[0][4].at, preview[1][4].at);
    assert.ok(!h.events.some((e) => ['silverRailTrain', 'silverRailImpact'].includes(e[1])));
    h.run(at + 0.2 - h.battle.time);
    const departures = h.events.filter((e) => e[1] === 'silverRailTrain');
    assert.equal(departures.length, 2);
    for (const [i, e] of departures.entries()) {
      assert.deepEqual(preview[i][4], { ...e[4], at: preview[i][4].at });
      assert.ok(Math.abs(preview[i][4].at - e[4].at) <= 1 / 30);
    }
  }
});

test('a missed train stays silent on impact and concurrent anchors share one upcoming departure', () => {
  const h = fixture(3, 0, [
    { row: 9, col: 6, dir: 'RIGHT' },
    { row: 11, col: 6, dir: 'LEFT' },
  ]);
  h.run(20);
  assert.deepEqual(h.snapshot().silverRailClocks, [['p1', 5]]);
  assert.deepEqual(h.battle.snapshot().silverRailDepartures, [25]);
  h.run(12);
  assert.deepEqual(h.snapshot().silverRailClocks, [['p1', 0]]);
  assert.deepEqual(h.battle.snapshot().silverRailDepartures, []);
  h.run(1);
  assert.deepEqual(h.snapshot().silverRailClocks, [['p1', 25]]);
  const next = 50 + (11 + 29.4) / 5.5;
  const times = h.battle.snapshot().silverRailDepartures;
  assert.equal(times.length, 1);
  assert.ok(Math.abs(times[0] - next) <= 1 / 30);
  assert.equal(h.events.filter((e) => e[1] === 'silverRailTrain').length, 2);
  assert.equal(h.events.filter((e) => e[1] === 'silverRailImpact').length, 0);
});

test('a train hitting two enemies sounds once and the next train can sound again', () => {
  const h = fixture(3, 0, undefined, [10, 5], false, 3, [[10, 7]]);
  h.run(27);
  assert.equal(h.battle.enemies.length, 2);
  assert.ok(h.battle.enemies.every((enemy) => enemy.hp < enemy.s.maxHp));
  assert.equal(h.events.filter((e) => e[1] === 'silverRailImpact').length, 1);
  h.run(32);
  assert.equal(h.events.filter((e) => e[1] === 'silverRailImpact').length, 2);
});

test('five members leave a permanent nonstacking track that affects enemies standing on it', () => {
  const h = fixture(5);
  h.run(30);
  assert.ok(h.battle.silverRailTracks.size > 0);
  assert.ok(h.battle.snapshot().silverRailTracks.length > 0);
  const enemy = h.battle.enemies[0];
  assert.equal(enemy.hp, enemy.s.maxHp - 4500 - 3 * 1215, 'the last carriage has yet to arrive');
  h.run(1.2);
  assert.equal(enemy.hp, enemy.s.maxHp - 4500 - 4 * 1215, 'four carriage hits benefit from the rail after engine exit');
  const buff = enemy.findBuff('bond:trailblazeSilverRail:ground');
  assert.equal(buff?.mods.dmgTakenMul, 1.35);
  assert.equal(buff?.mods.moveMul, 0.85);
  assert.equal(h.battle.dealDamage({ source: null, target: enemy, amount: 100, type: 'true' }), 135);
  enemy.y = 11;
  h.step();
  assert.equal(enemy.findBuff('bond:trailblazeSilverRail:ground'), null);
  assert.equal(h.battle.dealDamage({ source: null, target: enemy, amount: 100, type: 'true' }), 100);
});

test('intersections keep both particle directions without duplicating a repeated crossing', () => {
  const h = fixture(
    5,
    0,
    ['RIGHT', 'UP'].map((dir) => ({ row: 10, col: 6, dir })),
  );
  h.run(70);
  const tracks = h.battle.snapshot().silverRailTracks;
  assert.equal(tracks.length, 14);
  assert.deepEqual([...tracks.find(([r, c]) => r === 10 && c === 6)[2]].sort(), ['RIGHT', 'UP']);
});

test('multiple anchors depart together and a column anchor moves and pushes upward', () => {
  const anchors = [
    { row: 10, col: 6, dir: 'RIGHT' },
    { row: 10, col: 6, dir: 'UP' },
  ];
  const h = fixture(3, 50, anchors, [10, 6]);
  const owners = [];
  h.b.on('hsr:trainDeparture', ({ ownerId }) => owners.push(ownerId));
  const passed = [];
  h.b.on('hsr:trainPassed', ({ ownerId }) => passed.push(ownerId));
  h.step();
  const enemy = h.battle.enemies[0];
  const hp = enemy.hp;
  h.run(27);
  const departures = h.events.filter((e) => e[0] === 'fx' && e[1] === 'silverRailTrain');
  assert.equal(departures.length, 2);
  assert.deepEqual(owners, ['p1'], 'synchronized anchors share one departure event');
  assert.deepEqual(passed, ['p1', 'p1'], 'each engine reports its own crossing');
  assert.deepEqual(
    departures.map((e) => e[4].dir),
    ['RIGHT', 'UP'],
  );
  assert.ok(enemy.hp <= hp - 4500);
  const vertical = fixture(3, 50, [anchors[1]], [10, 6]);
  vertical.step();
  const verticalEnemy = vertical.battle.enemies[0];
  vertical.run(24);
  assert.equal(verticalEnemy.hp, verticalEnemy.s.maxHp - 4500);
  assert.ok(verticalEnemy.y > 10);
  vertical.run(2);
  assert.equal(verticalEnemy.hp, verticalEnemy.s.maxHp - 5400);
  vertical.run(2);
  assert.equal(verticalEnemy.hp, verticalEnemy.s.maxHp - 6300);
  assert.ok(
    vertical.events.find((e) => e[0] === 'fx' && e[1] === 'silverRailTrain')[4].from <
      vertical.events.find((e) => e[0] === 'fx' && e[1] === 'silverRailTrain')[4].to,
  );

  const downward = fixture(3, 50, [{ row: 10, col: 6, dir: 'DOWN' }], [10, 6]);
  downward.step();
  const downEnemy = downward.battle.enemies[0];
  downward.run(27);
  assert.ok(downEnemy.y < 10);
  const downTrain = downward.events.find((e) => e[0] === 'fx' && e[1] === 'silverRailTrain');
  assert.ok(downTrain[4].from > downTrain[4].to);
});

test('normal full-content battles install the Silver Rail effect', () => {
  const h = fixture(3, 0, [{ row: 10, col: 6, dir: 'RIGHT' }], [10, 5], true);
  assert.ok(h.battle.silverRailTracks instanceof Map);
  h.run(28);
  assert.equal(h.events.filter((e) => e[0] === 'fx' && e[1] === 'silverRailTrain').length, 1);
  assert.equal(h.battle.errorCount, 0);
});

test('the cooldown uses layers at exit and the next train applies its own damage and Attack buff', () => {
  const h = fixture();
  h.run(28);
  const enemy = h.battle.enemies[0];
  const hp = enemy.hp;
  h.battle.getPlayer('p1').bonds[BOND].layers = 100;
  assert.deepEqual(h.battle.snapshot().silverRailDepartures, []);
  h.run(3);
  const exit = trainInterval(50) + (11 + 29.4) / 5.5;
  const [next] = h.battle.snapshot().silverRailDepartures;
  assert.ok(Math.abs(next - exit - trainInterval(100)) <= 2 / 30);
  h.run(next + 2.1 - h.battle.time);
  assert.equal(h.events.filter((e) => e[0] === 'fx' && e[1] === 'silverRailTrain').length, 2);
  assert.equal(enemy.hp, hp - 5000);
  assert.ok(Math.abs(h.battle.allyUnits[0].findBuff('bond:trailblazeSilverRail:attack')?.mods.atkPct - 0.2) < 1e-10);
  h.run(4);
  assert.equal(enemy.hp, hp - 7000);
});
