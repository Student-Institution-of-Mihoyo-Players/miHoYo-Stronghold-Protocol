import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chessRec, enemyRec, makeBattle } from '../helpers/battleHarness.js';
import { DOT_BOND } from '../../server/sim/content/damageOverTime.js';

import { registerKit, EXTENSIONS } from '../../server/sim/content/extensions.js';
import { budgetDisabled } from '../../server/sim/content/dsl/budget.js';

function example(count, layers = 0) {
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
    enemies: [
      [10, 7],
      [10, 9],
    ].map((pos) => ({ key: 'dummy', pos })),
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
  assert.equal(target.hp, 99940);
  assert.equal(far.hp, 100000);
  assert.equal(target.buffs.filter((v) => v.tags.includes('dot')).length, 1);
  h.step(30);
  assert.equal(target.hp, 99940);
  for (let i = 1; i <= 3; i++) {
    h.step(i === 1 ? 1 : 30);
    assert.equal(target.hp, 99940 - 100 * i);
  }
  cast();
  assert.equal(target.hp, 99640);
  assert.equal(far.hp, 99700);
});
test('three members count individual applications, capped at ten', () => {
  const { h, b, target, caster, cast } = example(3);
  const dot = (key, source, amount) => b.applyDot(target, { key, source, amount, ticks: 2 });
  dot('fire', caster, 200);
  dot('arcana', h.unit('swan'), 300);
  assert.equal(target.s.dmgTakenMul, 1.08);
  cast();
  assert.equal(target.s.dmgTakenMul, 1.08);
  assert.equal(target.hp, 100000 - 270);
  dot('another fire', caster, 200);
  assert.equal(target.s.dmgTakenMul, 1.12);
  b.removeBuff(target, 'another fire');
  h.step(31);
  assert.equal(target.hp, 100000 - 270 - 540);
  h.step(30);
  assert.equal(target.s.dmgTakenMul, 1);
  for (let i = 0; i < 13; i++) dot('fire', caster, 100);
  assert.equal(target.s.dmgTakenMul, 1.4);
  assert.equal(target.findBuff('bond:damage-over-time:exposure').mods.moveMul, 0.6);
  const before = target.hp;
  cast();
  assert.equal(before - target.hp, 13 * 70, 'the ten-effect cap does not limit detonation');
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
  assert.equal(target.s.dmgTakenMul, 1.2);
  assert.equal(target.findBuff('bond:damage-over-time:exposure').mods.moveMul, 0.8);
  assert.equal(target.hp, 100000 - 900);
  h.step(13);
  assert.equal(hits().length, 6);
  assert.ok(Math.abs(hits()[5].amount - 120) < 1e-8);
  h.step(9);
  assert.ok(Math.abs(hits()[6].amount - 240) < 1e-8);
  h.step(21);
  assert.equal(target.buffs.filter((v) => v.key === 'fire').length, 2);
  assert.equal(target.s.dmgTakenMul, 1.16);
  h.step(18);
  assert.equal(target.s.dmgTakenMul, 1);
  h.step(30);
  assert.equal(hits().length, 15);
  assert.equal(target.s.dmgTakenMul, 1);
});
test('PR 52 Arcana marker is detonated and hands off exactly two bonus ticks after its last script pulse', () => {
  const { h, b, target, cast } = example(5);
  const source = h.unit('swan');
  b.addBuff(source, { key: 'test', mods: { atkFlat: 100 } });
  const key = 'plugin:hsr-black-swan:arcana';
  b.addBuff(target, { key, source, duration: 5.1, tags: ['plugin:hsr-black-swan', 'arcana', 'dot'] });
  cast();
  assert.equal(target.hp, 99948);
  h.step(151);
  b.removeBuff(target, key);
  const before = target.hp;
  h.step(61);
  assert.equal(before - target.hp, 208);
  assert.ok(!target.findBuff(key));
});

test('blocked enemies outside range detonate once, including overlaps', () => {
  const { b, caster, target, far, cast } = example(2);
  for (const enemy of [target, far]) {
    b.applyDot(enemy, { source: caster, key: 'blocked', amount: 100, ticks: 2 });
    enemy.blockedBy = caster;
    caster.blocking.push(enemy);
  }
  cast();
  assert.deepEqual([target.hp, far.hp], [99950, 99950]);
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
