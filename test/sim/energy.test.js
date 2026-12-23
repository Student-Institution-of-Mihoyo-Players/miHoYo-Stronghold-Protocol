import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chessRec, makeBattle, checkInvariants } from '../helpers/battleHarness.js';

const ENERGY = 'bond_x_currency_protocol_energy';
const bonds = (tier, layers) => ({ [ENERGY]: { count: tier + 1, active: tier > 0, tier, layers } });

function field(tier, layers, options = {}) {
  const chess = {};
  const kits = {};
  const units = ['member', 'other', 'ally'].map((id, i) => {
    chess[id] = chessRec({ id, bonds: i < 2 ? [ENERGY] : [], skill: { spCost: 20, initSp: 5 } });
    kits[id] = () => ({ skill: { kind: 'instant', trigger: 'NEVER', spType: 'none', ...options[id] } });
    return { chessId: id, row: 10, col: i + 3 };
  });
  const h = makeBattle({ defs: { chess }, kits, units, bonds: bonds(tier, layers) });
  h.b.start();
  assert.deepEqual(h.b.errors, []);
  return h;
}

test('Active Energy fills all deployed operators at 40 layers without forcing a cast', () => {
  for (const [tier, layers, expected] of [
    [0, 40, 5],
    [1, 39, 5],
    [1, 40, 20],
    [2, 999, 20],
  ]) {
    const h = field(tier, layers);
    h.b.addLayers('p1', ENERGY, 1);
    h.step();
    for (const u of h.b.allyUnits) {
      assert.equal(u.skill.activations, 0, u.defId);
      assert.equal(u.skill.spTotal, expected, u.defId);
    }
    checkInvariants(h.b);
  }
});

test('Energy leaves passive skills and existing deployment casts alone', () => {
  const h = field(1, 40, {
    member: { kind: 'passive' },
    other: { activateOnDeploy: true, spCost: 0 },
    ally: { kind: 'duration', duration: 1, trigger: 'SP_FULL' },
  });
  assert.equal(h.unit('member').skill.activations, 0);
  assert.equal(h.unit('other').skill.activations, 1);
  const { skill } = h.unit('ally');
  assert.equal(skill.active, false);
  assert.equal(skill.spTotal, 20);
  h.step();
  assert.ok(skill.active);
  assert.equal(skill.spSpent, 20);
  h.run(1.1);
  assert.equal(h.unit('ally').skill.active, false);
  checkInvariants(h.b);
});

test('Energy fills every charge once and the first normal cast earns its refund', () => {
  const h = field(1, 40, { member: { charges: 3, initSp: 25 } });
  const { skill } = h.unit('member');
  assert.equal(skill.spTotal, 60);
  assert.equal(skill.charges, 3);
  const expected = 40 + 20 * 0.18 * h.b.rng.clone()();
  assert.ok(skill.activate());
  h.b.addLayers('p1', ENERGY, 1);
  h.step();
  assert.ok(Math.abs(skill.spTotal - expected) < 1e-9);
  checkInvariants(h.b);
});

function cast(skill) {
  skill.setSpTotal(skill.spCost);
  assert.ok(skill.activate('test'));
}

test('Energy refunds a seeded fraction of one charge to members at two, everyone at three', () => {
  for (const [tier, layers, limit] of [
    [0, 10, 0],
    [1, 0, 0.1],
    [2, 40, 0.18],
    [2, 100, 0.3],
    [2, 200, 0.5],
    [2, 999, 1],
  ]) {
    const h = field(tier, layers);
    const rolls = h.b.rng.clone();
    for (const id of ['ally', 'member', 'other']) {
      const skill = h.unit(id).skill;
      const eligible = tier > 0 && (tier === 2 || id !== 'ally');
      cast(skill);
      const expected = eligible ? 20 * limit * rolls() : 0;
      assert.ok(Math.abs(skill.spTotal - expected) < 1e-9, id);
      assert.equal(h.b.rng.state(), rolls.state(), 'one roll per eligible skill end');
    }
    checkInvariants(h.b);
  }
});

test('Energy uses SP spent at activation and live layers at skill end despite cost changes', () => {
  for (const [start, end] of [
    [1, 2],
    [1, 0.5],
    [0.5, 1],
  ]) {
    const h = field(1, 39, { member: { kind: 'duration', duration: 1 } });
    const { skill } = h.unit('member');
    skill.spCostMul = start;
    cast(skill);
    assert.equal(skill.spTotal, 0);
    h.b.addLayers('p1', ENERGY, 1);
    skill.spCostMul = end;
    const expected = h.b.rng.clone()() * 20 * start * 0.18;
    h.run(1);
    assert.ok(Math.abs(skill.spTotal - expected) < 1e-9);
    assert.equal(h.unit('ally').skill.spTotal, 5, 'crossing 40 mid-battle grants no SP');
    checkInvariants(h.b);
  }
});

test('Energy refunds are independent of Energy Regeneration Rate', () => {
  const refunds = [0.5, 1, 2].map((rate) => {
    const h = field(1, 20, { member: { spType: 'time' } });
    const unit = h.unit('member');
    const base = unit.s.spRecovery;
    assert.ok(base > 0);
    h.b.addBuff(unit, { key: 'rate', mods: { spRecoveryMul: rate } });
    assert.equal(unit.s.spRecovery, base * rate);
    cast(unit.skill);
    checkInvariants(h.b);
    return unit.skill.spTotal;
  });
  assert.ok(refunds[0] > 0);
  assert.deepEqual(refunds, [refunds[0], refunds[0], refunds[0]]);
});

test('Energy respects the SP lock and cooldown', () => {
  const h = field(1, 39, { member: { kind: 'duration', duration: 1, endCooldown: 7 } });
  const { skill } = h.unit('member');
  cast(skill);
  h.run(1);
  assert.ok(skill.spTotal > 0);
  skill.gainSp(20, 'talent');
  assert.equal(skill.charges, 1);
  assert.equal(skill.activate(), false, 'a refund cannot bypass the cooldown');
  h.b.addBuff(h.unit('other'), { key: 'lock', flags: { noSp: true } });
  cast(h.unit('other').skill);
  assert.equal(h.unit('other').skill.spTotal, 0);
  checkInvariants(h.b);
});

test('Extra casts, withdrawn attacks and deaths never roll a refund or suppress the next normal refund', () => {
  const h = field(2, 10, { member: { kind: 'duration', duration: 1 }, other: { attack: {} } });
  const skill = h.unit('member').skill;
  const before = h.b.rng.state();
  for (const options of [{ free: true }, { extra: true }]) {
    assert.ok(skill.activate('bonus', options));
    h.run(1);
    assert.equal(skill.spTotal, 5);
    assert.equal(h.b.rng.state(), before);
  }
  cast(h.unit('other').skill);
  h.unit('other').skill.end('withdrawn');
  assert.equal(h.b.rng.state(), before);
  cast(skill);
  h.run(1);
  assert.ok(skill.spTotal > 0);
  cast(skill);
  h.b.retreat(h.unit('member'));
  assert.equal(skill.spTotal, 0);
  checkInvariants(h.b);
});

test('Energy uses the owner in a shared field, skipping carried-down operators and reserves', () => {
  const id = 'helper';
  const unit = { chessId: id, row: 10, col: 3 };
  const h = makeBattle({
    kind: 'unite',
    defs: { chess: { [id]: chessRec({ id, skill: { spCost: 20 } }) } },
    kits: { [id]: () => ({ skill: { kind: 'instant', trigger: 'NEVER' } }) },
    players: [
      {
        playerId: 'p1',
        bonds: bonds(2, 40),
        units: [
          { ...unit, uid: 1, carryState: { sp: 7 } },
          { ...unit, uid: 2, col: 4, carryState: { down: true } },
        ],
        commandReserves: [{ ...unit, uid: 3, col: 5, commandReserveFor: 1 }],
      },
      { playerId: 'p2', units: [{ ...unit, uid: 4 }], colOffset: 8 },
    ],
  });
  h.b.start();
  assert.deepEqual(
    [1, 2, 3, 4].map((uid) => h.unit(uid).skill.spTotal),
    [20, 0, 0, 0],
  );
  assert.deepEqual(
    [1, 2, 3, 4].map((uid) => h.unit(uid).skill.activations),
    [0, 0, 0, 0],
  );
  cast(h.unit(4).skill);
  assert.equal(h.unit(4).skill.spTotal, 0);
  cast(h.unit(1).skill);
  assert.ok(h.unit(1).skill.spTotal > 0);
  assert.deepEqual(h.b.errors, []);
  checkInvariants(h.b);
});
