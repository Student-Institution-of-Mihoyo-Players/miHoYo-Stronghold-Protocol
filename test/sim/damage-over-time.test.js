import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chessRec, enemyRec, makeBattle } from '../helpers/battleHarness.js';
import { DOT_BOND } from '../../server/sim/content/damageOverTime.js';

import { registerKit, EXTENSIONS } from '../../server/sim/content/extensions.js';
import { budgetDisabled } from '../../server/sim/content/dsl/budget.js';

function example(
  count,
  layers = 0,
  positions = [
    [10, 7],
    [10, 9],
  ],
) {
  const ids = ['gui', 'swan', 'other'];
  const h = makeBattle({
    defs: {
      chess: Object.fromEntries(
        ids.map((id) => [
          id,
          chessRec({
            id,
            bonds: id === 'other' ? [] : [DOT_BOND],
            stats: { atk: 0 },
            skill: null,
            rangeGrid: [
              [0, 1],
              [0, 2],
            ],
          }),
        ]),
      ),
      enemies: { dummy: enemyRec({ key: 'dummy', hp: 100000, def: 0, res: 0, speed: 0, atk: 0 }) },
    },
    units: ids.map((id, i) => ({ chessId: id, uid: id, row: 10 + i, col: 5 })),
    bonds: { [DOT_BOND]: { active: count >= 2, count, layers, tier: count >= 5 ? 3 : count >= 3 ? 2 : 1 } },
    enemies: positions.map((pos) => ({ key: 'dummy', pos })),
    captureNoisy: true,
    verbose: true,
  });
  h.step();
  const [target, far] = h.b.enemies;
  const caster = h.unit('gui');
  for (const u of h.b.allyUnits) h.b.addBuff(u, { key: 'test:disarm', flags: { disarm: true } });
  const cast = () => h.b.emit('skillStart', { unit: caster, skill: caster.skill });
  return { h, b: h.b, target, far, caster, cast };
}

test('only an active member detonates existing DoTs in range without changing their clocks', () => {
  const off = example(1);
  off.b.applyDot(off.target, { key: 'off', source: off.caster, amount: 100, ticks: 1 });
  off.cast();
  assert.equal(off.target.hp, 100000);
  const { h, b, target, far, caster, cast } = example(2, 10);
  cast();
  assert.equal(target.hp, 100000);
  assert.ok(!target.buffs.some((v) => v.tags.includes('dot')));
  const other = h.unit('other');
  for (const enemy of [target, far]) b.applyDot(enemy, { key: 'fire', source: other, amount: 100, ticks: 3 });
  other.rangeKeys = caster.rangeKeys;
  b.emit('skillStart', { unit: other, skill: other.skill });
  assert.equal(target.hp, 100000);
  cast();
  assert.equal(target.hp, 99890);
  assert.equal(far.hp, 100000);
  assert.equal(target.buffs.filter((v) => v.tags.includes('dot')).length, 1);
  h.step(30);
  assert.equal(target.hp, 99890);
  for (let i = 1; i <= 3; i++) {
    h.step(i === 1 ? 1 : 30);
    assert.equal(target.hp, 99890 - 100 * i);
  }
  cast();
  assert.equal(target.hp, 99590);
  assert.equal(far.hp, 99700);
});
test('three members count individual applications, capped at ten', () => {
  const { h, b, target, caster, cast } = example(3);
  const dot = (key, source, amount) => b.applyDot(target, { key, source, amount, ticks: 2 });
  dot('fire', caster, 200);
  dot('arcana', h.unit('swan'), 300);
  assert.equal(target.s.dmgTakenMul, 1.04);
  cast();
  assert.equal(target.s.dmgTakenMul, 1.04);
  assert.equal(target.hp, 100000 - 520);
  dot('another fire', caster, 200);
  assert.equal(target.s.dmgTakenMul, 1.06);
  b.removeBuff(target, 'another fire');
  h.step(31);
  assert.equal(target.hp, 100000 - 520 - 520);
  h.step(30);
  assert.equal(target.s.dmgTakenMul, 1);
  for (let i = 0; i < 13; i++) dot('fire', caster, 100);
  assert.equal(target.s.dmgTakenMul, 1.2);
  assert.equal(target.findBuff('bond:damage-over-time:exposure').mods.moveMul, 0.6);
  const before = target.hp;
  cast();
  assert.equal(before - target.hp, 13 * 120, 'the ten-effect cap does not limit detonation');
});
test('five members extend existing applications once and every cast detonates all active instances', () => {
  const { h, b, target, caster, cast } = example(5);
  b.applyDot(target, { key: 'fire', source: caster, ticks: 2, amount: 100 });
  b.applyDot(target, { key: 'fire', source: h.unit('other'), ticks: 2, amount: 200 });
  cast();
  cast();
  assert.equal(target.buffs.filter((v) => v.tags.includes('dot')).length, 2);
  h.step(120);
  assert.ok(target.findBuff('fire'));
  h.step();
  assert.ok(!target.findBuff('fire'));
  h.step(30);
  assert.equal(target.s.dmgTakenMul, 1);
  // Two independent applications each pay two detonations and four natural ticks.
  assert.equal(h.hooks.damaged.filter((c) => c.dmg.tags?.includes('dot')).length, 12);
});
test('five effects from two characters detonate and count separately; fast hits keep their own clocks', () => {
  const { h, b, target, caster, cast } = example(3);
  const apply = (source, key, amount) => b.applyDot(target, { key, source, amount, ticks: 2 });
  apply(caster, 'fire', 100);
  h.step(9);
  apply(caster, 'fire', 200);
  h.step(9);
  apply(caster, 'fire', 300);
  apply(h.unit('swan'), 'arcana', 400);
  apply(h.unit('swan'), 'arcana', 500);
  assert.equal(target.hp, 100000);
  cast();
  const hits = () => h.hooks.damaged.filter((c) => c.dmg.tags?.includes('dot'));
  assert.equal(hits().length, 5);
  assert.equal(target.s.dmgTakenMul, 1.1);
  assert.equal(target.findBuff('bond:damage-over-time:exposure').mods.moveMul, 0.8);
  assert.equal(target.hp, 100000 - 1650);
  h.step(13);
  assert.equal(hits().length, 6);
  assert.ok(Math.abs(hits()[5].amount - 110) < 1e-8);
  h.step(9);
  assert.ok(Math.abs(hits()[6].amount - 220) < 1e-8);
  h.step(21);
  assert.equal(target.buffs.filter((v) => v.key === 'fire').length, 2);
  assert.equal(target.s.dmgTakenMul, 1.08);
  h.step(18);
  assert.equal(target.s.dmgTakenMul, 1);
  h.step(30);
  assert.equal(hits().length, 15);
  assert.equal(target.s.dmgTakenMul, 1);
});
test('non-default ratios scale detonations and all seven ticks equally', () => {
  const { h, b, target, cast } = example(5);
  const source = h.unit('swan');
  b.addBuff(source, { key: 'test', mods: { atkFlat: 100 } });
  b.applyDot(target, { source, key: 'ratio', atkRatio: 0.5, ticks: 5, type: 'arts' });
  cast();
  assert.equal(target.hp, 99949);
  h.step(211);
  assert.equal(target.hp, 99949 - 7 * 51);
  assert.ok(!target.findBuff('ratio'));
});

test('blocked enemies outside range detonate once, including overlaps', () => {
  const { b, caster, target, far, cast } = example(2);
  for (const enemy of [target, far]) {
    b.applyDot(enemy, { source: caster, key: 'blocked', amount: 100, ticks: 2 });
    enemy.blockedBy = caster;
    caster.blocking.push(enemy);
  }
  cast();
  assert.deepEqual([target.hp, far.hp], [99900, 99900]);
});
test('applyDot tracks script ownership and enforces action, tick and concurrency limits', () => {
  const { b, caster, target } = example(2);
  const spec = { source: caster, key: 'limit', amount: 1, ticks: 1 };
  const id = 'test-dot-guard';
  let first;
  registerKit({ id, budget: 5 }, id, () => ({
    install(battle) {
      for (let i = 0; i < 50; i++) {
        const buff = battle.applyDot(target, spec);
        if (i === 0) first = buff.tags.slice();
      }
    },
  }));
  EXTENSIONS[id]().install(b, caster);
  assert.ok(first.includes('plugin:' + id));
  assert.ok(budgetDisabled(b, id));
  assert.ok(!target.buffs.some((x) => x.tags.includes('plugin:' + id)));
  assert.equal(b.applyDot(target, { ...spec, ticks: 601 }), null);
  for (let i = 0; i < 256; i++) assert.ok(b.applyDot(target, { ...spec, key: 'k' + i }));
  assert.equal(b.applyDot(target, spec), null);
});

test('live layers scale both detonation and vulnerability but not slow', () => {
  const { b, h, target, caster, cast } = example(3, 100);
  b.applyDot(target, { source: caster, key: 'dot', amount: 100, ticks: 2 });
  cast();
  assert.equal(target.hp, 99792);
  b.players[0].bonds[DOT_BOND].layers = 263;
  h.step();
  assert.ok(Math.abs(target.s.dmgTakenMul - 1.0726) < 1e-8);
  assert.equal(target.findBuff('bond:damage-over-time:exposure').mods.moveMul, 0.96);
});
test('five members move all remaining clocks to the nearest enemy without extending or detonating twice', () => {
  const { b, h, target, far, caster, cast } = example(5, 0, [
    [10, 7],
    [10, 6],
    [10, 7],
  ]);
  const nearest = b.enemies[2];
  const spec = { source: caster, key: 'fire', amount: 100, ticks: 1, type: 'arts' };
  b.applyDot(target, spec);
  h.step(9);
  b.applyDot(target, spec);
  h.step(6);
  target.hp = 10;
  cast();
  assert.ok(!target.alive);
  assert.equal(nearest.hp, 100000);
  assert.equal(nearest.buffs.filter((x) => x.key === 'fire').length, 2);
  assert.ok(!far.findBuff('fire'));
  h.step(16);
  assert.equal(nearest.hp, 99896);
  h.step(9);
  assert.equal(nearest.hp, 99792);
  h.step(60);
  assert.ok(!nearest.findBuff('fire'));
  assert.equal(h.hooks.damaged.filter((c) => c.target === nearest && c.dmg.tags?.includes('dot')).length, 6);
});
test('a lethal tick transfers only unspent pulses, including chained kills at exactly one tile', () => {
  const { b, h, target, far, caster } = example(5, 0, [
    [10, 7],
    [10, 8],
    [10, 9],
  ]);
  const last = b.enemies[2];
  b.applyDot(target, { source: caster, key: 'chain', amount: 100, ticks: 1 });
  target.hp = far.hp = 10;
  h.step(31);
  assert.ok(!target.alive && far.alive && far.findBuff('chain'));
  h.step(30);
  assert.ok(!far.alive && last.findBuff('chain'));
  h.step(30);
  assert.equal(last.hp, 99898);
  assert.ok(!last.findBuff('chain'));
  h.step(90);
  assert.equal(last.hp, 99898);
});
test('no transfer below five members, outside one tile, on leak or after the final pulse', () => {
  for (const [n, d, reason] of [
    [3, 1, 'killed'],
    [5, 2, 'killed'],
    [5, 1, 'leak'],
    [5, 1, 'last'],
  ]) {
    const { b, h, target, far, caster } = example(n, 0, [
      [10, 7],
      [10, 7 + d],
    ]);
    b.applyDot(target, { source: caster, key: 'fire', amount: 100, ticks: 1, extend: false });
    if (reason === 'last') {
      target.hp = 1;
      h.step(31);
    } else if (reason === 'leak') b._remove(target, 'leak');
    else b.kill(target, caster);
    assert.ok(!far.findBuff('fire'));
  }
});

test('invalid DoTs cannot create exposure or slow', () => {
  const { b, caster, target } = example(3);
  const spec = { source: caster, key: 'test', ticks: 2, amount: 100 };
  const before = [target.s.dmgTakenMul, target.s.moveMul];
  for (const bad of [
    null,
    undefined,
    42,
    ...[0, -1, NaN, Infinity].flatMap((v) => [
      { ...spec, amount: v },
      { ...spec, atkRatio: v },
    ]),
    ...['', ' ', undefined, 42].map((key) => ({ ...spec, key })),
  ])
    assert.equal(b.applyDot(target, bad), null);
  assert.ok(!target.buffs.some((v) => v.tags.includes('dot')));
  assert.deepEqual([target.s.dmgTakenMul, target.s.moveMul], before);
});

test('five members extend and transfer only allied DoTs on enemies sharing the player ID', () => {
  const { b, caster, target, far } = example(5, 0, [
    [10, 7],
    [10, 8],
  ]);
  assert.equal(far.ownerId, caster.ownerId);
  const apply = (source, victim, key) => b.applyDot(victim, { source, key, ticks: 2, amount: 100 });
  for (const dot of [apply(far, caster, 'enemy'), apply(caster, caster, 'self'), apply(far, target, 'hostile')])
    assert.ok(Math.abs(dot.duration - 2 - b.dt) < 1e-6);
  assert.ok(Math.abs(apply(caster, target, 'friendly').duration - 4 - b.dt) < 1e-6);
  b.kill(target, caster);
  assert.ok(far.findBuff('friendly'));
  assert.ok(!far.findBuff('hostile'));
});
