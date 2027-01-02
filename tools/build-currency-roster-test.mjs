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

assert.equal(source.characters.length, 60);
assert.equal(source.bonds.length, 23);
assert.equal(new Set(source.characters.map((c) => c.name)).size, 60);
assert.equal(new Set(source.characters.map((c) => c.id)).size, 60);
for (const c of source.characters) assert.match(c.id, /^\d{3}$/, `${c.name} needs a stable roster ID`);
assert.equal(new Set(source.bonds.map(({ name }) => existingBonds.get(name))).size, 23);
assert.deepEqual(
  [1, 2, 3, 4, 5].map((cost) => source.characters.filter((c) => c.cost === cost).length),
  [13, 13, 13, 11, 10],
);
for (const cost of [1, 2, 3, 4, 5])
  assert.deepEqual(
    new Set(source.characters.filter((c) => c.cost === cost).map((c) => c.template)),
    new Set([1, 2, 3]),
  );
for (const bond of source.bonds) {
  assert.ok(existingBonds.get(bond.name));
  assert.deepEqual(
    source.characters
      .filter((c) => c.bonds.includes(bond.name))
      .map((c) => c.name)
      .sort(),
    [...bond.members].sort(),
    bond.name,
  );
  // 反击 is retired and has no members left, so it cannot cover all three templates.
  assert.equal(
    new Set(bond.members.map((name) => source.characters.find((c) => c.name === name).template)).size,
    Math.min(3, bond.members.length),
    bond.name,
  );
  for (const cost of [1, 2, 3, 4, 5]) {
    const pair = source.characters.filter((c) => c.cost === cost && c.bonds.includes(bond.name));
    if (pair.length === 2) assert.notEqual(pair[0].template, pair[1].template, `${bond.name} cost ${cost}`);
  }
}

const check = process.argv.includes('--check');
const write = (name, doc) => {
  const file = path.join(plugin, 'data', name);
  const expected = `${JSON.stringify(doc, null, 2)}\n`;
  if (check) assert.equal(readFileSync(file, 'utf8'), expected, `${name} is stale; rebuild the roster`);
  else writeFileSync(file, expected);
};

assert.ok(source.characters.every((c) => c.standalonePlugin));
const manifest = JSON.parse(readFileSync(path.join(plugin, 'plugin.json'), 'utf8'));
// Preserve the last placeholder roster's seven fixed rewards across the migration.
const rewards = new Map([
  ['chess_char_5_22_a', 'hsr-clara'],
  ['chess_char_3_23_a', 'hsr-xueyi'],
  ['chess_char_3_11_a', 'hsr-jade'],
  ['chess_char_1_03_a', 'hsr-phainon'],
  ['chess_char_3_10_a', 'hsr-ashveil'],
  ['chess_char_1_04_a', 'hsr-aha'],
  ['chess_char_4_12_a', 'hsr-pom-pom-king'],
]);
const chess = JSON.parse(readFileSync(path.join(root, 'data/versions/act3autochess-v3_1/chess.json'), 'utf8'));
const hide = Object.entries(chess)
  .filter(([id, c]) => id.startsWith('chess_char_') && c.visible)
  .map(([id]) => ({ op: 'set', file: 'chess', id, path: ['visible'], value: false }));
assert.equal(hide.length, 282);
// A few official strategy and choice rewards name an exact old chess ID instead of drawing from the shop.
const fixedGrants = [];
for (const file of ['bands', 'choices', 'effects']) {
  const table = JSON.parse(readFileSync(path.join(root, `data/versions/act3autochess-v3_1/${file}.json`), 'utf8'));
  const visit = (value, path = []) => {
    if (typeof value === 'string' && /^chess_char_.*_a$/.test(value) && chess[value]) {
      const id = rewards.get(value);
      assert.ok(id && manifest.requires[id], value);
      const reward = `chess_x_${id.replaceAll('-', '_')}_one_a`;
      fixedGrants.push({ op: 'set', file, path, value: reward });
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value))
        visit(child, [...path, Array.isArray(value) ? Number(key) : key]);
    }
  };
  visit(table);
}
const thresholds = source.bonds.flatMap(({ name, thresholds }) => [
  { op: 'set', file: 'bonds', id: existingBonds.get(name), path: ['thresholds'], value: thresholds },
  { op: 'set', file: 'bonds', id: existingBonds.get(name), path: ['activeCount'], value: thresholds[0] },
]);
// These strategies still grant a piece, but their original descriptions promised abilities of the replaced characters.
const descriptionPatches = [];
for (const [id, title, cost] of [
  ['band_mech', '暴躁铁皮', '同费用'],
  ['band_pith', '优等生', ''], // tier 3: replaced by Xueyi
]) {
  for (const field of ['desc', 'descRaw']) {
    const value =
      field === 'descRaw'
        ? `【${title}】\n<@autochess.dgreen>被动效果</>：第1回合获得1名${cost}测试干员。`
        : `【${title}】\n被动效果：第1回合获得1名${cost}测试干员。`;
    descriptionPatches.push({ op: 'set', file: 'bands', path: [id, field], value });
    descriptionPatches.push({ op: 'set', file: 'bands', path: [id, 'skills', 0, field], value });
  }
}
const gardenDescription = existingBondDescriptions.get('奇兽花园');
assert.match(gardenDescription, /【6名】/);
descriptionPatches.push({
  op: 'set',
  file: 'bonds',
  id: existingBonds.get('奇兽花园'),
  path: ['desc'],
  value: gardenDescription.replace('【6名】', '【5名】'),
});
write('hide-original.json', { patch: 1, ops: [...hide, ...fixedGrants, ...thresholds, ...descriptionPatches] });
console.log(
  `Verified ${source.characters.length} standalone characters, ${hide.length} original roster hides, ${fixedGrants.length} fixed grant redirects, ${thresholds.length / 2} threshold updates.`,
);
