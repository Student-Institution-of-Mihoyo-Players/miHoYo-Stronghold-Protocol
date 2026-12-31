import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackCombat, combineCombat, classifyDamage, DAMAGE_CATEGORIES } from '../../public/js/battle/metrics.js';
import { Unit } from '../../server/sim/units.js';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';

test('meter pictures retain the effective stand-in body and latest elite form', () => {
  const { b, u } = rig({ tracked: false });
  u.def = { ...u.def, charId: 'char_x_backup', avatar: 'char_x_backup_2', golden: true };
  const read = trackCombat(b);
  const r = read().rows[0];
  assert.deepEqual(r.picture, { charId: 'char_x_backup', isGolden: true, assets: { avatar: 'char_x_backup_2' } });
  const combined = combineCombat([{ ...read(), rows: [{ ...r, picture: { charId: 'old' } }] }, read()]);
  assert.deepEqual(combined.rows[0].picture, r.picture);
  assert.equal(combined.rows[0].ownerId, u.ownerId);
  read.stop();
});

function rig({ tracked = true } = {}) {
  const h = makeBattle({
    defs: {
      chess: { test_op: chessRec({ id: 'test_op', stats: { atk: 0, maxHp: 1000 }, skill: null }) },
      enemies: { enemy_test: enemyRec({ key: 'enemy_test', hp: 10000, def: 100, res: 50, speed: 0, atk: 0 }) },
    },
    units: [{ chessId: 'test_op', row: 9, col: 4 }],
    enemies: [{ key: 'enemy_test', pos: [9, 6] }],
    content: 'none',
    autoFinish: false,
    hooks: [],
  });
  const read = tracked ? trackCombat(h.b) : null;
  h.step();
  return { h, b: h.b, u: h.unit('test_op'), e: h.enemy('enemy_test'), read };
}

test('effective HP damage: mitigation, silent loss, overkill, shields, friendly damage and element gauge fill', () => {
  const { b, u, e, read } = rig();
  b.dealDamage(u, e, { amount: 500, type: 'phys' });
  b.dealDamage(u, e, { amount: 500, type: 'arts', silent: true });
  b.loseHp(e, 50, { source: u, silent: true });
  b.dealDamage(u, e, { amount: 100, type: 'elemental' });
  b.dealDamage(u, e, { amount: 100, type: 'element', element: 'burn' });
  b.dealDamage(u, u, { amount: 50, type: 'true' });
  b.addBuff(e, { key: 'test_shield', shield: 100 });
  b.dealDamage(u, e, { amount: 100, type: 'true' });
  const row = read().rows[0];
  assert.deepEqual(row.types, { phys: 400, arts: 250, true: 50, elemental: 100 });
  assert.equal(row.damage, 800);
  assert.equal(row.damage, u.stats.dmg);
  e.hp = 10;
  b.dealDamage(u, e, { amount: 1000, type: 'true' });
  assert.equal(read().rows[0].types.true, 60, 'only remaining HP, not the overkill float');
});

test('stop detaches the meter and keeps the rows already counted', () => {
  const { b, u, e, read } = rig();
  const hooks = b._hooks.hpChanged.length;
  b.dealDamage(u, e, { amount: 100, type: 'true' });
  const damage = read().rows[0].damage;
  assert.ok(damage > 0);
  const wrapped = b.heal;
  read.stop();
  read.stop();
  assert.equal(b._hooks.hpChanged?.length || 0, hooks - 1);
  assert.notEqual(b.heal, wrapped);
  assert.equal(Object.prototype.hasOwnProperty.call(b, 'heal'), false);
  b.dealDamage(u, e, { amount: 100, type: 'true' });
  u.hp -= 30;
  assert.equal(b.heal(u, u, 30), 30);
  assert.equal(read().rows[0].damage, damage);
  assert.equal(read().rows[0].healing, 0);
});

test('effective healing: silent/self heals included, overheal and shields excluded; enemy healing excluded', () => {
  const { b, u, e, read } = rig();
  u.hp -= 100;
  assert.equal(b.heal(u, u, 60, { silent: true, self: true }), 60);
  assert.equal(b.heal(u, u, 100, { overheal: true }), 40);
  assert.equal(b.heal(u, u, 100), 0);
  e.hp -= 100;
  b.heal(e, e, 100);
  assert.equal(read().rows[0].healing, 100);
  assert.equal(read().rows[0].healing, u.stats.heal);
});

test('summons aggregate to their operator; nested damage is credited once to the correct types', () => {
  const { b, u, e, read } = rig();
  const token = new Unit({
    id: 900,
    kind: 'token',
    side: 'ally',
    ownerId: u.ownerId,
    ownerUnit: u,
    defId: 'test_token',
  });
  b.dealDamage(token, e, { amount: 40, type: 'true' });
  let reflected = false;
  b.on('damaged', ({ target }) => {
    if (target !== e || reflected) return;
    reflected = true;
    b.dealDamage(u, e, { amount: 20, type: 'arts' });
  });
  b.dealDamage(u, e, { amount: 100, type: 'phys' });
  const row = read().rows[0];
  assert.equal(read().rows.length, 1);
  assert.deepEqual(row.types, { phys: 5, arts: 10, true: 40, elemental: 0 });
  assert.equal(row.damage, token.stats.dmg + u.stats.dmg);
});

test('a settlement nested before `damaged` keeps its own HP and tags, dealt and taken', () => {
  const { b, u, e, read } = rig();
  let nested = false;
  b.on('damageApplied', ({ target }) => {
    if (nested) return;
    nested = true;
    if (target === e) b.dealHPLose({ source: u, target: e, amount: 70 });
    else b.dealDamage(e, u, { amount: 25, type: 'true', tags: ['enemyAbility'] });
  });
  b.dealDamage(u, e, { amount: 30, type: 'true', isAttack: true });
  nested = false;
  b.dealDamage(e, u, { amount: 40, type: 'true', isAttack: true });
  const row = read().rows[0];
  assert.equal(row.damage, 100);
  assert.equal(row.damage, u.stats.dmg);
  assert.equal(row.split.damage.mechanic.true, 30);
  assert.equal(row.split.damage.mechanic.hpLoss, 70);
  assert.equal(row.taken, 65);
  assert.equal(row.taken, u.stats.taken);
  assert.equal(row.split.taken.reach.other, 25);
});

test('combat observation leaves the simulation result and rendered events identical', () => {
  const control = rig({ tracked: false }).h,
    tracked = rig();
  for (const h of [control, tracked.h]) {
    const u = h.unit('test_op'),
      e = h.enemy('enemy_test');
    h.b.dealDamage(u, e, { amount: 500, type: 'phys' });
    h.b.dealDamage(u, u, { amount: 100, type: 'true' });
    h.b.heal(u, u, 100, { silent: true });
    h.run(1);
    h.b.forceEnd('forced');
  }
  assert.deepEqual(tracked.b.result(), control.b.result());
  assert.deepEqual(tracked.h.events, control.events);
});

test('match accumulation merges the same name per owner, sorts damage descending and uses game seconds', () => {
  const { b, u, e, read } = rig();
  b.dealDamage(u, e, { amount: 500, type: 'phys' });
  b.time = 2;
  const first = read();
  const second = structuredClone(first);
  second.seconds = 3;
  second.rows[0].defId = 'promoted';
  second.rows[0].damage = 600;
  second.rows[0].types.phys = 600;
  second.rows[0].healing = 100;
  const other = structuredClone(first);
  other.owners = ['p2'];
  other.rows[0].key = 'another-player';
  other.rows[0].ownerId = 'p2';
  const totals = combineCombat([first, second, other]);
  assert.equal(totals.rows.length, 2);
  assert.equal(totals.rows[0].damage, 1000);
  assert.equal(totals.rows[0].defId, 'promoted');
  assert.equal(totals.rows[0].dps, 200);
  assert.equal(totals.rows[0].hps, 20);
  assert.equal(totals.rows[1].dps, 200);
  assert.equal(combineCombat([first, second, other], u.ownerId).rows.length, 1);
  assert.equal(
    combineCombat([{ owners: [u.ownerId], seconds: 5, rows: [] }, first, second]).rows[0].dps,
    100,
    'rounds with an empty board still count toward that player’s elapsed battle time',
  );
  second.seconds = 0;
  assert.equal(combineCombat([second]).rows[0].dps, 0);
  assert.equal(first.rows[0].damage, 400, 'snapshots are detached from both collector and aggregation');
});

test('same-name copies combine damage types, healing and rates in both battle and match views without merging players', () => {
  const { b, u, e, read } = rig();
  b.dealDamage(u, e, { amount: 500, type: 'phys' });
  b.time = 2;
  const battle = read();
  const copy = {
    ...structuredClone(battle.rows[0]),
    key: 'copy',
    uid: 2,
    defId: 'promoted-copy',
    damage: 100,
    healing: 60,
    types: { phys: 0, arts: 100, true: 0, elemental: 0 },
  };
  const other = {
    ...structuredClone(copy),
    key: 'other-player',
    ownerId: 'p2',
    damage: 700,
    types: { phys: 0, arts: 700, true: 0, elemental: 0 },
  };
  const differentName = {
    ...structuredClone(copy),
    key: 'different-name',
    name: '另一位干员',
    damage: 200,
    types: { phys: 0, arts: 200, true: 0, elemental: 0 },
  };
  battle.rows.push(copy, other, differentName);
  battle.owners.push('p2');
  const current = combineCombat([battle], u.ownerId);
  assert.equal(current.rows.length, 2);
  assert.equal(current.rows[0].damage, 500);
  assert.equal(current.rows[0].healing, 60);
  assert.deepEqual(current.rows[0].types, { phys: 400, arts: 100, true: 0, elemental: 0 });
  assert.equal(current.rows[0].dps, 250, 'two copies share the battle duration');
  assert.equal(current.rows[0].hps, 30);
  assert.equal(combineCombat([battle]).rows.length, 3, 'same-name teammates remain separate');
  assert.equal(combineCombat([battle]).rows[0].ownerId, 'p2', 'sorting uses combined damage');
  const next = { seconds: 3, owners: [u.ownerId], rows: [{ ...copy, key: 'new-copy-next-round', uid: 3 }] };
  const match = combineCombat([battle, next], u.ownerId);
  assert.equal(match.rows.length, 2);
  assert.equal(match.rows[0].damage, 600);
  assert.equal(match.rows[0].healing, 120);
  assert.equal(match.rows[0].dps, 120);
  assert.equal(match.rows[0].hps, 24);
  assert.equal(battle.rows[0].damage, 400, 'grouping never changes individual snapshots');
});

const sum = (o) => Object.values(o).reduce((n, x) => n + x, 0);
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, `${message}: ${a} vs ${b}`);

test('archive tag categories: each hit has one part per category', () => {
  const op = { side: 'ally', kind: 'op' };
  const token = { side: 'ally', kind: 'token' };
  const foe = { side: 'enemy', kind: 'enemy' };
  const cut = (source, dmg, credit = source) => {
    const c = classifyDamage({ source, credit, type: dmg.type ?? 'phys', dmg: { tags: [], ...dmg } });
    return [c.route, c.origin, c.reach, c.mechanic].join(' ');
  };
  assert.equal(cut(op, { isAttack: true, applyWay: 'MELEE' }), 'basic character melee normal');
  const archer = { ...op, def: { position: 'RANGED' } };
  assert.equal(cut(archer, { isAttack: true, applyWay: 'MELEE' }), 'basic character ranged normal');
  assert.equal(cut(op, { isAttack: true, isSkill: true, applyWay: 'RANGED' }), 'skill character ranged normal');
  assert.equal(cut(op, { isSkill: true, tags: ['skill'] }), 'skill character other normal');
  assert.equal(cut(op, { tags: ['talent'] }), 'talent character other normal');
  // only a talent text that states damage makes 天赋 damage
  assert.equal(cut(op, { tags: ['march:counter'] }), 'talent character other normal');
  assert.equal(cut(op, { tags: ['elation', 'trailblazer_impact'] }), 'talent character other elation');
  assert.equal(cut(token, { isSkill: true, tags: ['pollux', 'deathburst'] }), 'talent summon other normal');
  assert.equal(cut(op, { tags: ['trait'] }), 'other character other normal');
  assert.equal(cut(op, {}), 'other character other normal');
  assert.equal(cut(token, { isAttack: true, applyWay: 'MELEE' }), 'basic summon melee normal');
  assert.equal(cut(op, { tags: ['bond:dreamweave'] }), 'other bond other normal');
  assert.equal(cut(op, { tags: ['item', 'item:bone'] }), 'other other other normal');
  assert.equal(cut(foe, { isAttack: true, applyWay: 'RANGED' }), 'basic other ranged normal');
  assert.equal(cut(foe, { tags: ['enemyAbility'] }), 'skill other other normal');
  assert.equal(cut(null, { type: 'true', tags: ['terrain'] }), 'other other other true');
  // DoT, Break and True DMG are no attack damage, so they have no route
  assert.equal(cut(op, { isSkill: true, tags: ['skill', 'dot'] }), 'other character other dot');
  assert.equal(cut(null, { type: 'true', tags: ['hsr:break'] }, op), 'other character other break');
  assert.equal(cut(null, { type: 'true', tags: ['hsr:superBreak'] }, op), 'other character other superBreak');
  assert.equal(cut(op, { type: 'true', isAttack: true, applyWay: 'MELEE' }), 'other character melee true');
  assert.equal(cut(op, { isSkill: true, tags: ['skill', 'elation'] }), 'skill character other elation');
  assert.equal(cut(op, { type: 'true', tags: ['hpLoss', 'skill'] }), 'other character other hpLoss');
});

test('every category adds up to the damage dealt and taken; HP loss is not damage taken', () => {
  const { b, u, e, read } = rig();
  b.dealDamage(u, e, { amount: 500, type: 'phys', isAttack: true });
  b.dealDamage(u, e, { amount: 200, type: 'arts', isSkill: true, tags: ['skill'] });
  b.dealDamage(u, e, { amount: 40, type: 'arts', tags: ['dot'] });
  b.dealDamage({ source: null, credit: u, target: e, amount: 70, type: 'true', tags: ['hsr:break'] });
  b.dealDamage(e, u, { amount: 120, type: 'true', isAttack: true });
  b.dealDamage(e, u, { amount: 30, type: 'true', tags: ['enemyAbility'] });
  b.loseHp(u, 200, { source: u });
  const row = combineCombat([read()], u.ownerId).rows[0];
  assert.equal(row.damage, u.stats.dmg);
  assert.equal(row.taken, 150);
  assert.equal(u.stats.taken, 350, 'the HP cost is on the unit but not in the panel');
  for (const [id, parts] of Object.entries(DAMAGE_CATEGORIES)) {
    assert.deepEqual(Object.keys(row.split.damage[id]), [...parts]);
    near(sum(row.split.damage[id]), row.damage, `damage by ${id}`);
    near(sum(row.split.taken[id]), row.taken, `taken by ${id}`);
  }
  assert.equal(row.split.damage.mechanic.break, 70);
  assert.ok(row.split.damage.mechanic.dot > 0);
  assert.equal(row.split.taken.origin.other, 150, 'an enemy is no 来源');
  assert.equal(row.split.damage.type.true, 70, 'Break is of the engine type true…');
  assert.equal(row.split.damage.mechanic.true, 0, '…and no True DMG');
});

test('the object form of heal still heals with the meter on, and is counted', () => {
  const control = rig({ tracked: false });
  const tracked = rig();
  for (const { b, u } of [control, tracked]) {
    u.hp -= 300;
    assert.equal(b.heal({ source: u, target: u, amount: 100 }), 100);
    assert.equal(b.heal({ source: u, target: u, amount: 50, mode: 'regen' }), 50);
    assert.equal(b.heal({ source: u, target: u, amount: 20, mode: 'restore' }), 20);
  }
  assert.equal(tracked.u.hp, control.u.hp);
  const row = tracked.read().rows[0];
  assert.deepEqual(row.split.healing, { heal: 100, regen: 50 });
  assert.equal(row.healing, tracked.u.stats.heal);
});
