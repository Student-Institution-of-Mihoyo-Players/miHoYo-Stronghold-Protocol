import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DATA, makeMatch, give, giveItem, chessOfTier } from '../match/harness.js';
import { FLEET } from '../../shared/starskiff.js';

function prep(rules) {
  const ids = chessOfTier(1, (c) => c.position === 'MELEE' && !c.tokens?.length).slice(0, 5);
  const chess = { ...DATA.chess };
  for (const id of ids) chess[id] = { ...chess[id], bonds: [FLEET] };
  const bond = JSON.parse(
    readFileSync(new URL('../../plugins/currency-protocol/modules/bonds/xianzhou-fleet/bond.json', import.meta.url)),
  ).entries.find((entry) => entry.id === FLEET).value;
  const h = makeMatch({
    rules,
    mode: 'solo',
    fake: true,
    data: { ...DATA, chess, bonds: { ...DATA.bonds, [FLEET]: bond } },
  });
  h.start().toPrep(1);
  const ps = h.ps('p_0');
  const add = (i) => give(h.m, ps, ids[i], 'board', [9, 3 + i]);
  for (let i = 0; i < 3; i++) add(i);
  return { ps, h, add };
}
test('dock capacity follows active tier and returns equipped items without occupying the board', () => {
  const { ps, h, add } = prep();
  assert.equal(ps.privateView().starskiff.cap, 3);
  assert.equal(ps.deployCount, 3);
  const items = Object.keys(DATA.items)
    .filter((id) => DATA.items[id].kind === 'passive' && !DATA.items[id].isGolden)
    .slice(0, 4)
    .map((id) => giveItem(h.m, ps, id));
  const equip = (i) => h.m.handle('p_0', { t: 'g.equip', targetUid: ps.starskiff.uid, itemUid: items[i].uid });
  for (let i = 0; i < 3; i++) assert.equal(equip(i).ok, true);
  assert.ok(!equip(3).ok);
  add(3);
  add(4);
  assert.equal(equip(3).ok, true);
  assert.deepEqual(
    ps.battleInput().starskiff.items,
    items.map((it) => it.id),
  );
  ps.board.delete('9,7');
  ps.recompute();
  assert.equal(ps.starskiff.items.length, 3);
  assert.equal(ps.find(items[3].uid).area, 'hand');
  ps.board.delete('9,6');
  ps.board.delete('9,5');
  ps.recompute();
  assert.equal(ps.starskiff, null);
  assert.ok(items.every((it) => ps.find(it.uid).area === 'hand'));
});
test('thirty-layer supply milestones pay once', () => {
  const { ps } = prep();
  const count = () => ps.hand.filter((it) => it?.kind === 'item').length;
  const before = count();
  ps.addLayers(FLEET, 29);
  assert.equal(count(), before);
  ps.addLayers(FLEET, 1);
  assert.equal(count(), before + 1);
  ps.addLayers(FLEET, 60);
  assert.equal(count(), before + 3);
  ps.recompute();
  assert.equal(count(), before + 3);
});

test('plus protects the free Morph during replacement and capacity loss', () => {
  const { ps, h, add } = prep({ morphPairing: 'plus' });
  const equip = (id, replaceUid) =>
    h.m.handle('p_0', { t: 'g.equip', targetUid: ps.starskiff.uid, itemUid: giveItem(h.m, ps, id).uid, replaceUid }).ok;
  const morph = 'chess_item_6_09_e_a';
  const gear = Object.keys(DATA.items)
    .filter((id) => DATA.items[id].kind === 'passive' && !DATA.items[id].isGolden && !DATA.items[id].canGiveBond)
    .slice(0, 6);
  assert.ok(equip(morph));
  assert.ok(!equip(morph));
  for (let i = 0; i < 3; i++) assert.ok(equip(gear[i]));
  const [free, old] = ps.starskiff.items;
  assert.ok(!equip(gear[3], free.uid));
  assert.ok(equip(gear[4], old.uid));
  add(3);
  add(4);
  assert.ok(equip(gear[5]));
  ps.board.delete('9,7');
  ps.recompute();
  assert.deepEqual(ps.battleInput().starskiff.items, [morph, gear[1], gear[2], gear[4]]);
});
