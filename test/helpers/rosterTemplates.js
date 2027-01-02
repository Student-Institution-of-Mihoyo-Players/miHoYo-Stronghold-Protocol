// Keep the former placeholder DSL and combat profiles isolated from the standalone shop.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT as root } from '../../server/data.js';
import { fixture } from './contentFixtures.js';
import { buildContentSet } from '../../server/plugins/contentSet.js';

const plugin = path.join(root, 'plugins/currency-roster-test');
const source = JSON.parse(readFileSync(path.join(plugin, 'roster.json'), 'utf8'));
const existingManifest = JSON.parse(readFileSync(path.join(root, 'plugins/currency-protocol/plugin.json'), 'utf8'));
const existingBonds = new Map();
for (const file of existingManifest.data) {
  const doc = JSON.parse(readFileSync(path.join(root, 'plugins/currency-protocol', file), 'utf8'));
  for (const entry of doc.entries ?? [])
    if (entry.file === 'bonds') {
      existingBonds.set(entry.value.name, entry.id);
    }
}
const positions = {
  先锋: 'MELEE',
  近卫: 'MELEE',
  重装: 'MELEE',
  狙击: 'RANGED',
  术士: 'RANGED',
  医疗: 'RANGED',
  辅助: 'RANGED',
  特种: 'MELEE',
};
const text = {
  1: '<休整期结束时>所属的已激活盟约层数+1。',
  2: '<获得时>所属的盟约层数+1。',
  3: '<释放技能时>所属的已激活盟约层数+1。',
};

const templates = source.characters.filter((c) =>
  ['002', '004', '005', '007', '008', '009', '010', '021'].includes(c.id),
);
export const operators = templates.map((c) => {
  const id = c.id;
  const position = positions[c.profession.split('+')[0]];
  assert.ok(position, c.name);
  const bonds = c.bonds.map((name) => existingBonds.get(name));
  const traitDsl =
    c.template === 1
      ? {
          dsl: 1,
          meta: {
            on: bonds.map((bond) => ({
              when: 'prepEnd',
              if: { bondActive: bond },
              do: [{ layers: { bond, amount: 1 } }],
            })),
          },
        }
      : c.template === 2
        ? { dsl: 1, meta: { on: [{ when: 'gain', do: bonds.map((bond) => ({ layers: { bond, amount: 1 } })) }] } }
        : { dsl: 1, talents: [{ when: 'skillStart', do: [{ layers: { bond: 'selfActive', amount: 1 } }] }] };
  const hp = 1600 + c.cost * 250;
  const atk = 180 + c.cost * 50;
  const def = 150 + c.cost * 30;
  const rangeGrid =
    position === 'RANGED'
      ? [
          [0, 0],
          [0, 1],
          [0, 2],
          [1, 0],
          [-1, 0],
        ]
      : [
          [0, 0],
          [0, 1],
          [1, 0],
          [-1, 0],
        ];
  const charId = `char_x_currency_roster_test_${id}`;
  return {
    op: 1,
    charId,
    // Shown in game, so nobody mistakes the shared test kit for the real character.
    name: `${c.name}[未实现]`,
    position,
    rarity: Math.min(6, c.cost + 1),
    as: 'chess',
    chess: { tier: c.cost, bonds },
    forms: {
      normal: {
        stats: { maxHp: hp, atk, def, bat: 1.2, blockCnt: position === 'MELEE' ? 2 : 0 },
        rangeGrid,
      },
      elite: {
        stats: {
          maxHp: Math.round(hp * 1.6),
          atk: Math.round(atk * 1.6),
          def: Math.round(def * 1.6),
          bat: 1.2,
          blockCnt: position === 'MELEE' ? 2 : 0,
        },
        rangeGrid,
      },
    },
    skills: [
      {
        skillId: `skx_currency_roster_test_${id}_1`,
        name: '测试技能',
        desc: '触发测试特质。',
        skillType: 'AUTO',
        spCost: 20,
        initSp: 0,
        default: true,
      },
    ],
    trait: {
      desc: c.traitDesc ?? text[c.template],
      dsl: traitDsl,
    },
    kit: {
      dsl: {
        dsl: 1,
        pluginId: 'currency-roster-test',
        skill: { kind: 'instant', spCost: 20, initSp: 0, trigger: 'SP_FULL', on: { start: [] } },
      },
    },

    art: { ref: 'char_140_whitew' },
    fx: { unit: 'char_140_whitew' },
  };
});

export function templateRoster(t) {
  const f = fixture(t);
  const { assets: _assets, ...protocol } = existingManifest;
  protocol.permissions = protocol.permissions.filter((p) => p !== 'assets.add');
  f.put(
    'currency-protocol',
    protocol,
    Object.fromEntries(
      [...protocol.data, ...Object.values(protocol.i18n ?? {})].map((file) => [
        file,
        readFileSync(path.join(root, 'plugins/currency-protocol', file), 'utf8'),
      ]),
    ),
  );
  const manifest = JSON.parse(readFileSync(path.join(plugin, 'plugin.json'), 'utf8'));
  f.put(
    'currency-roster-test',
    {
      ...manifest,
      requires: { 'currency-protocol': manifest.requires['currency-protocol'] },
      permissions: ['data.add', 'data.patch', 'dsl'],
      operators: ['operators.json'],
      data: undefined,
      i18n: undefined,
    },
    { 'operators.json': operators },
  );
  const set = buildContentSet({
    registry: f.registry,
    ids: ['currency-protocol', 'currency-roster-test'],
    version: 'act3autochess@V3_1',
  });
  assert.deepEqual(set.problems, []);
  return set;
}
