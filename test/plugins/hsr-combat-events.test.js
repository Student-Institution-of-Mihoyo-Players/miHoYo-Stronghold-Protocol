// The shared notices character plugins listen to: SP, Toughness and Punchline that went away, and spreadable marks.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DataSource } from '../../server/sim/simdata.js';
import { reduceToughness } from '../../server/sim/content/hsr/break.js';
import { officialModeId } from '../../shared/versions.js';
import { makeBattle } from '../helpers/battleHarness.js';
import { templateRoster } from '../helpers/rosterTemplates.js';
import { give, makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const piece = (id) => `chess_x_currency_roster_test_${id}_a`;

function field(t, ids, bonds) {
  const h = makeBattle({
    data: new DataSource(templateRoster(t).data),
    autoFinish: false,
    units: ids.map((id, i) => ({ uid: i + 1, chessId: piece(id), row: 10, col: i + 1 })),
    bonds,
  });
  h.step();
  for (const ally of h.allies()) ally.atkCd = 999;
  const spawn = (col) => h.spawn('enemy_1422_lrsldr', { pos: [1, col], mods: { hpMul: 1000, speedMul: 0, atkMul: 0 } });
  return { h, b: h.b, spawn };
}

test('spLoss reports what a paid cast spends, and nothing for free, extra or refused casts', (t) => {
  const { h, b } = field(t, ['004']);
  const skill = h.unit(1).skill;
  const seen = [];
  b.on('spLoss', ({ unit, amount, reason, skill: s }) => seen.push([unit.uid, amount, reason, s === skill]));
  skill.setSpTotal(0);
  assert.equal(skill.activate('manual'), false);
  assert.ok(skill.activate('test', { extra: true }));
  assert.ok(skill.activate('test', { free: true }));
  assert.deepEqual(seen, []);
  skill.gainSp(skill.spCost, 'bond');
  assert.ok(skill.activate('manual'));
  assert.deepEqual(seen, [[1, skill.spCost, 'cast', true]]);
  assert.deepEqual(b.errors, []);
});

test('spLoss reports SP the apoptosis burst takes, capped by what is left', (t) => {
  const { h, b, spawn } = field(t, ['004']);
  const unit = h.unit(1);
  const seen = [];
  unit.skill.setSpTotal(1.5);
  b.on('spLoss', ({ amount, reason }) => seen.push([amount, reason]));
  const foe = spawn(8);
  b.dealDamage(foe, unit, { type: 'element', element: 'apoptosis', amount: 1e6 });
  h.step(150);
  const total = seen.reduce((sum, [amount]) => sum + amount, 0);
  assert.ok(seen.length > 0 && seen.every(([, reason]) => reason === 'drain'));
  assert.ok(Math.abs(total - 1.5) < 1e-6, String(total));
});

test('hsr:toughnessReduced fires once per reduction that lands and not on a broken enemy', (t) => {
  const { h, b, spawn } = field(t, ['004'], { [B('break')]: { active: false, tier: 0, layers: 0 } });
  const [source, target] = [h.unit(1), spawn(1)];
  const seen = [];
  b.on('hsr:toughnessReduced', (e) => {
    assert.equal(e.source, source);
    assert.equal(e.target, target);
    seen.push([e.amount, e.broke]);
  });
  reduceToughness(b, source, target, 10);
  target.toughness = 5;
  reduceToughness(b, source, target, 10);
  reduceToughness(b, source, target, 10);
  assert.deepEqual(seen, [
    [10, false],
    [10, true],
  ]);
  assert.deepEqual(b.errors, []);
});

test('hsr:punchlineLoss reports the Punchline a closing window takes', (t) => {
  for (const [tier, lost] of [
    [1, 40],
    [2, 20],
  ]) {
    const { h, b } = field(t, ['009', '021'], { [B('elation')]: { active: true, tier, count: 3, layers: 0 } });
    const unit = h.unit(1);
    const seen = [];
    b.on('hsr:punchlineLoss', (e) => seen.push([e.ownerId, e.amount]));
    b.emit('hsr:ahaMoment', { ownerId: unit.ownerId, duration: 1 });
    b.elation.teams.get(unit.ownerId).points = 0;
    b.elation.gain(unit, 40);
    h.step(45);
    // Units still regain SP during the window, so compare against the pool that is left.
    assert.equal(seen.length, 1, `tier ${tier}`);
    assert.equal(seen[0][0], unit.ownerId);
    assert.ok(seen[0][1] >= lost && seen[0][1] < lost + 5, `tier ${tier}: ${seen[0][1]}`);
    assert.deepEqual(b.errors, []);
  }
});

test('a neutral mark tagged hsr:spreadableMark spreads but never counts as a debuff', (t) => {
  const { h, b, spawn } = field(t, ['005'], {
    [B('area_attack')]: { active: true, tier: 3, count: 5, layers: 0 },
  });
  const op = h.unit(1);
  const [from, to] = [spawn(1), spawn(2)];
  const chance = b.rng.chance.bind(b.rng);
  b.rng.chance = (p) => p === 0.2 || chance(p);
  const paid = [];
  b.on('damageApplied', ({ dmg, hpRemoved }) => {
    if (dmg.tags.includes('hsr:areaAttack')) paid.push(hpRemoved);
  });
  const mark = (target, tags) =>
    b.addBuff(target, {
      key: 'test:mark',
      duration: 20,
      debuff: false,
      tags,
      onSpread: ({ target: next }) => !!mark(next, tags),
    });
  const hit = () => b.dealDamage(op, from, { amount: 10, type: 'arts', isAttack: true });

  mark(from, ['notDebuff']);
  hit();
  assert.equal(to.findBuff('test:mark'), null);
  b.removeBuff(from, 'test:mark');

  mark(from, ['notDebuff', 'hsr:spreadableMark']);
  assert.equal(from.findBuff('test:mark').timeLeft, 20, 'no debuff duration extension');
  hit();
  assert.ok(to.findBuff('test:mark'));
  // The payout counts debuffs on the recipient, and this mark is not one.
  assert.deepEqual(paid, [300]);
  assert.deepEqual(b.errors, []);
});

test('equipment gained this round is counted for prep-end traits and starts again next round', (t) => {
  const { data, rules } = templateRoster(t);
  const h = makeMatch({
    data,
    rules,
    mode: 'solo',
    modeId: officialModeId(data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  ps.startRound(2);
  give(h.m, ps, piece('004'), 'hand');
  assert.equal(ps.round.gainedEquips, undefined);
  const items = Object.values(data.items).filter((i) => i.itemType === 'EQUIP' && !i.isGolden);
  assert.ok(ps.acquireItem(items[0].id));
  assert.equal(ps.round.gainedEquips, 1);
  ps.startRound(3);
  assert.equal(ps.round.gainedEquips, undefined);
});

test('a hsrBreak buff raises Break Efficiency and Break Effect of its holder, and different keys add up', (t) => {
  const { h, b, spawn } = field(t, ['004'], { [B('break')]: { active: false, tier: 0, layers: 0 } });
  const [source, target] = [h.unit(1), spawn(1)];
  const seen = [];
  b.on('hsr:toughnessReduced', (e) => seen.push(e.amount));
  const grant = (key, data) => b.addBuff(source, { key, duration: 5, data: { hsrBreak: data } });
  reduceToughness(b, source, target, 10);
  grant('a', { effect: 50, efficiency: 0.5 });
  reduceToughness(b, source, target, 10);
  grant('b', { efficiency: 0.25 });
  reduceToughness(b, source, target, 10);
  assert.deepEqual(seen, [10, 15, 17.5]);
  target.toughness = 1;
  const boosted = reduceToughness(b, source, target, 10);
  b.removeBuff(source, 'a');
  const other = spawn(3);
  other.toughness = 1;
  const base = reduceToughness(b, source, other, 10);
  assert.ok(base > 0 && Math.abs(boosted / base - 1.5) < 1e-9, `${boosted} / ${base}`);
  assert.deepEqual(b.errors, []);
});

test('takeOver moves settled damage as True DMG, multiplies between takers and never shares True DMG', (t) => {
  const { h, b, spawn } = field(t, ['004', '002', '007']);
  const [victim, first, second] = [h.unit(1), h.unit(2), h.unit(3)];
  const foe = spawn(8);
  for (const u of [victim, first, second]) u.hp = u.s.maxHp;
  const taken = [];
  const hit = (type, amount = 400) => {
    const before = [victim, first, second].map((u) => u.hp);
    b.dealDamage({ source: foe, target: victim, amount, type, calculation: 'resolved' });
    return [victim, first, second].map((u, i) => before[i] - u.hp);
  };
  const [alone] = hit('phys');
  assert.ok(alone > 0);
  b.on('hpDamage', (ctx) => {
    if (ctx.target !== victim) return;
    taken.push(b.takeOver(ctx, first, 0.4), b.takeOver(ctx, second, 0.5), b.takeOver(ctx, victim, 0.5));
  });
  const shared = hit('phys');
  const near = (a, e) => assert.ok(Math.abs(a - e) < 1e-6, `${a} != ${e}`);
  [0.3, 0.4, 0.3].forEach((share, i) => near(shared[i], alone * share));
  assert.equal(taken[2], 0);
  const direct = hit('true', 100);
  assert.deepEqual(direct.slice(1), [0, 0]);
  near(direct[0], 100);
  b.addBuff(first, { key: 'test:cut', mods: { physTakenMul: 0.1 } });
  near(hit('phys')[1], alone * 0.4);
  // The share is True DMG: the taker's own shield and damage modifiers do not act, lethal prevention does.
  b.addBuff(first, { key: 'test:shield', shield: 1e6 });
  b.addBuff(first, { key: 'test:less', mods: { dmgTakenMul: 0.1 } });
  near(hit('phys')[1], alone * 0.4);
  first.hp = 1;
  b.on('fatal', (ev) => {
    if (ev.unit === first) ev.prevented = true;
  });
  hit('phys');
  assert.ok(first.alive);
  assert.deepEqual(b.errors, []);
});
