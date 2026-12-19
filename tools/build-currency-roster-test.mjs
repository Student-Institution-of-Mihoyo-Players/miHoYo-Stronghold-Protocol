// Build the disposable roster test plugin from the reviewed workbook extract.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plugin = path.join(root, 'plugins/currency-roster-test');
const source = JSON.parse(readFileSync(path.join(plugin, 'roster.json'), 'utf8'));
const existingManifest = JSON.parse(readFileSync(path.join(root, 'plugins/currency-protocol/plugin.json'), 'utf8'));
const existingBonds = new Map();
const existingBondDescriptions = new Map();
for (const file of existingManifest.data) {
  const doc = JSON.parse(readFileSync(path.join(root, 'plugins/currency-protocol', file), 'utf8'));
  for (const entry of doc.entries ?? [])
    if (entry.file === 'bonds') {
      existingBonds.set(entry.value.name, entry.id);
      existingBondDescriptions.set(entry.value.name, entry.value.desc);
    }
}

const newSlugs = {
  仙舟舰队: 'xianzhou_fleet',
  星间旅人: 'stellar_travelers',
  千星商会: 'ten_thousand_stars',
  星核猎手: 'stellaron_hunters',
  小小巨人: 'little_giants',
  少女乐队: 'girls_band',
  击破: 'break',
};
const bondIds = new Map(
  source.bonds.map(({ name }) => [name, existingBonds.get(name) ?? `bond_x_currency_roster_test_${newSlugs[name]}`]),
);
assert.equal(source.characters.length, 60);
assert.equal(source.bonds.length, 23);
assert.equal(new Set(source.characters.map((c) => c.name)).size, 60);
assert.equal(new Set(source.characters.map((c) => c.id)).size, 60);
for (const c of source.characters) assert.match(c.id, /^\d{3}$/, `${c.name} needs a stable roster ID`);
assert.equal(new Set(bondIds.values()).size, 23);
assert.deepEqual(
  [1, 2, 3, 4, 5].map((cost) => source.characters.filter((c) => c.cost === cost).length),
  [13, 13, 12, 12, 10],
);
for (const cost of [1, 2, 3, 4, 5])
  assert.deepEqual(
    new Set(source.characters.filter((c) => c.cost === cost).map((c) => c.template)),
    new Set([1, 2, 3]),
  );
for (const bond of source.bonds) {
  assert.ok(bondIds.get(bond.name));
  assert.deepEqual(
    source.characters
      .filter((c) => c.bonds.includes(bond.name))
      .map((c) => c.name)
      .sort(),
    [...bond.members].sort(),
    bond.name,
  );
  assert.deepEqual(
    new Set(bond.members.map((name) => source.characters.find((c) => c.name === name).template)),
    new Set([1, 2, 3]),
  );
  for (const cost of [1, 2, 3, 4, 5]) {
    const pair = source.characters.filter((c) => c.cost === cost && c.bonds.includes(bond.name));
    if (pair.length === 2) assert.notEqual(pair[0].template, pair[1].template, `${bond.name} cost ${cost}`);
  }
}

const jobs = {
  先锋: ['PIONEER', 'charger', 'MELEE'],
  近卫: ['WARRIOR', 'centurion', 'MELEE'],
  重装: ['TANK', 'unyield', 'MELEE'],
  狙击: ['SNIPER', 'fastshot', 'RANGED'],
  术士: ['CASTER', 'mystic', 'RANGED'],
  医疗: ['MEDIC', 'wandermedic', 'RANGED'],
  辅助: ['SUPPORT', 'blessing', 'RANGED'],
  特种: ['SPECIAL', 'executor', 'MELEE'],
};
const text = {
  1: '<休整期结束时>所属的已激活盟约层数+1。',
  2: '<获得时>所属的盟约层数+1。',
  3: '<释放技能时>所属的已激活盟约层数+1。',
};
const check = process.argv.includes('--check');
const write = (name, doc) => {
  const file = path.join(plugin, 'data', name);
  const expected = `${JSON.stringify(doc, null, 2)}\n`;
  if (check) assert.equal(readFileSync(file, 'utf8'), expected, `${name} is stale; rebuild the roster`);
  else writeFileSync(file, expected);
};

// Keep the full workbook above for membership checks. Standalone kits own both
// forms and must never receive a second shop entry or a placeholder reward.
const templates = source.characters.filter((c) => !c.standalonePlugin);
assert.equal(templates.length, 58);
const operators = templates.map((c) => {
  const id = c.id;
  const [profession, subProfessionId, position] = jobs[c.profession.split('+')[0]] ?? [];
  assert.ok(profession, c.name);
  const bonds = c.bonds.map((name) => bondIds.get(name));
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
  return {
    op: 1,
    charId: `char_x_currency_roster_test_${id}`,
    name: c.name,
    profession,
    subProfessionId,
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
  };
});
write('operator.json', operators);

const bondEntries = source.bonds
  .filter(({ name }) => !existingBonds.has(name))
  .map(({ name, thresholds, desc }) => ({
    file: 'bonds',
    id: bondIds.get(name),
    value: {
      name,
      desc: desc ?? '测试盟约；效果尚在设计。',
      thresholds,
      activeCount: thresholds[0],
      countMode: 'BOARD',
      isCore: false,
      weight: 0,
    },
  }));
assert.deepEqual(new Set(bondEntries.map((entry) => entry.value.name)), new Set(Object.keys(newSlugs)));
write('bonds.json', { records: 1, entries: bondEntries });

const chess = JSON.parse(readFileSync(path.join(root, 'data/versions/act3autochess-v3_1/chess.json'), 'utf8'));
const hide = Object.entries(chess)
  .filter(([id, c]) => id.startsWith('chess_char_') && c.visible)
  .map(([id]) => ({ op: 'set', file: 'chess', id, path: ['visible'], value: false }));
assert.equal(hide.length, 282);
// A few official strategy and choice rewards name an exact old chess ID instead of drawing from the shop.
// Replace those fixed grants with test pieces of the same cost so this room does not award old roster members.
const replacements = new Map();
const nextByTier = new Map();
const fixedGrants = [];
for (const file of ['bands', 'choices', 'effects']) {
  const table = JSON.parse(readFileSync(path.join(root, `data/versions/act3autochess-v3_1/${file}.json`), 'utf8'));
  const visit = (value, path = []) => {
    if (typeof value === 'string' && /^chess_char_.*_a$/.test(value) && chess[value]) {
      if (!replacements.has(value)) {
        const tier = chess[value].tier;
        const candidates = operators
          .filter((op) => op.chess.tier === tier)
          .sort((a, b) => a.charId.localeCompare(b.charId));
        const index = nextByTier.get(tier) ?? 0;
        assert.ok(index < candidates.length, value);
        replacements.set(value, candidates[index].charId.replace(/^char_x_/, 'chess_x_') + '_a');
        nextByTier.set(tier, index + 1);
      }
      fixedGrants.push({ op: 'set', file, path, value: replacements.get(value) });
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value))
        visit(child, [...path, Array.isArray(value) ? Number(key) : key]);
    }
  };
  visit(table);
}
const thresholds = source.bonds
  .filter(({ name }) => existingBonds.has(name))
  .flatMap(({ name, thresholds }) => [
    { op: 'set', file: 'bonds', id: bondIds.get(name), path: ['thresholds'], value: thresholds },
    { op: 'set', file: 'bonds', id: bondIds.get(name), path: ['activeCount'], value: thresholds[0] },
  ]);
// These strategies still grant a piece, but their original descriptions promised abilities of the replaced characters.
const descriptionPatches = [];
for (const [id, title] of [
  ['band_mech', '暴躁铁皮'],
  ['band_pith', '优等生'],
]) {
  for (const field of ['desc', 'descRaw']) {
    const value =
      field === 'descRaw'
        ? `【${title}】\n<@autochess.dgreen>被动效果</>：第1回合获得1名同费用测试干员。`
        : `【${title}】\n被动效果：第1回合获得1名同费用测试干员。`;
    descriptionPatches.push({ op: 'set', file: 'bands', path: [id, field], value });
    descriptionPatches.push({ op: 'set', file: 'bands', path: [id, 'skills', 0, field], value });
  }
}
const gardenDescription = existingBondDescriptions.get('奇兽花园');
assert.match(gardenDescription, /【6名】/);
descriptionPatches.push({
  op: 'set',
  file: 'bonds',
  id: bondIds.get('奇兽花园'),
  path: ['desc'],
  value: gardenDescription.replace('【6名】', '【5名】'),
});
write('hide-original.json', { patch: 1, ops: [...hide, ...fixedGrants, ...thresholds, ...descriptionPatches] });
console.log(
  `Built ${operators.length} operators, ${bondEntries.length} test bonds, ${hide.length} original roster hides, ${fixedGrants.length} fixed grant redirects, ${thresholds.length / 2} threshold updates.`,
);
