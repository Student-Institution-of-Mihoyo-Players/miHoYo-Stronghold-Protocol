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
import { computeBonds } from '../../server/match/bondsMeta.js';
import { GameData } from '../../server/match/gamedata.js';
import { makeMatch, DATA, give, legalTileFor } from '../match/harness.js';
import { officialModeId } from '../../shared/versions.js';
import { installOperatorTraits } from '../../public/js/battle/operatorTraits.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { canPlace, positionClass } from '../../server/match/board.js';
import { deploymentForAttack } from '../../shared/plugins/hsrCombat.js';
import { resolveProfile } from '../../server/sim/professions.js';
import { DataSource } from '../../server/sim/simdata.js';
import { CreditPool, SharedBossPool } from '../../server/match/finalAssault.js';
import { reduceToughness } from '../../server/sim/content/hsr/break.js';
import { makeBattle, chessRec, enemyRec } from '../helpers/battleHarness.js';
import { resolveTestChessId, testChessOptionLabel, testChessOptions } from '../../public/js/ui/testContentIds.js';
import { createDataStore } from '../../public/js/data.js';
import { fillShowTags } from '../../public/js/ui/showTags.js';
import { formatBondEffect, parseRichText, richTextPlain } from '../../public/js/ui/richText.js';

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

test('Energy counts distinct board members and fills squad SP from a match snapshot', (t) => {
  const set = composed(t);
  const energy = 'bond_x_currency_protocol_energy';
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
  const deploy = (id) => {
    const chess = 'chess_x_currency_roster_test_' + id;
    const tile = legalTileFor(h.m, ps, chess);
    give(h.m, ps, chess, 'board', tile);
    return tile.join(',');
  };
  ps.layers[energy] = 40;
  deploy('041_a'); // Sunday
  const duplicate = deploy('041_b');
  give(h.m, ps, 'chess_x_currency_roster_test_020_a', 'hand');
  assert.equal(ps.bonds[energy].tier, 0);
  ps.board.delete(duplicate);
  const huohuo = deploy('014_a');
  deploy('001_a'); // Kafka, outside Energy
  assert.equal(ps.bonds[energy].tier, 1);
  const input = ps.battleInput();
  const battle = makeBattle({ data: new DataSource(set.data), players: [input] });
  battle.b.start();
  assert.deepEqual(battle.b.errors, []);
  assert.deepEqual(
    battle.b.allyUnits.map((u) => u.skill.activations),
    [0, 0, 0],
  );
  for (const { skill } of battle.b.allyUnits) {
    assert.ok(skill.spCost > 0);
    assert.equal(skill.spTotal, skill.spCost * skill.maxCharges);
  }
  const feiying = deploy('045_a');
  assert.equal(ps.bonds[energy].tier, 2);
  ps.board.delete(feiying);
  ps.board.delete(huohuo);
  ps.recompute();
  assert.equal(ps.bonds[energy].active, false);
  assert.equal(ps.bonds[energy].layers, 40);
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

test('Break tooltip renders layer-specific bonuses in both original and English content', async (t) => {
  const set = composed(t, [], true);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en'],
    overlay: async () => JSON.parse(files.get('i18n/en.json').body.toString('utf8')),
  });
  const check = () => {
    const bond = store.get('bonds').bond_x_currency_protocol_break;
    assert.ok(bond.desc.includes('150%'), bond.desc);
    for (const [layers, efficiency, bonus] of [
      [0, '50.0%', '35.0%'],
      [1, '50.2%', '35.8%'],
      [30, '56.0%', '59.0%'],
    ]) {
      const tooltip = formatBondEffect(bond, layers);
      assert.ok(tooltip.includes(efficiency), tooltip);
      assert.ok(tooltip.includes(bonus), tooltip);
      assert.doesNotMatch(tooltip, /\{\d+[:}]/);
    }
    return bond;
  };
  assert.equal(check().name, '\u51fb\u7834');
  await store.setLocale('en');
  const english = check();
  assert.equal(english.name, 'Break');
  assert.match(formatBondEffect(english, 1), /Efficiency/i);
  assert.match(formatBondEffect(english, 1), /DMG/i);
});

test('Toughness follows a single deployed Break member in the composed roster', (t) => {
  const { data } = composed(t);
  const piece = (name, uid, col) => ({
    chessId: Object.values(data.chess).find((c) => c.name === name && !c.isGolden).chessId,
    uid,
    row: 10,
    col,
  });
  const h = makeBattle({
    data: new DataSource(data),
    units: [piece('景元', 1, 3), piece('流萤', 2, 5)],
    autoFinish: false,
  });
  h.step();
  h.spawn('enemy_1422_lrsldr', { pos: [10, 7], tag: 'boss' });
  const boss = h.b.enemies.find((e) => e.isBoss);
  assert.ok(boss);
  assert.deepEqual(
    h.b.snapshot().toughness.find((row) => row[0] === boss.id),
    [boss.id, 2000, 2000],
  );
  h.b.retreat(h.unit(2), { reason: 'test' });
  assert.equal(h.b.snapshot().toughness, undefined);
});

test('Break roster: tier-specific Toughness, Super Break payouts and percentage recovery', (t) => {
  const { data } = composed(t);
  const names = ['流萤', '雪衣', '乱破', '大丽花', '灵砂', '忘归人', '波提欧', '景元'];
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    timeLimit: 60,
    units: names.map((name, i) => ({
      chessId: Object.values(data.chess).find((c) => c.name === name && !c.isGolden).chessId,
      uid: i + 1,
      row: 10,
      col: i + 1,
    })),
  });
  h.step();
  const b = h.b;
  const op = h.unit(1);
  const spawn = (tag) =>
    h.spawn('enemy_1422_lrsldr', { pos: [1, 1], tag, mods: { hpMul: 1000, speedMul: 0, atkMul: 0 } });
  const enemy = spawn();
  const id = 'bond_x_currency_protocol_break';
  const bonds = b.getPlayer(op.ownerId).bonds;
  const outsider = h.unit(8);
  const near = (v, w) => assert.ok(Math.abs(v - w) < 1e-6, v + ' vs ' + w);
  const hit = (u, target, desc = {}) => b.dealDamage(u, target, { amount: 10, type: 'arts', isAttack: true, ...desc });
  const extras = [];
  b.on('damageApplied', ({ credit, dmg, hpRemoved }) => {
    const tag = dmg.tags.find((x) => x === 'hsr:break' || x === 'hsr:superBreak');
    if (tag) extras.push({ tag, credit, hpRemoved });
  });
  const expectExtras = (source, expected) => {
    assert.equal(extras.length, expected.length);
    for (const [i, [tag, amount]] of expected.entries()) {
      assert.equal(extras[i].tag, 'hsr:' + tag);
      assert.equal(extras[i].credit, source);
      near(extras[i].hpRemoved, amount);
    }
    extras.length = 0;
  };

  // Without either active tier, the inherent basic reductions still work.
  bonds[id] = { active: false, tier: 0, layers: 30 };
  for (const [i, amount] of [10, 20, 5, 10, 0, 10, 10, 0].entries()) {
    const before = enemy.toughness;
    hit(h.unit(i + 1), enemy);
    near(before - enemy.toughness, amount);
  }
  assert.equal(b.forceAttack(op, [enemy]), true);
  near(enemy.toughness, 925);
  // Keep natural attacks out of the explicitly driven damage/recovery cases below.
  for (const ally of h.allies()) ally.atkCd = 999;
  hit(op, enemy, { isSkill: true });
  near(enemy.toughness, 925);
  expectExtras(op, []);
  const solo = spawn();
  solo.toughness = 1;
  hit(op, solo);
  expectExtras(op, [['break', 3000]]);
  hit(op, solo);
  expectExtras(op, []);

  // Three members: +50% efficiency and +35% damage at zero layers, member-only.
  bonds[id] = { active: true, tier: 1, layers: 0 };
  const otherTarget = spawn();
  for (const target of [enemy, otherTarget]) {
    const before = target.toughness;
    hit(op, target, { attackId: 501 });
    hit(op, target, { attackId: 501 });
    near(before - target.toughness, 15);
    hit(outsider, target);
    hit(outsider, target, { isAttack: false, isSkill: true });
    near(before - target.toughness, 15);
  }
  expectExtras(op, []);
  // At 30 layers that becomes +56% efficiency and +59% damage.
  bonds[id].layers = 30;
  const before = enemy.toughness;
  hit(op, enemy);
  near(before - enemy.toughness, 15.6);
  expectExtras(op, []);
  enemy.toughness = 1;
  hit(op, enemy);
  expectExtras(op, [['break', 4770]]);
  near(enemy.toughness, 0);
  assert.ok(enemy.s.flags.stun);
  const super3 = 5 * 15.6 * 1.59;
  near(reduceToughness(b, op, enemy, 10), super3);
  expectExtras(op, [['superBreak', super3]]);
  near(enemy.toughness, 0);
  hit(outsider, enemy);
  expectExtras(outsider, []);
  h.step(61);
  assert.ok(!enemy.s.flags.stun);
  near(enemy.toughness, (200 * 61) / 30);
  h.step(89);
  assert.equal(enemy.toughness, 1000);
  assert.equal(enemy.toughnessRecovering, false);

  // Xueyi and non-members reach exactly 1000 despite fractional reductions.
  bonds[id] = { active: true, tier: 2, layers: 20 };
  const mixed = spawn();
  for (let i = 0; i < 25; i++) hit(h.unit(2), mixed);
  for (let i = 0; i < 45; i++) hit(outsider, mixed);
  near(mixed.toughness, 5);
  assert.ok(extras.every(({ tag }) => tag === 'hsr:superBreak'));
  extras.length = 0;
  hit(outsider, mixed);
  assert.equal(mixed.toughness, 0);
  assert.ok(mixed.s.flags.stun);
  assert.equal(mixed.toughnessRecovering, true);
  expectExtras(outsider, [
    ['break', 3000],
    ['superBreak', 12.5],
  ]);

  // Five members: unbroken Super Break is 50% and every eligible outsider damage instance reduces by 5.
  const boss = spawn('boss');
  bonds[id] = { active: true, tier: 2, layers: 30 };
  assert.equal(boss.toughness, 2000);
  hit(op, boss);
  expectExtras(op, [['superBreak', 5 * 15.6 * 0.5 * 1.59]]);
  near(boss.toughness, 2000 - 15.6);
  const beforeOutside = boss.toughness;
  // Multiple independent damage instances in the same attack all count.
  hit(outsider, boss, { attackId: 601 });
  hit(outsider, boss, { attackId: 601 });
  // Some direct skill damage has no isAttack flag (normalised by the damage pipeline).
  hit(outsider, boss, { isAttack: false, isSkill: true });
  expectExtras(
    outsider,
    Array.from({ length: 3 }, () => ['superBreak', 12.5]),
  );
  near(boss.toughness, beforeOutside - 15);
  // Dot and real damage must not count as attack damage, even when marked as skills.
  hit(outsider, boss, { isAttack: false, isSkill: true, tags: ['skill', 'dot'] });
  hit(outsider, boss, { isAttack: false, isSkill: true, attackType: 'BUFF' });
  hit(outsider, boss, { type: 'true', isSkill: true });
  hit(outsider, boss, { isAttack: false });
  expectExtras(outsider, []);
  near(boss.toughness, beforeOutside - 15);

  // The threshold-crossing hit gets both the initial Break and pre-Break 50%, not 150%.
  boss.toughness = 1;
  const credit = outsider.stats.dmg;
  const direct = hit(outsider, boss);
  expectExtras(outsider, [
    ['break', 3000],
    ['superBreak', 12.5],
  ]);
  near(outsider.stats.dmg - credit - direct, 3012.5);
  assert.equal(boss.toughness, 0);
  assert.ok(boss.s.flags.stun);
  hit(outsider, boss, { isAttack: false, isSkill: true });
  expectExtras(outsider, [['superBreak', 37.5]]);
  near(boss.toughness, 0);
  const second = spawn();
  second.toughness = 1;
  hit(op, second);
  expectExtras(op, [
    ['break', 4770],
    ['superBreak', 62.01],
  ]);
  hit(op, second);
  expectExtras(op, [['superBreak', 186.03]]);

  // Verify the same formula also preserves caller-provided kit bonuses and target-side generic vulnerability.
  const bonus = { effect: 100, efficiency: 1.5, superBreak: 0.5 };
  const super5 = 5 * 30 * 3.06 * 2 * 2 * 1.59;
  const opCredit = op.stats.dmg;
  near(reduceToughness(b, op, boss, 30, bonus), super5);
  expectExtras(op, [['superBreak', super5]]);
  near(op.stats.dmg - opCredit, super5);
  b.addBuff(boss, { key: 'breakTest', duration: 1, mods: { dmgTakenMul: 1.1, physTakenMul: 2, artsTakenMul: 2 } });
  near(reduceToughness(b, op, boss, 30, bonus), super5 * 1.1);
  expectExtras(op, [['superBreak', super5 * 1.1]]);
  h.step(61);
  assert.ok(!boss.s.flags.stun);
  near(boss.toughness, (400 * 61) / 30);
  h.step(88);
  assert.ok(boss.toughnessRecovering);
  h.step();
  assert.equal(boss.toughness, 2000);
  assert.equal(boss.toughnessRecovering, false);
  assert.deepEqual(b.errors, []);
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

test('Follow-Up counts seven members and localizes all three tiers', async (t) => {
  const id = 'bond_x_currency_protocol_follow_up';
  const set = composed(t, ['hsr-feixiao'], true);
  const records = Object.values(set.data.chess);
  const members = records.filter(
    (c) => c.charId.startsWith('char_x_currency_roster_test_') && !c.isGolden && c.bonds.includes(id),
  );
  assert.deepEqual(members.map((c) => c.charId.slice(-3)).sort(), ['004', '016', '022', '039', '043', '052']);
  assert.ok(records.some((c) => c.charId.startsWith('char_x_hsr_feixiao') && c.bonds.includes(id)));
  assert.deepEqual(set.data.bonds[id].thresholds, [2, 3, 5]);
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
  assert.equal(count(members.slice(0, 5).map((c) => c.chessId)).tier, 3);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, name, labels] of [
    ['zh', '追击', ['<2人口>', '<3人口>', '<5人口>']],
    ['en', 'Follow-Up', ['<2 Members>', '<3 Members>', '<5 Members>']],
    ['ja', '追加攻撃', ['<2人>', '<3人>', '<5人>']],
    ['ko', '추가 공격', ['<2명>', '<3명>', '<5명>']],
    ['zh-TW', '追擊', ['<2人口>', '<3人口>', '<5人口>']],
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
      assert.equal(segs.filter((s) => s.br).length, 2);
      const lines = richTextPlain(display).split('\n');
      assert.equal(lines.length, 3);
      for (const [i, label] of labels.entries()) assert.ok(lines[i].startsWith(label), lines[i]);
      assert.equal(richTextPlain(display), plain);
    }
    checkRich(bond.descRaw, bond.desc, ['10', '0.8', '100', '0.2', '10%']);
    for (const [layers, speed, ko] of [
      [0, '10.0', '100.0'],
      [1, '10.8', '100.2'],
      [30, '34.0', '106.0'],
    ]) {
      const text = formatBondEffect(bond, layers);
      assert.doesNotMatch(text, /\{\d+[:}]/);
      checkRich(text, formatBondEffect({ ...bond, effectDescRaw: undefined }, layers), [speed, ko, '10%']);
    }
  }
});

test('Follow-Up aura and KO use the active owner, actual hits and the finishing damage source', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_follow_up';
  const member = chessRec({ id: 'member', bonds: [id], stats: { cost: 0, aspd: 100 }, skill: null });
  const other = chessRec({ id: 'other', stats: { cost: 0, aspd: 100 }, skill: null });
  const target = enemyRec({ key: 'dummy', hp: 5000, speed: 0 });
  const h = makeBattle({
    data: new DataSource({
      ...data,
      chess: { ...data.chess, member, other },
      enemies: { ...data.enemies, dummy: target },
    }),
    autoFinish: false,
    players: [
      {
        playerId: 'own',
        seat: 0,
        side: 'L',
        bonds: { [id]: { tier: 0, active: false, layers: 0 } },
        units: [
          { uid: 1, chessId: 'member', row: 10, col: 4 },
          { uid: 2, chessId: 'other', row: 10, col: 5 },
          { uid: 3, chessId: 'member', row: 10, col: 6 },
          { uid: 4, chessId: 'other', row: 11, col: 5 },
        ],
      },
      { playerId: 'partner', seat: 1, side: 'R', bonds: {}, units: [{ uid: 5, chessId: 'member', row: 9, col: 4 }] },
    ],
  });
  h.step();
  const b = h.b;
  const [a, otherOp, c, diagonal, partner] = [1, 2, 3, 4, 5].map((n) => h.unit(n));
  const state = b.getPlayer('own').bonds[id];
  const spawn = (hp, tag) => {
    const e = h.spawn('dummy', { pos: [1, 1], tag });
    e.hp = hp;
    return e;
  };
  const hit = (source, target, amount, opts = {}) =>
    b.dealDamage({ source, target, type: 'arts', amount, isAttack: true, ...opts });
  assert.equal(a.s.aspd, 100);
  Object.assign(state, { active: true, tier: 1 });
  h.step();
  assert.deepEqual(
    [a, otherOp, c, diagonal, partner].map((u) => u.s.aspd),
    [110, 110, 110, 100, 110],
  );
  const low = spawn(80);
  hit(a, low, 1);
  assert.equal(low.hp, 79);
  Object.assign(state, { layers: 30, tier: 2 });
  h.step();
  assert.equal(otherOp.s.aspd, 134);
  const immune = spawn(100);
  hit(otherOp, immune, 1);
  hit(partner, immune, 1);
  hit(a, immune, 1, { type: 'true' });
  hit(a, immune, 1, { tags: ['dot'] });
  hit(a, immune, 1, { tags: ['periodic'] });
  hit(a, immune, 1, { attackType: 'BUFF' });
  hit(a, immune, 1, { isAttack: false });
  assert.equal(immune.hp, 93);
  const enemy = spawn(222);
  hit(a, enemy, 5);
  hit(c, enemy, 5, { isAttack: false, isSkill: true });
  assert.equal(enemy.hp, 212);
  assert.deepEqual(b.snapshot().ko, [[enemy.id, 212 / enemy.s.maxHp]]);
  const executions = () => h.eventsOf('fx').filter((e) => e[1] === 'followUpKo');
  assert.equal(executions().length, 0);
  assert.ok(enemy.alive);
  const kills = [];
  b.on('kill', ({ victim, killer }) => kills.push([victim.id, killer.id]));
  hit(otherOp, enemy, 1, { type: 'true' });
  assert.deepEqual(kills, [[enemy.id, otherOp.id]]);
  assert.equal(b.snapshot().ko, undefined);
  assert.deepEqual(
    executions().map((e) => e[4].id),
    [enemy.id],
  );
  hit(otherOp, low, 500);
  assert.equal(executions().length, 1);
  const boss = spawn(54, 'boss');
  hit(a, boss, 1);
  assert.equal(boss.hp, 53);
  hit(otherOp, boss, 1);
  assert.ok(!boss.alive);
  state.tier = 3;
  const strong = spawn(215);
  hit(a, strong, 100);
  assert.ok(!strong.alive);
  const big = spawn(158, 'boss');
  hit(a, big, 100);
  assert.equal(big.hp, 58);
  hit(otherOp, big, 1);
  assert.ok(!big.alive);
  b.retreat(a);
  assert.equal(partner.s.aspd, 100);
  assert.equal(otherOp.s.aspd, 134);
  b.retreat(c);
  assert.equal(otherOp.s.aspd, 100);
  assert.deepEqual(b.errors, []);
});

function followUpReviewBattle(t, sharedBoss = null) {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_follow_up';
  const member = chessRec({ id: 'member', bonds: [id], stats: { cost: 0, aspd: 100 }, skill: null });
  const other = chessRec({ id: 'other', stats: { cost: 0, aspd: 100 }, skill: null });
  const composedSource = new DataSource({ ...data, chess: { ...data.chess, member, other } });
  const dummy = enemyRec({ key: 'dummy', hp: 1000, speed: 0 });
  const row = sharedBoss ? 3 : 10;
  const h = makeBattle({
    kind: sharedBoss ? 'boss' : 'normal',
    sharedBoss,
    data: new DataSource({ enemies: { dummy } }, composedSource),
    autoFinish: false,
    bonds: { [id]: { active: true, tier: 2, layers: 0 } },
    units: [
      { uid: 1, chessId: 'member', row, col: 4 },
      { uid: 2, chessId: 'other', row, col: 5 },
    ],
  });
  h.step();
  const a = h.unit(1);
  const otherOp = h.unit(2);
  const target = h.spawn('dummy', { pos: [row - 1, 8], ...(sharedBoss ? { tag: 'boss' } : {}) });
  const hit = (source, amount, opts = {}) =>
    h.b.dealDamage({ source, target, type: 'arts', amount, isAttack: true, ...opts });
  const executions = () => h.eventsOf('fx').filter((e) => e[1] === 'followUpKo');
  return { h, a, otherOp, target, hit, executions };
}

test('Follow-Up works through an enemies-only override and keeps KO if HP loss fails', (t) => {
  const { h, a, otherOp, target, hit, executions } = followUpReviewBattle(t);
  assert.equal(a.s.aspd, 110);
  assert.equal(otherOp.s.aspd, 110);
  target.hp = 101;
  assert.equal(hit(a, 1), 1);
  assert.equal(target.hp, 100);
  assert.equal(target.mem.followUpKo, 100);
  assert.equal(executions().length, 0, 'HP equal to KO does not execute');
  h.b.addBuff(target, { key: 'immune:test', flags: { noHpLoss: true } });
  hit(otherOp, 1);
  assert.ok(target.alive);
  assert.equal(target.hp, 99);
  assert.equal(target.mem.followUpKo, 100);
  assert.equal(executions().length, 0, 'failed execution emits no FX');
  h.b.removeBuff(target, 'immune:test');
  const kills = [];
  h.b.on('kill', ({ victim, killer }) => kills.push([victim.id, killer.id]));
  let prevented = false;
  h.b.on('fatal', (ctx) => {
    if (ctx.unit !== target || prevented) return;
    prevented = true;
    ctx.prevented = true;
    target.hp = 10;
  });
  hit(otherOp, 1, { type: 'true' });
  assert.ok(prevented);
  assert.ok(target.alive);
  assert.equal(target.hp, 10);
  assert.equal(target.mem.followUpKo, 100);
  assert.equal(executions().length, 0, 'fatal prevention retains KO and emits no FX');
  assert.deepEqual(kills, []);
  hit(otherOp, 1, { type: 'true' });
  assert.equal(target.alive, false);
  assert.equal(target.mem.followUpKo, undefined);
  assert.deepEqual(kills, [[target.id, otherOp.id]]);
  assert.equal(executions().length, 1);
  assert.deepEqual(h.b.errors, []);
});

test('Follow-Up replay only executes after crossing the acknowledged shared boss damage', (t) => {
  const pool = new SharedBossPool(1000);
  pool.damage('p1', 960);
  const creditPool = new CreditPool(pool, { acked: 960 });
  const { h, a, otherOp, target, hit, executions } = followUpReviewBattle(t, creditPool);
  assert.equal(target.bossPool, creditPool);
  assert.equal(pool.hp, 40);
  const seen = [];
  const kills = [];
  h.b.on('damageApplied', ({ target: victim, hpRemoved, liveHpRemoved }) => {
    if (victim === target) seen.push([hpRemoved, liveHpRemoved]);
  });
  h.b.on('kill', ({ victim, killer }) => kills.push([victim.id, killer.id]));
  assert.equal(hit(a, 6), 6);
  assert.equal(pool.hp, 40);
  assert.ok(target.alive);
  assert.equal(creditPool.cum, 6);
  assert.equal(target.mem.followUpKo, 50);
  assert.equal(executions().length, 0);
  assert.equal(hit(otherOp, 955, { type: 'true' }), 955);
  assert.deepEqual(seen, [
    [6, 0],
    [955, 1],
  ]);
  assert.equal(creditPool.cum, 1000);
  assert.equal(pool.hp, 0);
  assert.equal(target.alive, false);
  assert.equal(target.mem.followUpKo, undefined);
  assert.deepEqual(kills, [[target.id, otherOp.id]]);
  assert.equal(executions().length, 1);
  assert.equal(h.result().perPlayer.p1.bossDamage, 40);
  assert.equal(h.result().perPlayer.p1.damageDealt, 1000);
  assert.deepEqual(h.b.errors, []);
});
