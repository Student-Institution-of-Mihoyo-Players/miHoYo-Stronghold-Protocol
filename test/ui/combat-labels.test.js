import test from 'node:test';
import assert from 'node:assert/strict';
import { filterRoster } from '../../public/js/ui/loadoutModel.js';
import { combatLabel, placementLabel } from '../../public/js/ui/combatLabels.js';
import { setLang } from '../../shared/i18n.js';

setLang('zh');
const original = { profession: 'CASTER', subProfessionName: '中坚术师', attackKind: 'ranged', dmgType: 'arts' };
const melee = { ...original, basicCombat: {}, attackKind: 'melee', position: 'MELEE', canHitFly: false };
const ranged = { ...melee, attackKind: 'ranged', canHitFly: true, dmgType: 'phys' };
const medic = { ...melee, attackKind: 'heal', dmgType: 'heal', position: 'RANGED' };
const passive = { ...ranged, attackKind: 'none', basicCombat: { noAttack: true } };
const roster = [original, melee, ranged, medic, passive];

test('mixed roster keeps legacy class and branch search exclusive to original units', () => {
  for (const f of [{ prof: 'CASTER' }, { query: '中坚术师' }]) assert.deepEqual(filterRoster(roster, f), [original]);
  assert.deepEqual(filterRoster(roster, { attack: 'melee', damage: 'arts' }), [melee]);
  assert.deepEqual(filterRoster(roster, { attack: 'ranged', damage: 'phys' }), [ranged]);
  assert.deepEqual(filterRoster(roster, { attack: 'heal' }), [medic]);
  assert.deepEqual(filterRoster(roster, { query: '治疗' }), [medic]);
  assert.deepEqual(filterRoster(roster, {}), roster);
});

test('attack mode, placement and air targeting are independent', () => {
  assert.equal(combatLabel(ranged), '远程 · 物理');
  assert.equal(placementLabel(ranged), '仅地面 · 可对空');
  assert.equal(placementLabel(melee), '仅地面 · 不可对空');
  assert.equal(combatLabel(medic), '远程 · 治疗');
  const flagged = { ...ranged, basicCombat: { noAttack: true } };
  assert.deepEqual(filterRoster([flagged, ranged], { attack: 'none' }), [flagged]);
  assert.equal(combatLabel(passive), '不攻击');
  assert.deepEqual(filterRoster([passive], { damage: 'phys' }), []);
  assert.equal(placementLabel(medic), '地面 / 高台');
});

test('loadout switches filter controls with the roster and clears incompatible choices', async () => {
  const { Filters } = await import('../../public/js/screens/loadout.js');
  let filters = { prof: 'CASTER' };
  function draw(rows) {
    const result = [];
    function walk(n) {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!n?.props) return;
      result.push(n);
      walk(n.props.children);
    }
    walk(
      Filters({
        roster: rows,
        filters,
        onFilters: (f) => {
          filters = f;
        },
        bonds: [],
      }),
    );
    return result;
  }
  const hasLegacy = (rows) => draw(rows).some((n) => n.type?.name === 'ProfFilter');
  assert.ok(hasLegacy([original]));
  assert.ok(hasLegacy(roster));
  assert.ok(!hasLegacy([melee]));
  const group = (rows, label) => draw(rows).find((n) => n.props['aria-label'] === label);
  assert.ok(!group([original], '攻击方式'));
  function click(label, index) {
    const buttons = group(roster, label)
      .props.children.flat(Infinity)
      .filter((n) => n?.type === 'button');
    buttons[index].props.onClick();
  }
  click('攻击方式', 3);
  assert.deepEqual(filterRoster(roster, filters), [medic]);
  click('伤害类型', 1);
  assert.deepEqual(filterRoster(roster, filters), [ranged]);
  click('攻击方式', 4);
  assert.deepEqual(filterRoster(roster, filters), [passive]);
  click('伤害类型', 2);
  assert.deepEqual(filterRoster(roster, filters), [melee]);
  click('攻击方式', 4);
  click('攻击方式', 4);
  assert.deepEqual(filterRoster(roster, filters), roster);
});
