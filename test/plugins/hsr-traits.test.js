// Shared pieces of character traits (server/sim/content/hsr/traits.js): capped layers, shared equipment, and the
// notices for energy lost to a running skill and for a train that has passed.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DataSource } from '../../server/sim/simdata.js';
import { giveSp } from '../../server/sim/content/kits/shared/tier1.js';
import { itemGrants, lendItemEffects } from '../../server/sim/content/items/battle.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { makeBattle } from '../helpers/battleHarness.js';
import { composed } from '../helpers/currencyRoster.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const piece = (id) => `chess_x_currency_roster_test_${id}_a`;

function field(t, ids, bonds, items = {}) {
  const h = makeBattle({
    data: new DataSource(composed(t).data),
    autoFinish: false,
    units: ids.map((id, i) => ({ uid: i + 1, chessId: piece(id), row: 10, col: i + 1, items: items[i + 1] })),
    bonds,
  });
  h.step();
  for (const ally of h.allies()) ally.atkCd = 999;
  return { h, b: h.b };
}

test('traitLayers feeds active bonds up to the cap, which counts per bond, unit and key', (t) => {
  const { h, b } = field(t, ['055', '055']);
  const [unit, other] = [h.unit(1), h.unit(2)];
  const bonds = b.getPlayer(unit.ownerId).bonds;
  const [first, second] = unit.def.bonds;
  bonds[first] = { ...bonds[first], active: true, layers: 0 };
  if (second) bonds[second] = { ...bonds[second], active: false, layers: 0 };
  const args = { id: 'plugin:x', gain: 3, cap: 4 };
  assert.equal(b.traitLayers(unit, args), 3);
  assert.equal(b.traitLayers(unit, args), 1);
  assert.equal(b.traitLayers(unit, args), 0);
  assert.equal(b.traitLayers(unit, { ...args, key: 'other' }), 3);
  assert.equal(b.traitLayers(other, args), 3);
  assert.equal(bonds[first].layers, 10);
  if (second) assert.equal(bonds[second].layers, 0);
});

test('extra layers do not use the cap up, and hsrLayerCap buffs raise it while they stand', (t) => {
  const { h, b } = field(t, ['055']);
  const unit = h.unit(1);
  const [bond] = unit.def.bonds;
  for (const id of unit.def.bonds) b.getPlayer(unit.ownerId).bonds[id] = { active: id === bond, tier: 1, layers: 0 };
  b.on('layerGain', (ctx) => ctx.source === unit && (ctx.n += 2));
  const args = { id: 'plugin:x', gain: 2, cap: 4 };
  assert.deepEqual(
    [1, 2, 3].map(() => b.traitLayers(unit, args)),
    [4, 4, 0],
  );
  for (const key of ['a', 'b']) b.addBuff(unit, { key, duration: Infinity, data: { hsrLayerCap: 1 } });
  assert.deepEqual(
    [1, 2].map(() => b.traitLayers(unit, args)),
    [4, 0],
  );
  b.addBuff(unit, { key: 'c', duration: Infinity, data: { hsrLayerCap: 7 } });
  b.removeBuff(unit, 'c');
  assert.equal(b.traitLayers(unit, args), 0);
});

test('shareItem gives the effects of an item without a slot and survives a timed loan of the same item', (t) => {
  const { h, b } = field(t, ['055', '055']);
  const [holder, other] = [h.unit(1), h.unit(2)];
  const data = b.data?.items ?? composed(t).data.items;
  const id = Object.keys(data).find(
    (key) => data[key].itemType === 'EQUIP' && key.endsWith('_a') && JSON.stringify(data[key]).includes('"atk"'),
  );
  const before = holder.s.atk;
  const undo = b.shareItem(holder, id);
  assert.ok(holder.s.atk > before);
  assert.deepEqual(holder.items ?? [], []);
  other.items = [id];
  lendItemEffects(b, other, holder, { duration: 0.2 });
  h.step(15);
  assert.equal(itemGrants(b, holder).length, 1);
  undo();
  undo();
  assert.equal(holder.s.atk, before);
  assert.equal(b.shareItem(holder, 'no_such_item'), null);
  assert.deepEqual(b.errors, []);
});

test('spBlocked reports energy that a running timed skill turns away', (t) => {
  const { h, b } = field(t, ['055']);
  const { skill } = h.unit(1);
  const seen = [];
  b.on('spBlocked', ({ unit, amount, reason }) => seen.push([unit.uid, amount, reason]));
  skill.gainSp(1, 'talent');
  assert.deepEqual(seen, []);
  skill.active = true;
  Object.defineProperty(skill, 'isTimed', { value: true });
  assert.equal(skill.gainSp(5, 'talent'), 0);
  assert.deepEqual(seen, [[1, 5, 'talent']]);
  assert.equal(giveSp(h.unit(1), 4), 0, 'the helper of the kits reports it too');
  assert.deepEqual(seen[1], [1, 4, 'talent']);
  b.addBuff(h.unit(1), { key: 'sealed', flags: { noSp: true } });
  assert.equal(skill.gainSp(5, 'talent'), 0);
  assert.equal(seen.length, 2, 'nothing is turned away while SP recovery is prohibited');
});

test('bondsOf includes bonds from equipment', (t) => {
  const { h, b } = field(t, ['055']);
  const unit = h.unit(1);
  assert.deepEqual(b.bondsOf(unit), unit.def.bonds);
  const { data } = composed(t);
  setGameData(data);
  t.after(() => setGameData(null));
  const { items } = data;
  const morph = Object.keys(items).find((key) => items[key].canGiveBond && key.endsWith('_a'));
  const other = Object.keys(items).find(
    (key) => items[key].giveBondId && !unit.def.bonds.includes(items[key].giveBondId),
  );
  unit.items = [morph, other];
  assert.deepEqual(b.bondsOf(unit), [...unit.def.bonds, items[other].giveBondId]);
});
