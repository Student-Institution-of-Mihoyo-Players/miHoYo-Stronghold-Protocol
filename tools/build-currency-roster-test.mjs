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
  千星商会: 'ten_thousand_stars',
  星核猎手: 'stellaron_hunters',
  小小巨人: 'little_giants',
  少女乐队: 'girls_band',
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
assert.equal(templates.length, 55);
const operators = templates.map((c) => {
  const id = c.id;
  const position = positions[c.profession.split('+')[0]];
  assert.ok(position, c.name);
  const bonds = c.bonds.map((name) => bondIds.get(name));
  const trait = (elite) => ({
    desc: c.traitDesc.replace(/\{([^}]+)\}/g, elite ? '' : '$1').replace(/\[([^\]]+)\]/g, elite ? '$1' : ''),
    dsl: { dsl: 1, meta: { on: [] } },
  });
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
    position,
    rarity: Math.min(6, c.cost + 1),
    as: 'chess',
    chess: { tier: c.cost, bonds },
    forms: {
      normal: {
        trait: trait(false),
        stats: { maxHp: hp, atk, def, bat: 1.2, blockCnt: position === 'MELEE' ? 2 : 0 },
        rangeGrid,
      },
      elite: {
        trait: trait(true),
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
        desc: '自动释放测试技能。',
        skillType: 'AUTO',
        spCost: 20,
        initSp: 0,
        default: true,
      },
    ],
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

const rosterDescriptions = {
  幻月游戏: '整备区成员也计入人数。【2名】每累计10层获得1资金。【3名】进入备战期时每名成员使本羁绊+1层。',
  星间旅人: '【2名】备战期结束时所有已激活羁绊各+2层。【3名】获得旅人标记，携带者额外触发一次备战期结束特质。',
  千星商会:
    '整备区成员也计入人数。【2名】每次角色精锐化获得1次免费刷新。主动刷新后有概率返还一次免费刷新，概率随层数提高。【3名】场上每名精锐使场上精锐攻击和生命提高，商会成员多获得50%加成。',
  星核猎手:
    '【2名】进入备战期获得1张悬赏。【3名】再获得1张，有概率为特殊悬赏。装备时消耗并从3个任务中选择1个。特殊悬赏完美作战时奖励基础装备或本局全队属性加成。',
  少女乐队:
    '仅上场恰好1名或4名时激活。【1名】进入备战期时，已激活的最高层羁绊+2层。【4名】战斗中将其他已激活羁绊临时补至乐队层数。',
};
const rosterItems = [
  ['mark', '旅人标记', '星间旅人达到3人时，携带者额外触发一次备战期结束特质。', 'trap_1124_acarm124'],
  [
    'invite',
    '羁绊聘请书',
    '装备时消耗，从携带者所属羁绊中免费招募1名不高于当前本数的角色，最多3选1。',
    'trap_1075_acarm075',
  ],
  ['bounty', '星核悬赏', '装备时消耗。选择一个战术特训加入下场战斗，完美作战时获得资金。', 'trap_1115_acarm115'],
  [
    'elite_bounty',
    '特殊悬赏',
    '装备时消耗。选择一名小首领加入下场战斗，完美作战时获得随机一阶装备、全队攻击力或生命值加成。',
    'trap_1142_acarm142',
  ],
].map(([key, name, desc, iconId]) => {
  const id = 'item_x_currency_roster_test_' + key;
  return {
    file: 'items',
    id,
    value: {
      effectId: id.replace('item_x_', 'effect_x_'),
      baseId: id,
      name,
      desc,
      descRaw: desc,
      iconId,
      itemType: 'EQUIP',
      tier: 1,
      price: 0,
      hideInShop: true,
      shopExcluded: true,
      isGolden: false,
      mergeable: false,
      kind: key === 'mark' ? 'equip' : 'consume_on_equip',
      buffs: [
        {
          key: 'env_gbuff_new_with_verify',
          countType: 'NONE',
          bb: { attack_speed: 0 },
          bbStr: { key: 'attr_common_global_buff' },
        },
      ],
    },
  };
});
const bondEntries = source.bonds
  .filter(({ name }) => !existingBonds.has(name))
  .map(({ name, thresholds, desc }) => ({
    file: 'bonds',
    id: bondIds.get(name),
    value: {
      name,
      desc: rosterDescriptions[name] ?? desc ?? '测试盟约；效果尚在设计。',
      thresholds,
      activeCount: thresholds[0],
      countMode: ['幻月游戏', '千星商会'].includes(name) ? 'BOARD_AND_DECK' : 'BOARD',
      isCore: false,
      weight: 0,
    },
  }));
assert.deepEqual(new Set(bondEntries.map((entry) => entry.value.name)), new Set(Object.keys(newSlugs)));
write('bonds.json', {
  records: 1,
  entries: [
    ...bondEntries,
    ...rosterItems.map(({ value: v }) => ({
      file: 'effects',
      id: v.effectId,
      value: { name: v.name, desc: v.desc, buffs: [], params: {} },
    })),
    ...rosterItems,
  ],
});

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
const descriptionPatches = Object.entries({
  countMode: 'BOARD_AND_DECK',
  countsHand: true,
  desc: '整备区成员也计入人数。【3名】获得时特质额外触发一次，每50层获得一张羁绊聘请书。',
}).map(([key, value]) => ({ op: 'set', file: 'bonds', id: bondIds.get('黄金大饭店'), path: [key], value }));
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
for (const name of ['幻月游戏', '星间旅人']) {
  const fields = { desc: rosterDescriptions[name] };
  if (name === '幻月游戏') Object.assign(fields, { countMode: 'BOARD_AND_DECK', countsHand: true });
  for (const [key, value] of Object.entries(fields))
    descriptionPatches.push({ op: 'set', file: 'bonds', id: bondIds.get(name), path: [key], value });
}
const gardenDescription = existingBondDescriptions.get('奇兽花园');
assert.match(gardenDescription, /【6名】/);
descriptionPatches.push({
  op: 'set',
  file: 'bonds',
  id: bondIds.get('奇兽花园'),
  path: ['desc'],
  value: gardenDescription.replace('【6名】', '【5名】') + '激活后购买队员+2层。5人时领取商店随机刷出的奇美拉也+2层。',
});
write('hide-original.json', { patch: 1, ops: [...hide, ...fixedGrants, ...thresholds, ...descriptionPatches] });
console.log(
  `Built ${operators.length} operators, ${bondEntries.length} test bonds, ${hide.length} original roster hides, ${fixedGrants.length} fixed grant redirects, ${thresholds.length / 2} threshold updates.`,
);
