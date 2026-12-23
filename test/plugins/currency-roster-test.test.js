import { packPlugin } from '../../server/plugins/pack.js';
import { createPluginRegistry } from '../../server/plugins/registry.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../../server/data.js';
import { fixture } from '../helpers/contentFixtures.js';
import { buildContentSet, contentSetFiles } from '../../server/plugins/contentSet.js';
import { GameData } from '../../server/match/gamedata.js';
import { computeBonds } from '../../server/match/bondsMeta.js';
import { makeMatch, DATA } from '../match/harness.js';
import { officialModeId } from '../../shared/versions.js';
import { installOperatorTraits } from '../../public/js/battle/operatorTraits.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { canPlace, positionClass } from '../../server/match/board.js';
import { deploymentForAttack } from '../../shared/plugins/hsrCombat.js';
import { resolveProfile } from '../../server/sim/professions.js';
import { DataSource } from '../../server/sim/simdata.js';
import { makeBattle, chessRec } from '../helpers/battleHarness.js';
import { resolveTestChessId, testChessOptionLabel, testChessOptions } from '../../public/js/ui/testContentIds.js';
import { createDataStore } from '../../public/js/data.js';
import { formatBondEffect, parseRichText, richTextPlain } from '../../public/js/ui/richText.js';
import { fillShowTags } from '../../public/js/ui/showTags.js';

const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/currency-roster-test/roster.json'), 'utf8'));

test('HSR attack kind takes precedence over legacy deployment metadata', () => {
  assert.equal(deploymentForAttack('ranged', 'MELEE'), 'RANGED');
  assert.equal(deploymentForAttack('heal', 'MELEE'), 'RANGED');
  assert.equal(deploymentForAttack('melee', 'RANGED'), 'MELEE');
  assert.equal(deploymentForAttack('none', 'MELEE'), 'MELEE');
});

test('generated roster files match the source without rewriting them', () => {
  assert.match(
    execFileSync(process.execPath, ['tools/build-currency-roster-test.mjs', '--check'], {
      cwd: ROOT,
      encoding: 'utf8',
    }),
    /Built 55 operators/,
  );
});

function composed(t, extraIds = [], withOverlay = false) {
  const f = fixture(t);
  const ids = ['currency-protocol', 'currency-roster-test', ...extraIds];
  let hasScript = false;
  for (const id of ids) {
    const dir = path.join(ROOT, 'plugins', id);
    const { assets: _assets, ...manifest } = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
    if (manifest.class === 'script') hasScript = true;
    manifest.permissions = manifest.permissions.filter((permission) => permission !== 'assets.add');
    const files = [
      ...(manifest.data ?? []),
      ...(manifest.operators ?? []),
      ...Object.values(manifest.i18n ?? {}),
      ...Object.values(manifest.entry ?? {}),
    ];
    const pluginDir = f.put(
      id,
      manifest,
      Object.fromEntries(files.map((file) => [file, fs.readFileSync(path.join(dir, file), 'utf8')])),
    );
    if (withOverlay && manifest.class === 'script') assert.ok(packPlugin(pluginDir).wrote);
  }
  // Data-only composition omits the translation files needed by the locale test.
  const registry = withOverlay
    ? createPluginRegistry(
        {
          publicDir: path.join(f.dir, 'public'),
          packsDir: path.join(f.dir, 'packs'),
          pluginsDir: path.join(f.dir, 'plugins'),
          dataDir: path.join(ROOT, 'data'),
        },
        { scriptMode: 'sandbox', scriptHost: '127.0.0.1' },
      )
    : f.registry;
  const set = buildContentSet({
    registry,
    ids,
    version: 'act3autochess@V3_1',
    checkDataOnly: hasScript && !withOverlay,
  });
  assert.deepEqual(set.problems, []);
  return set;
}

test('the design roster is the only visible shop roster in its test version', (t) => {
  const { data } = composed(t);
  const gd = new GameData(data);
  const visible = gd.visibleChess.map((id) => gd.chess(id));
  const consoleOptions = testChessOptions(data.chess);
  assert.equal(visible.length, 55);
  assert.equal(consoleOptions.length, 110);
  const source = new DataSource(data);
  for (const rec of Object.values(data.chess).filter((c) => c.charId?.startsWith('char_x_currency_roster_test_'))) {
    const def = source.getChess(rec.chessId);
    const profile = resolveProfile(def);
    const groundOnly =
      ['三月七·存护', '砂金', '刻律德菈'].includes(rec.name) || (def.attackKind === 'melee' && rec.name !== '翡翠');
    const tiles = new Map([
      ['10,4', 'melee'],
      ['10,5', 'ranged'],
    ]);
    assert.equal(canPlace(tiles, positionClass(rec), 10, 4), true, rec.name);
    assert.equal(canPlace(tiles, positionClass(rec), 10, 5), !groundOnly, rec.name);
    assert.equal(profile.sub, null, rec.name);
    assert.ok(
      def.rangeGrid.some(([r, c]) => r === 0 && c === 0),
      rec.name,
    );
    assert.equal(profile.canHitFly, def.attackKind === 'ranged', rec.name);
    assert.equal(profile.priority, def.attackKind === 'ranged' ? 'fly' : null, rec.name);
    assert.equal(profile.maxTargets, rec.name === '雪衣' ? 2 : 1, rec.name);
    assert.equal(profile.noAttack, rec.name === '爻光', rec.name);
    assert.equal(!!profile.noHeal, false, rec.name);
    assert.equal(profile.hitAllBlocked, false, rec.name);
    if (rec.name === '三月七·存护' || rec.name === '砂金' || rec.name === '刻律德菈') {
      assert.equal(def.position, 'MELEE');
      assert.equal(profile.attack, 'ranged');
    }
    if (rec.name === '翡翠') {
      assert.equal(def.position, 'RANGED');
      assert.equal(profile.attack, 'melee');
    }
  }
  assert.equal(Object.values(data.chess).filter((c) => c.chessId?.startsWith('chess_char_') && c.visible).length, 0);
  assert.equal(new Set(roster.characters.map((c) => c.id)).size, roster.characters.length);
  const operators = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'plugins/currency-roster-test/data/operator.json'), 'utf8'),
  );
  const templateDescriptions = {
    1: '<休整期结束时>所属的已激活盟约层数+1。',
    2: '<获得时>所属的盟约层数+1。',
    3: '<释放技能时>所属的已激活盟约层数+1。',
  };
  const standalone = roster.characters.filter((c) => c.standalonePlugin);
  assert.deepEqual(
    standalone.map((c) => [c.id, c.standalonePlugin]),
    [
      ['003', 'hsr-imbibitor-lunae'],
      ['027', 'hsr-feixiao'],
      ['031', 'hsr-castorice'],
      ['034', 'hsr-trailblazer'],
      ['054', 'hsr-black-swan'],
    ],
  );
  for (const character of roster.characters) {
    const operator = operators.find((entry) => entry.charId === `char_x_currency_roster_test_${character.id}`);
    if (character.standalonePlugin) {
      assert.equal(operator, undefined);
      for (const suffix of ['a', 'b'])
        assert.equal(data.chess[`chess_x_currency_roster_test_${character.id}_${suffix}`], undefined);
      continue;
    }
    assert.equal(operator?.name, character.name);
    assert.equal(operator?.trait.desc, templateDescriptions[character.template]);
    assert.equal(operator?.chess.tier, character.cost);
    assert.deepEqual(
      operator?.chess.bonds.map((id) => data.bonds[id].name),
      character.bonds,
    );
    const events = operator?.trait.dsl;
    if (character.template === 1) {
      assert.deepEqual(
        events.meta.on.map((trigger) => trigger.when),
        character.bonds.map(() => 'prepEnd'),
      );
      assert.ok(events.meta.on.every((trigger) => trigger.if.bondActive === trigger.do[0].layers.bond));
    } else if (character.template === 2) {
      assert.equal(events.meta.on[0].when, 'gain');
      assert.deepEqual(
        events.meta.on[0].do.map((effect) => effect.layers.bond),
        operator.chess.bonds,
      );
    } else {
      assert.equal(events.talents[0].when, 'skillStart');
      assert.equal(events.talents[0].do[0].layers.bond, 'selfActive');
    }
  }
  assert.equal(data.bonds.bond_x_currency_protocol_chimera_garden.thresholds[1], 5);
  assert.match(data.bonds.bond_x_currency_protocol_chimera_garden.desc, /【5名】/);
  for (const id of ['band_mech', 'band_pith']) {
    assert.match(data.bands[id].desc, /测试干员/);
    assert.match(data.bands[id].skills[0].desc, /测试干员/);
  }
  for (const c of visible)
    assert.equal(
      resolveTestChessId(
        testChessOptionLabel(consoleOptions.find((option) => option.id === c.chessId)),
        consoleOptions,
      ),
      c.chessId,
    );
  assert.ok(visible.every((c) => c.charId.startsWith('char_x_currency_roster_test_')));
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((cost) => visible.filter((c) => c.tier === cost).length),
    [12, 13, 9, 12, 9],
  );
  assert.equal(visible.find((c) => c.name === '灵砂').tier, 2);
  for (const c of visible) {
    assert.equal(c.assets.avatar, 'char_140_whitew');
    assert.equal(c.assets.spine, 'char_140_whitew');
  }
  for (const bond of roster.bonds) {
    const members = visible.filter((c) => c.bonds.some((id) => data.bonds[id].name === bond.name));
    assert.deepEqual(
      members.map((c) => c.name).sort(),
      bond.members.filter((name) => !standalone.some((c) => c.name === name)).sort(),
    );
    const record = Object.values(data.bonds).find((entry) => entry.name === bond.name);
    assert.deepEqual(record.thresholds, bond.thresholds);
    assert.equal(record.activeCount, bond.thresholds[0]);
  }
  for (const file of ['bands', 'choices', 'effects']) {
    const walk = (value) => {
      if (typeof value === 'string') return value.startsWith('chess_char_') && value.endsWith('_a') ? [value] : [];
      if (!value || typeof value !== 'object') return [];
      return Object.values(value).flatMap(walk);
    };
    assert.deepEqual(walk(data[file]), [], `${file} still grants an original roster character`);
  }
});

test('both redirected first-round strategy grants award test roster pieces', (t) => {
  const set = composed(t);
  for (const id of ['band_mech', 'band_pith']) {
    const h = makeMatch({ data: set.data, rules: set.rules, mode: 'coop', humans: 1, test: true, fake: true }).start();
    t.after(() => h.m.dispose());
    h.toPrep(1, { band: id });
    const expected = set.data.bands[id].params.chess;
    assert.ok(expected.startsWith('chess_x_currency_roster_test_'));
    assert.ok(
      h
        .ps('p_0')
        .allChess()
        .some((piece) => piece.id === expected),
      `${id} must award ${expected}`,
    );
  }
});

test('an inactive roster bond does not gain a prep-end trait layer', (t) => {
  const set = composed(t);
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const character = roster.characters.find(
    (c) =>
      c.template === 1 && c.bonds.some((name) => roster.bonds.find((bond) => bond.name === name).thresholds[0] > 1),
  );
  const piece = Object.values(set.data.chess).find((c) => c.name === character.name && !c.isGolden);
  const bond = piece.bonds.find((id) => set.data.bonds[id].activeCount > 1);
  const ps = h.ps('p_0');
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: piece.chessId } }), { ok: true });
  assert.equal(ps.bonds[bond].active, false);
  const before = ps.layers[bond] ?? 0;
  h.m.prepDeadline();
  assert.equal(ps.layers[bond] ?? 0, before);
});

test('English content keeps both original character names and the roster garden threshold', async (t) => {
  const set = composed(t, ['hsr-hysilens'], true);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { chess: set.data.chess, bonds: set.data.bonds },
    langs: ['en'],
    overlay: async () => JSON.parse(files.get('i18n/en.json').body.toString('utf8')),
  });
  await store.setLocale('en');
  const options = testChessOptions(store.get('chess'), (name) => store.localeName(name), store.getRaw('chess'));
  const hysilens = options.filter((option) => option.sourceName === '海瑟音' && !option.isGolden);
  assert.equal(hysilens.length, 2);
  assert.ok(hysilens.every((option) => option.name === 'Hysilens'));
  assert.equal(resolveTestChessId('海瑟音', options), '海瑟音', 'the two original-name matches are ambiguous');
  for (const option of hysilens) {
    assert.match(testChessOptionLabel(option), /海瑟音/);
    assert.equal(resolveTestChessId(testChessOptionLabel(option), options), option.id);
  }
  assert.match(store.get('bonds').bond_x_currency_protocol_chimera_garden.desc, /At 5 members/);
  assert.doesNotMatch(store.get('bonds').bond_x_currency_protocol_chimera_garden.desc, /At 6 members/);
  const dependencyEnglish = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'plugins/currency-protocol/i18n/en.json'), 'utf8'),
  );
  assert.match(dependencyEnglish.files.bonds.bond_x_currency_protocol_chimera_garden.desc, /At 6 members/);
});

test('test console grants a plugin character and fires its gain template', (t) => {
  const set = composed(t);
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const welt = Object.values(set.data.chess).find((c) => c.name === '瓦尔特' && !c.isGolden);
  assert.ok(welt);
  const before = Object.fromEntries(welt.bonds.map((id) => [id, ps.layers[id] ?? 0]));
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: welt.chessId } }), { ok: true });
  assert.ok(ps.allChess().some((piece) => piece.id === welt.chessId));
  for (const id of welt.bonds) assert.equal(ps.layers[id], before[id] + 1);
  assert.deepEqual(h.logs.error, []);
});

test('a template-one roster trait gains an active bond layer at the real prep deadline', (t) => {
  const set = composed(t);
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const character = roster.characters.find((c) => c.template === 1);
  const piece = Object.values(set.data.chess).find((c) => c.name === character.name && !c.isGolden);
  const bond = piece.bonds[0];
  const ps = h.ps('p_0');
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: piece.chessId } }), { ok: true });
  assert.deepEqual(
    h.m.handle('p_0', { t: 'g.test', cmd: 'bond', args: { id: bond, layers: ps.layers[bond] ?? 0, count: 5 } }),
    { ok: true },
  );
  assert.equal(ps.bonds[bond].active, true);
  const before = ps.layers[bond] ?? 0;
  h.m.prepDeadline();
  assert.equal(ps.layers[bond], before + 1);
});

test('test console distinguishes same-name roster and individual plugin forms', (t) => {
  const set = composed(t, ['hsr-evernight-test']);
  const options = testChessOptions(set.data.chess);
  const evernight = options.filter((option) => option.name === '长夜月');
  assert.equal(evernight.length, 4);
  for (const option of evernight) assert.equal(resolveTestChessId(testChessOptionLabel(option), options), option.id);
  const h = makeMatch({
    data: set.data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  for (const id of ['chess_x_hsr_evernight_test_evernight_a', 'chess_x_hsr_evernight_test_evernight_b']) {
    assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id } }), { ok: true });
    assert.ok(ps.allChess().some((piece) => piece.id === id));
  }
});

test('the five standalone plugins restore 60 shop operators with only the standalone normal and elite forms', (t) => {
  const { data } = composed(t, [
    'hsr-trailblazer',
    'hsr-imbibitor-lunae',
    'hsr-feixiao',
    'hsr-castorice',
    'hsr-black-swan',
  ]);
  const gd = new GameData(data);
  const shop = gd.visibleChess.map((id) => gd.chess(id));
  const options = testChessOptions(data.chess);
  assert.equal(shop.length, 60);
  assert.equal(options.length, 120);
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((cost) => shop.filter((c) => c.tier === cost).length),
    [13, 13, 12, 12, 10],
  );
  for (const [name, base] of [
    ['飞霄', 'chess_x_hsr_feixiao_one'],
    ['遐蝶', 'chess_x_hsr_castorice_one'],
    ['黑天鹅', 'chess_x_hsr_black_swan_one'],
    ['开拓者', 'chess_x_hsr_trailblazer_one'],
    ['丹恒·饮月', 'chess_x_hsr_imbibitor_lunae_one'],
  ]) {
    const matches = (c) => c.name.replace('•', '·') === name;
    assert.deepEqual(
      shop.filter(matches).map((c) => c.chessId),
      [base + '_a'],
    );
    assert.deepEqual(
      options
        .filter((o) => matches(data.chess[o.id]))
        .map((o) => o.id)
        .sort(),
      [base + '_a', base + '_b'],
    );
  }
});

test('every compatible standalone character plugin has grantable normal and elite console choices', (t) => {
  const plugins = fs
    .readdirSync(path.join(ROOT, 'plugins'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .flatMap((entry) => {
      const file = path.join(ROOT, 'plugins', entry.name, 'plugin.json');
      if (!fs.existsSync(file)) return [];
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
      return manifest.requires?.['currency-protocol'] &&
        manifest.versions?.includes('act3autochess@V3_1') &&
        manifest.operators?.length &&
        entry.name !== 'currency-roster-test'
        ? [{ id: entry.name, manifest }]
        : [];
    });
  assert.ok(plugins.length >= 9, 'the current standalone character plugins are covered');
  const set = composed(
    t,
    plugins.map((plugin) => plugin.id),
  );
  const options = testChessOptions(set.data.chess);
  for (const { id: pluginId, manifest } of plugins) {
    const h = makeMatch({
      data: set.data,
      rules: set.rules,
      mode: 'solo',
      modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
      test: true,
      fake: true,
    }).start();
    t.after(() => h.m.dispose());
    h.toPrep(1, { band: h.m.gd.bandIds()[0] });
    for (const file of manifest.operators) {
      const operator = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins', pluginId, file), 'utf8'));
      for (const suffix of ['a', 'b']) {
        const id = `chess_${operator.charId.slice('char_'.length)}_${suffix}`;
        const option = options.find((choice) => choice.id === id);
        assert.ok(option, `${pluginId}: ${id} is missing from the console`);
        assert.equal(resolveTestChessId(testChessOptionLabel(option), options), id, pluginId);
        assert.deepEqual(
          h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id } }),
          { ok: true },
          `${pluginId}: ${id}`,
        );
      }
    }
  }
});

test('skill template grants only active bonds when the placeholder skill starts', async (t) => {
  const set = composed(t);
  await installOperatorTraits(set.data);
  setGameData(set.data);
  t.after(async () => {
    await installOperatorTraits(DATA);
    setGameData(null);
  });
  const jingyuan = Object.values(set.data.chess).find((c) => c.name === '景元' && !c.isGolden);
  const h = makeBattle({ data: new DataSource(set.data), units: [{ chessId: jingyuan.chessId, row: 10, col: 5 }] });
  h.step();
  const unit = h.b.allyUnits[0];
  const player = h.b.getPlayer(unit.ownerId);
  const active = jingyuan.bonds[0];
  const inactive = jingyuan.bonds[1];
  player.bonds[active] = { active: true, layers: 0 };
  if (inactive) player.bonds[inactive] = { active: false, layers: 0 };
  h.b.emit('skillStart', { unit });
  assert.equal(player.bonds[active].layers, 1);
  if (inactive) assert.equal(player.bonds[inactive].layers, 0);
  h.spawn('enemy_1422_lrsldr', { pos: [10, 6], mods: { hpMul: 100, speedMul: 0, atkMul: 0 } });
  assert.ok(
    h.runUntil(() => unit.skill.activations > 0, 30),
    'the placeholder skill should cast automatically',
  );
  assert.ok(player.bonds[active].layers > 1);
  assert.deepEqual(h.b.errors, []);
});

test('Healing bond composes the six roster members, standalone members and localized layer tooltip', async (t) => {
  const id = 'bond_x_currency_protocol_healing';
  const set = composed(t, ['hsr-hyacine', 'hsr-natasha'], true);
  const records = Object.values(set.data.chess);
  const members = records.filter(
    (c) => c.charId.startsWith('char_x_currency_roster_test_') && !c.isGolden && c.bonds.includes(id),
  );
  assert.deepEqual(members.map((c) => c.charId.slice(-3)).sort(), ['014', '017', '023', '035', '036', '051']);
  for (const prefix of ['char_x_hsr_hyacine', 'char_x_hsr_natasha']) {
    const standalone = records.filter((c) => c.charId.startsWith(prefix));
    assert.ok(standalone.length > 0);
    assert.ok(
      standalone.every((c) => c.bonds.includes(id)),
      prefix,
    );
  }
  assert.deepEqual(set.data.bonds[id].thresholds, [2, 3]);
  // Exercise the real lobby bond counter: distinct base characters on the board, not copies or bench pieces.
  const gd = new GameData(set.data, 'mode_multi_normal');
  const [a, b, c] = members;
  assert.ok(a.goldenId && set.data.chess[a.goldenId]);
  const count = (boardIds, benchIds = []) => {
    let uid = 1;
    const piece = (id) => ({ uid: uid++, kind: 'chess', id, items: [] });
    return computeBonds(gd, {
      board: new Map(boardIds.map((id, i) => [`10,${i + 2}`, piece(id)])),
      hand: benchIds.map(piece),
      layers: { [id]: 30 },
    })[id];
  };
  assert.deepEqual(count([a.chessId], [b.chessId, c.chessId]), { count: 1, active: false, tier: 0, layers: 30 });
  assert.deepEqual(count([a.chessId, a.goldenId, a.chessId, b.chessId], [c.chessId]), {
    count: 2,
    active: true,
    tier: 1,
    layers: 30,
  });
  assert.deepEqual(count([a.chessId, b.chessId, c.chessId]), { count: 3, active: true, tier: 2, layers: 30 });
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, name, labels] of [
    ['zh', '治疗', ['<2人口>', '<3人口>']],
    ['en', 'Healing', ['<2 Members>', '<3 Members>']],
    ['ja', '治癒', ['<2人>', '<3人>']],
    ['ko', '치유', ['<2명>', '<3명>']],
    ['zh-TW', '治療', ['<2人口>', '<3人口>']],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(bond.name, name);
    function checkRich(text, plain, highlights) {
      const display = fillShowTags(text, []);
      // RichText uses parseRichText to preserve literal ASCII angle labels, line breaks, and styled spans.
      const segs = parseRichText(display);
      assert.deepEqual(
        segs.filter((s) => s.cls?.includes('autochess.dgreen')).map((s) => s.text),
        labels,
      );
      assert.deepEqual(
        segs.filter((s) => s.cls?.includes('ba.vup')).map((s) => s.text),
        highlights,
      );
      assert.equal(segs.filter((s) => s.br).length, 1);
      const lines = richTextPlain(display).split('\n');
      assert.equal(lines.length, 2);
      for (const [i, label] of labels.entries()) assert.ok(lines[i].startsWith(label), lines[i]);
      assert.equal(richTextPlain(display), plain);
    }
    checkRich(bond.descRaw, bond.desc, ['25%', '1.2%', '16%', '0.12%']);
    for (const [layers, hp, heal] of [
      [0, '25.0%', '16.00%'],
      [1, '26.2%', '16.12%'],
      [30, '61.0%', '19.60%'],
    ]) {
      const text = formatBondEffect(bond, layers);
      assert.doesNotMatch(text, /\{\d+[:}]/);
      checkRich(text, formatBondEffect({ ...bond, effectDescRaw: undefined }, layers), [hp, heal]);
    }
  }
});

test('Healing bond: two-member HP bonus and three-member per-source healing on the actual field', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_healing';
  const close = (actual, expected, message) =>
    assert.ok(Math.abs(actual - expected) < 1e-6, message ?? actual + ' vs ' + expected);
  const rec = (id, atk, rangeGrid, bonds = []) =>
    chessRec({ id, bonds, rangeGrid, stats: { maxHp: 1000, atk, cost: 0 }, skill: null });
  const extraChess = {
    healer_a: rec(
      'healer_a',
      100,
      [
        [0, 0],
        [0, 1],
        [0, 2],
        [-1, 1],
        [1, 1],
        [1, 2],
        [0, 3],
      ],
      [id],
    ),
    healer_b: rec(
      'healer_b',
      200,
      [
        [0, 0],
        [0, -1],
        [0, -2],
        [-1, -1],
        [1, -1],
        [1, 0],
        [0, 1],
      ],
      [id],
    ),
    healer_c: rec('healer_c', 300, [[0, 0]], [id]),
    outsider: rec('outsider', 500, [
      [0, 0],
      [0, 1],
      [0, -1],
    ]),
  };
  const sourceData = new DataSource({ ...data, chess: { ...data.chess, ...extraChess } });
  const unit = (chessId, uid, row, col) => ({ chessId, uid, row, col });
  const nearUnits = [
    unit('healer_a', 1, 10, 4),
    unit('healer_b', 2, 10, 6),
    unit('healer_c', 3, 9, 9),
    unit('outsider', 4, 11, 5),
    unit('outsider', 5, 10, 7),
    unit('outsider', 6, 11, 6),
    unit('outsider', 7, 12, 9),
  ];
  function field(tier, layers) {
    return makeBattle({
      data: sourceData,
      autoFinish: false,
      players: [
        {
          playerId: 'healing',
          side: 'L',
          seat: 0,
          bonds: { [id]: { active: tier > 0, tier, layers, count: tier + 1 } },
          units: nearUnits,
        },
        { playerId: 'partner', side: 'R', seat: 1, bonds: {}, units: [unit('outsider', 8, 10, 5)] },
      ],
    });
  }
  // Below threshold nothing changes. At the first active tier, every own operator gains HP,
  // including units outside the healing members' range, but not the partner's operators.
  for (const [tier, layers, hp] of [
    [0, 30, 1000],
    [1, 0, 1250],
    [1, 30, 1610],
  ]) {
    const h = field(tier, layers);
    h.step();
    for (const n of [1, 2, 3, 4, 5, 6, 7])
      close(
        h.unit(n).s.maxHp,
        hp,
        JSON.stringify({
          n,
          hp,
          actual: h.unit(n).s.maxHp,
          deployed: h.unit(n).deployed,
          alive: h.unit(n).alive,
          rawBond: !!h.b.data.raw.bonds?.[id],
          state: h.b.getPlayer('healing').bonds[id],
          errors: h.b.errors,
        }),
      );
    close(h.unit(8).s.maxHp, 1000);
    h.unit(8).hp = 200;
    h.step(60);
    close(h.unit(8).hp, 200);
    close(h.unit(1).stats.heal, 0);
  }
  const h = field(2, 30);
  const b = h.b;
  const a = h.unit(1),
    second = h.unit(2),
    third = h.unit(3);
  const full = h.unit(4),
    prohibited = h.unit(5),
    isolated = h.unit(6);
  const outOfRange = h.unit(7),
    ally = h.unit(8);
  const actual = [];
  const attempts = [];
  b.on('heal', ({ source, target }) => attempts.push({ source, target }));
  b.on('hpChanged', (ctx) => {
    if (ctx.kind === 'heal') actual.push(ctx);
  });
  h.step();
  for (const x of [a, second, third, full, prohibited, isolated, outOfRange]) close(x.s.maxHp, 1610);
  close(ally.s.maxHp, 1000);
  const token = b.spawnToken(a, 'token_healing_test', 9, 5, {
    def: { id: 'token_healing_test', stats: { maxHp: 500, atk: 0, cost: 0, blockCnt: 0 }, rangeGrid: [[0, 0]] },
    kit: {},
  });
  assert.ok(token);
  close(token.s.maxHp, 500);
  b.addBuff(prohibited, { key: 'healing_test_forbidden', flags: { healFree: true }, duration: 100 });
  b.addBuff(isolated, { key: 'healing_test_isolated', flags: { isolated: true }, duration: 100 });
  for (const x of [a, second, prohibited, isolated, outOfRange, ally, token]) x.hp = 100;
  // Current ATK, not base ATK, drives each heal.
  b.addBuff(a, { key: 'healing_test_atk', mods: { atkPct: 0.5 }, duration: 100 });
  const amtA = 150 * 0.196,
    amtB = 200 * 0.196;
  h.step(28);
  assert.equal(actual.length, 0);
  h.step();
  for (const x of [a, second, ally, token]) close(x.hp, 100 + amtA + amtB, x.defId);
  close(full.hp, full.s.maxHp);
  for (const x of [prohibited, isolated, outOfRange]) close(x.hp, 100);
  assert.ok(attempts.every(({ target }) => ![full, prohibited, isolated, outOfRange, third].includes(target)));
  assert.equal(actual.length, 8);
  assert.ok(actual.every(({ source, credit }) => source === credit && [a, second].includes(source)));
  close(a.stats.heal, 4 * amtA);
  close(second.stats.heal, 4 * amtB);
  close(third.stats.heal, 0);
  close(ally.stats.heal, 0);

  // Mid-battle layers affect both the cap and each subsequent pulse, without turning cap changes into healing.
  b.getPlayer('healing').bonds[id].layers = 0;
  const sourceAHp = a.hp;
  const beforeActual = actual.length;
  h.step();
  close(a.s.maxHp, 1250);
  close(a.hp, (sourceAHp * 1250) / 1610);
  assert.equal(actual.length, beforeActual);
  close(ally.s.maxHp, 1000);
  // A withdrawn member cannot emit pulses; redeploy starts a fresh one-second clock.
  h.step(14);
  b.retreat(a, { reason: 'test' });
  h.step(15);
  assert.equal(actual.filter((event) => event.source === a).length, 4);
  assert.equal(!!a.deployed, false);
  assert.ok(b.redeploy(a, { free: true }));
  h.step(29);
  assert.equal(actual.filter((event) => event.source === a).length, 4);
  h.step();
  assert.ok(actual.filter((event) => event.source === a).length > 4);
  b.kill(second);
  const afterDeath = actual.filter((event) => event.source === second).length;
  h.step(60);
  assert.equal(actual.filter((event) => event.source === second).length, afterDeath);
  const result = h.result();
  close(result.perPlayer.healing.healingDone, a.stats.heal + second.stats.heal + third.stats.heal);
  close(result.perPlayer.partner.healingDone, 0);
  assert.deepEqual(b.errors, []);

  // A real composed roster member uses the same path without a synthetic ID.
  const actualHealerRec = Object.values(data.chess).find(
    (c) => c.charId === 'char_x_currency_roster_test_051' && !c.isGolden,
  );
  const real = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    units: [unit(actualHealerRec.chessId, 1, 10, 4)],
    bonds: { [id]: { count: 3, active: true, tier: 2, layers: 1 } },
  });
  real.step();
  const source = real.unit(1);
  source.atkCd = 999;
  assert.ok(real.b.alliesInGrid(source).includes(source));
  source.hp = 1;
  const rate = source.s.atk * 0.1612;
  real.step(29);
  close(source.hp, 1 + rate);
  close(source.stats.heal, rate);
});

test('roster heals use the designed base, splash ratio and ally eligibility', (t) => {
  const data = new DataSource(composed(t).data);
  for (const [id, ratio] of [
    ['014', 0.5],
    ['051', 1],
    ['017', 0],
  ]) {
    const h = makeBattle({
      data,
      autoFinish: false,
      units: [
        { uid: 1, chessId: 'chess_x_currency_roster_test_' + id + '_a', row: 10, col: 4 },
        { uid: 2, chessId: 'chess_x_currency_roster_test_002_a', row: 10, col: 5 },
        { uid: 3, chessId: 'chess_x_currency_roster_test_007_a', row: 10, col: 6 },
        { uid: 4, chessId: 'chess_x_currency_roster_test_012_a', row: 9, col: 5 },
      ],
    });
    h.b.start();
    const [healer, main, neighbor, immune] = [1, 2, 3, 4].map((uid) => h.unit(uid));
    main.hp = 1;
    neighbor.hp = neighbor.maxHp / 2;
    immune.hp = immune.maxHp / 2;
    h.b.addBuff(immune, { key: 'test:noheal', flags: { noHeal: true }, duration: 2 });
    const amount = id === '017' ? healer.maxHp * 0.1 : healer.s.atk * 0.5;
    h.step();
    assert.ok(Math.abs(main.hp - 1 - amount) < 1e-6, id);
    assert.ok(Math.abs(neighbor.hp - neighbor.maxHp / 2 - amount * ratio) < 1e-6, id);
    assert.equal(immune.hp, immune.maxHp / 2);
    assert.deepEqual(h.b.errors, []);
  }
});
