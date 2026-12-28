import { HUNTERS, BOUNTY, SPECIAL_BOUNTY, HUNT_REWARDS, isHunterTicket } from '../../shared/stellaronHunters.js';
import { planUnite } from '../../server/match/unite.js';
import { validateClientResult } from '../../server/match/fields.js';
import { createRegistry } from '../../server/match/effectsMeta.js';
import { normalizePersonalChoice, shopBlockReason } from '../../public/js/ui/gameLogic.js';
import { packPlugin } from '../../server/plugins/pack.js';
import { createPluginRegistry } from '../../server/plugins/registry.js';
import { test } from 'node:test';
import { prepareElation, settleElation, startMiracleLog } from '../../server/match/elation.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../../server/data.js';
import { fixture } from '../helpers/contentFixtures.js';
import { buildContentSet, contentSetFiles } from '../../server/plugins/contentSet.js';
import { GameData } from '../../server/match/gamedata.js';
import { applyGirlsBandSolo, computeBonds } from '../../server/match/bondsMeta.js';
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
import { formatBondEffect, parseRichText, richTextPlain } from '../../public/js/ui/richText.js';
import { fillShowTags } from '../../public/js/ui/showTags.js';
import { createDataStore } from '../../public/js/data.js';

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
    if (character.name === '星神阿哈') {
      assert.match(
        operator?.trait.desc,
        /^<获得时>获得1次免费特殊刷新。下次手动刷新商店时，所有格子均出现「欢愉神迹」/,
      );
      assert.ok(operator.trait.desc.endsWith(templateDescriptions[character.template]));
    } else assert.equal(operator?.trait.desc, templateDescriptions[character.template]);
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

test('Heal bond composes the six roster members, standalone members and localized layer tooltip', async (t) => {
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
    ['en', 'Heal', ['<2 Members>', '<3 Members>']],
    ['ja', '治癒', ['<2人>', '<3人>']],
    ['ko', '치유', ['<2명>', '<3명>']],
    ['zh-TW', '治療', ['<2人口>', '<3人口>']],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(bond.name, name);
    for (const field of ['desc', 'descRaw', 'effectDesc', 'effectDescRaw']) {
      assert.ok(bond[field].includes(name), field + ': ' + name);
      if (lang === 'en') assert.doesNotMatch(bond[field], /\bHealing\b/);
    }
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

test('Heal bond: two-member HP bonus and three-member per-source healing on the actual field', (t) => {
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
  for (const [sourceData, layers, maxHp, healRatio] of [
    [new DataSource(data), 1, 2650.2, 0.1612],
    [new DataSource({ enemies: {} }, new DataSource(data)), 0, 2625, 0.16],
  ]) {
    const real = makeBattle({
      data: sourceData,
      autoFinish: false,
      units: [unit(actualHealerRec.chessId, 1, 10, 4)],
      bonds: { [id]: { count: 3, active: true, tier: 2, layers } },
    });
    real.step();
    assert.equal(real.unit(1).base.maxHp, 2100);
    const source = real.unit(1);
    close(source.s.maxHp, maxHp);
    source.atkCd = 999;
    assert.ok(real.b.alliesInGrid(source).includes(source));
    source.hp = 1;
    const rate = source.s.atk * healRatio;
    real.step(29);
    close(source.hp, 1 + rate);
    close(source.stats.heal, rate);
    assert.deepEqual(real.b.errors, []);
  }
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

test('Elation rolls at most one paid cover, protects the underlying shop and reserves special rolls for Aha', (t) => {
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

  const id = 'bond_x_currency_protocol_elation';
  const activate = (tier) => (ps.bonds[id] = { active: true, tier, count: tier === 1 ? 3 : 5, layers: 0 });
  const covers = () => ps.privateView().shop.slots.filter((s) => s?.miracle);
  let hit = false;
  const chance = t.mock.method(ps.m.rngShop, 'chance', (probability) => {
    assert.equal(probability, 0.25);
    return hit;
  });
  const log = () => ps.privateView().shop.miracleLog;
  const roll = () => {
    const before = chance.mock.callCount();
    ps.rollShop();
    assert.equal(chance.mock.callCount(), before + 1);
    assert.equal(covers().length, Number(hit));
  };
  activate(1);
  assert.deepEqual(log(), []);
  roll();
  hit = true;
  for (let n = 0; n < 30; n++) {
    roll();
    assert.equal(covers().length, 1);
    assert.equal(covers()[0].miracle.grade, 3);
    assert.ok(!covers()[0].miracle.items);
  }
  activate(2);
  const grades = new Set();
  for (let n = 0; n < 50; n++) {
    roll();
    grades.add(covers()[0].miracle.grade);
  }
  assert.deepEqual([...grades].sort(), [3, 5]);
  const slot = ps.shop.slots.findIndex((s) => s?.miracle);
  const original = ps.shop.slots[slot],
    serial = original.miracle.serial;
  original.miracle.id = 'treat';
  const buy = () => h.m.handle('p_0', { t: 'g.miracle', slot, serial });
  ps.funds = 1;
  assert.ok(ps.buy(slot).error);
  assert.ok(buy().error);
  assert.equal(ps.funds, 1);
  assert.deepEqual(log(), []);
  ps.funds = 2;
  assert.deepEqual(buy(), { ok: true });
  assert.equal(ps.funds, 4);
  assert.equal(ps.shop.slots[slot], original);
  assert.ok(!original.sold && !original.miracle);
  assert.ok(buy().error);
  assert.equal(ps.funds, 4);
  hit = false;
  const aha = ps.gd.visibleChess.find((cid) => ps.gd.chess(cid).name === '星神阿哈');
  assert.ok(aha);
  ps.shop.freeRefreshes = 0;
  ps.acquireChess(aha);
  assert.equal(ps.shop.freeRefreshes, 1);
  assert.equal(ps.privateView().shop.refreshPrice, 0);
  ps.funds = 0;
  assert.ok(ps.refresh().ok);
  assert.equal(ps.funds, 0);
  assert.equal(ps.elation.special, 0);
  assert.equal(ps.shop.freeRefreshes, 0);
  assert.equal(ps.privateView().shop.refreshPrice, ps.gd.refreshPrice);
  ps.funds = 5;
  assert.equal(covers().length, ps.shop.slots.length);
  for (const [index, card, gain] of [
    [0, 'rest', 2],
    [1, 'sleep', 5],
  ]) {
    ps.lp = 28;
    const offer = ps.shop.slots[index].miracle;
    offer.id = card;
    const intent = { t: 'g.miracle', slot: index, serial: offer.serial };
    assert.ok(h.m.handle('p_0', intent).ok);
    assert.equal(ps.privateView().lp, 28 + gain);
    assert.equal(h.m.publicView().players[0].lp, 28 + gain);
    assert.ok(h.m.handle('p_0', intent).error);
    assert.equal(ps.lp, 28 + gain);
  }
  ps.shop.freeRefreshes = 1;
  ps.acquireChess(aha);
  assert.equal(ps.shop.freeRefreshes, 2);
  ps.funds = 5;
  assert.ok(ps.refresh().ok);
  assert.equal(ps.funds, 5);
  assert.equal(ps.shop.freeRefreshes, 1);
  assert.equal(covers().length, ps.shop.slots.length);
  assert.equal(ps.elation.special, 0);
  activate(1);
  assert.deepEqual(
    log().map((r) => r.id),
    ['treat', 'rest', 'sleep'],
  );
  const purchase = (index, card) => {
    const offer = ps.shop.slots[index].miracle;
    offer.id = card;
    assert.ok(h.m.handle('p_0', { t: 'g.miracle', slot: index, serial: offer.serial }).ok);
  };
  ps.funds = 30;
  purchase(0, 'champagne');
  purchase(1, 'strike');
  purchase(2, 'twin');
  purchase(3, 'rebate');
  delete ps.bonds[id];
  assert.deepEqual(
    log()
      .slice(-4)
      .map((r) => r.status),
    ['perfect', 'battle', 'purchase', 'rebate'],
  );
  assert.equal(log().at(-4).description, '若完美通关下场战斗，获得3金币。');
  assert.ok(ps.buy(2).ok);
  assert.equal(log().at(-2).status, 'done');
  ps.rollShop();
  assert.equal(log().at(-1).status, 'expired');
  assert.equal(settleElation(ps, true), 3);
  delete ps.bonds[id];
  assert.equal(log(), undefined);
  activate(1);
  assert.equal(log().at(-4).status, 'done');
  startMiracleLog(ps);
  assert.deepEqual(log(), []);
  ps.elation.previous = [aha];
  hit = true;
  ps.rollShop();
  purchase(
    ps.shop.slots.findIndex((s) => s?.miracle),
    'encore',
  );
  delete ps.bonds[id];
  assert.equal(log()[0].remaining, 2);
  startMiracleLog(ps);
  for (const slot of ps.shop.slots) if (slot) slot.frozen = true;
  const pick = t.mock.method(ps.m.rngShop, 'pick');
  ps.rollShop({ keepFrozen: true });
  assert.equal(pick.mock.calls.filter((c) => c.arguments[0] === ps.elation.log[0].ids).length, 0);
  assert.equal(ps.elation.log[0].remaining, 2);
  assert.equal(log()[0].remaining, 2);
  ps.rollShop();
  assert.ok(ps.shop.slots.some((s) => s?.id === aha));
  assert.equal(log()[0].remaining, 1);
  ps.rollShop();
  assert.equal(log(), undefined);
  activate(1);
  assert.equal(log()[0].status, 'done');
  assert.deepEqual(h.logs.error, []);
});

test('Elation preserves all frozen Purple and Gold characters, then restores the ordinary shop', (t) => {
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
  const normal = ps.gd.shopSlots(ps.shop.level);
  assert.ok(normal.item > 0);
  for (const [card, tier] of [
    ['purple', 4],
    ['gold', 5],
  ]) {
    ps.funds = 30;
    ps.shop.slots[0].miracle = { id: card, serial: tier };
    assert.ok(h.m.handle('p_0', { t: 'g.miracle', slot: 0, serial: tier }).ok);
    assert.deepEqual(ps.shop.layout, { chess: normal.chess + normal.item, item: 0 });
    assert.ok(ps.shop.slots.every((s) => s.kind === 'chess' && ps.gd.tierOf(s.id) === tier));
    const before = ps.shop.slots.map((s) => s.id);
    ps.shop.frozen = true;
    for (const s of ps.shop.slots) s.frozen = true;
    ps.endPrep();
    ps.startRound(2);
    assert.deepEqual(
      ps.shop.slots.map((s) => s.id),
      before,
    );
    assert.deepEqual(ps.shop.layout, { chess: normal.chess + normal.item, item: 0 });
    assert.ok(ps.shop.slots.every((s) => s.kind === 'chess' && !s.frozen));
    ps.rollShop({ manual: true });
    assert.deepEqual(ps.shop.layout, normal);
    assert.equal(ps.shop.slots[normal.chess]?.kind, 'item');
  }
});

test('Elation Encore consumes each purchase using its own previous lineup', (t) => {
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
  prepareElation(ps);
  const [a, b] = ps.gd.visibleChess.filter((id) => !ps.gd.isGolden(id));
  assert.notEqual(a, b);
  const buy = (id, serial) => {
    ps.funds = 30;
    ps.elation.previous = [id];
    ps.shop.slots[0].miracle = { id: 'encore', serial };
    assert.ok(h.m.handle('p_0', { t: 'g.miracle', slot: 0, serial }).ok);
  };
  buy(a, 1);
  ps.rollShop();
  assert.equal(ps.shop.slots[0].id, a);
  assert.equal(ps.elation.log[0].remaining, 1);
  buy(b, 2);
  startMiracleLog(ps);
  ps.rollShop();
  assert.equal(ps.shop.slots[0].id, a);
  assert.equal(ps.elation.log[0].status, 'done');
  assert.equal(ps.elation.log[1].remaining, 2);
  ps.rollShop();
  assert.equal(ps.shop.slots[0].id, b);
  assert.equal(ps.elation.log[1].remaining, 1);
  ps.rollShop();
  assert.equal(ps.shop.slots[0].id, b);
  assert.equal(ps.elation.log[1].status, 'done');
});

test('Elation converts damage from live shared SP, ignores defenses and boosts but pays shields', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_elation';
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    bonds: { [id]: { active: true, tier: 2, layers: 30, count: 5 } },
    units: ['火花', '花火', '景元'].map((name, i) => ({
      chessId: Object.values(data.chess).find((c) => c.name === name && !c.isGolden).chessId,
      uid: i + 1,
      row: 10,
      col: i + 1,
    })),
  });
  h.step();
  const b = h.b,
    team = b.elation.teams.get('p1');
  const a = h.unit(1),
    other = h.unit(2),
    outsider = h.unit(3);
  const target = h.spawn('enemy_1422_lrsldr', { pos: [1, 1], mods: { hpMul: 1000, speedMul: 0, atkMul: 0 } });
  a.skill.setSpTotal(0);
  team.points = 0;
  a.skill.gainSp(10, 'talent');
  outsider.skill.gainSp(10, 'talent');
  assert.equal(team.points, 10);
  b.emit('hsr:ahaMoment', { ownerId: a.ownerId, duration: 14.3 });
  b.addBuff(other, { key: 'boost', mods: { dmgDealtMul: 3 } });
  b.addBuff(target, { key: 'barrier', shield: 100, mods: { defFlat: 5000, resFlat: 90, dmgTakenMul: 2 } });
  const hit = (type) => b.dealDamage({ source: other, target, type, amount: 5, isAttack: true });
  assert.ok(Math.abs(hit('phys') - ((830 * 33) / 31 - 100)) < 1e-6);
  a.skill.gainSp(1, 'talent');
  assert.ok(Math.abs(hit('arts') - (830 * 333) / 311) < 1e-6);
  b.emit('hsr:ahaMoment', { ownerId: a.ownerId, duration: 1 });
  assert.equal(team.points, 5.5);
  team.points = 300;
  assert.equal(hit('arts'), 1660);
  assert.equal(b.dealDamage({ source: other, target, type: 'arts', amount: 5, isSkill: true }), 1660);
  // These non-attack paths must retain normal damage calculations during Aha Instant.
  for (const extra of [{ isSkill: true, tags: ['skill', 'dot'] }, { isAttack: true, tags: ['periodic'] }, {}]) {
    const request = { source: other, target, type: 'arts', amount: 0.01, ...extra };
    const until = team.until;
    const during = b.dealDamage(request);
    team.until = 0;
    const outside = b.dealDamage(request);
    team.until = until;
    assert.ok(during < 1);
    assert.equal(during, outside);
  }
  team.points = 300000;
  const high = hit('phys');
  assert.ok(high > 2488 && high < 2490);
  team.tier = 1;
  b.time += 1.1;
  hit('phys');
  assert.equal(team.points, 0);
  assert.equal(b.dealDamage({ source: other, target, type: 'arts', amount: 5, tags: ['elation'] }), 830);
  assert.deepEqual(b.errors, []);
});

test('Elation battle miracles apply on deployment and normal enemy spawn', (t) => {
  const { data } = composed(t);
  const chessId = Object.values(data.chess).find((c) => c.name === '三月七·存护' && !c.isGolden).chessId;
  const run = (elation) => {
    const h = makeBattle({
      data: new DataSource(data),
      autoFinish: false,
      players: [
        {
          playerId: 'p1',
          seat: 0,
          side: 'L',
          colOffset: 0,
          units: [{ chessId, uid: 1, row: 10, col: 1 }],
          bonds: {},
          elation,
        },
      ],
    });
    h.step();
    const enemy = h.spawn('enemy_1422_lrsldr', { pos: [1, 1] });
    assert.deepEqual(h.b.errors, []);
    const unit = h.unit(1);
    if (elation) {
      assert.ok(unit.findBuff('elation:shield'));
      const { dmgDealtMul, dmgTakenMul } = unit.s;
      h.b.kill(unit);
      assert.ok(h.b.redeploy(unit, { free: true }));
      assert.equal(unit.s.dmgDealtMul, dmgDealtMul);
      assert.equal(unit.s.dmgTakenMul, dmgTakenMul);
      assert.ok(!unit.findBuff('elation:shield'));
    }
    return [h.unit(1).s.dmgDealtMul, h.unit(1).s.dmgTakenMul, enemy.s.maxHp, enemy.hp];
  };
  const base = run(undefined);
  const modified = run({ transfer: 1, guard: 1, strike: 1, shield: 1 });
  for (const [i, ratio] of [1.05, 0.95 * 0.9, 0.9, 0.9].entries())
    assert.ok(Math.abs(modified[i] - base[i] * ratio) < 1e-6, JSON.stringify({ base, modified, i }));
});

test('AoE ATK spreads one debuff, keeps DoT clocks independent and pays fixed True DMG', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_area_attack';
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    bonds: { [id]: { active: true, tier: 3, count: 5, layers: 30 } },
    units: ['椒丘', '景元'].map((name, i) => ({
      chessId: Object.values(data.chess).find((c) => c.name === name && !c.isGolden).chessId,
      uid: i + 1,
      row: 10,
      col: i + 1,
    })),
  });
  h.step();
  const b = h.b,
    op = h.unit(1),
    other = h.unit(2);
  const spawn = (col, tag) =>
    h.spawn('enemy_1422_lrsldr', { pos: [1, col], tag, mods: { hpMul: 1000, speedMul: 0, atkMul: 0 } });
  const a = spawn(1),
    near = spawn(2),
    boss = spawn(8, 'boss');
  const state = b.getPlayer(op.ownerId).bonds[id];
  assert.ok(Math.abs(other.findBuff('bond:areaAttack:atk').mods.atkPct - 0.41) < 1e-8);
  const hit = (u = op, extra = {}) => b.dealDamage(u, a, { amount: 10, type: 'arts', isAttack: true, ...extra });
  const payouts = [];
  b.on('damageApplied', ({ dmg, credit, hpRemoved }) => {
    if (dmg.tags.includes('hsr:areaAttack')) {
      assert.equal(credit, op);
      payouts.push(hpRemoved);
    }
  });
  const spreadKeys = [];
  b.on('debuffApplied', ({ buff, spread }) => {
    if (spread) spreadKeys.push(buff.key);
  });
  const applied = [];
  b.on('statusApplied', (c) => applied.push(c.target));
  const chance = b.rng.chance.bind(b.rng);
  let roll = false;
  b.rng.chance = (p) => (p === 0.2 ? roll : chance(p));
  b.applyStatus(a, 'slow', { source: other, duration: 8, value: 0.65 });
  assert.equal(a.findBuff('slow').timeLeft, 10);
  a.findBuff('slow').timeLeft = 6;
  b.applyStatus(near, 'slow', { source: other, duration: 2 });
  b.addBuff(boss, { key: 'shield', shield: 1000, shieldHits: 2 });
  b.addBuff(boss, { key: 'mark', source: other, duration: 8, mods: { dmgTakenMul: 2 } });
  b.addBuff(boss, { key: 'neutral', source: other, duration: 8, debuff: false });
  assert.equal(boss.findBuff('neutral').timeLeft, 8);
  assert.equal(boss.findBuff('mark').timeLeft, 10);
  hit();
  roll = true;
  hit(other);
  hit(op, { type: 'true' });
  hit(op, { tags: ['dot'], isSkill: true });
  assert.deepEqual(payouts, []);
  hit();
  assert.equal(applied.at(-1), boss);
  assert.equal(boss.findBuff('slow').timeLeft, 6);
  assert.equal(boss.findBuff('slow').data.value, 0.65);
  assert.equal(boss.findBuff('shield').shieldHits, 2);
  assert.deepEqual(payouts, [420]);
  const spreads = () => b._evq.filter((e) => e[0] === 'fx' && e[1] === 'areaAttackSpread');
  assert.equal(spreads().length, 1);
  assert.deepEqual(spreads()[0][4], { id: boss.id, from: a.id, startX: a.x, startY: a.y, n: 2 });
  b.removeBuff(a, 'slow');
  boss.isBoss = false;
  boss.def = { ...boss.def, rank: 'NORMAL' };
  b.addBuff(a, { key: 'custom', source: other, duration: 4, mods: { aspd: -10 } });
  hit(op, { isSkill: true, isAttack: false });
  assert.equal(near.findBuff('custom').timeLeft, 5);
  b.removeBuff(a, 'custom');
  const dot = b.applyDot(a, { key: 'burn', source: other, ticks: 4, interval: 1, amount: 20 });
  assert.ok(Math.abs(dot.timeLeft - 5 - b.dt) < 1e-8);
  b.time += 1;
  b._tickBuffs(1, [a]);
  hit();
  const copy = near.findBuff('burn');
  assert.ok(copy && copy !== dot);
  assert.ok(Math.abs(copy.timeLeft - dot.timeLeft) < 1e-8);
  const ticks = [];
  b.on('damageApplied', ({ target, dmg }) => {
    if (dmg.tags.includes('dot')) ticks.push(target.id);
  });
  for (let i = 0; i < 4; i++) {
    b.time += 1;
    b._tickBuffs(1, [a, near]);
  }
  assert.deepEqual(ticks, Array(4).fill([a.id, near.id]).flat());
  assert.ok(!a.findBuff('burn') && !near.findBuff('burn'));
  state.tier = 2;
  b.applyStatus(a, 'stun', { duration: 4 });
  assert.equal(a.findBuff('stun').timeLeft, 4);
  hit();
  assert.equal(payouts.at(-1), 360);
  state.tier = 1;
  hit();
  assert.equal(payouts.length, 4);
  assert.deepEqual(spreadKeys, ['slow', 'custom', 'burn', 'stun']);
  state.tier = 3;
  b.removeBuff(a, 'stun');
  b.addBuff(a, { key: 'notNegative', source: op, tags: ['notDebuff'], duration: 4 });
  hit();
  assert.equal(payouts.length, 4);
  b.applyStatus(a, 'stun', { source: other, duration: 4 });
  near.def = { ...near.def, immune: new Set(['stun']) };
  hit();
  assert.equal(spreads().length, 4);
  assert.equal(spreads().at(-1)[4].n, 0);
  assert.equal(payouts.length, 4);
  b.removeBuff(a, 'stun');
  b.addBuff(a, { key: 'unsafeStateful', source: op, duration: 4, onRemove() {} });
  hit();
  assert.equal(near.findBuff('unsafeStateful'), null);
  assert.equal(payouts.length, 4, 'a callback-bearing effect without a target-specific handler cannot spread');
});

test('Defender bond composes the six roster members and localized layer tooltip', async (t) => {
  const id = 'bond_x_currency_protocol_guard';
  const set = composed(t, [], true);
  const records = Object.values(set.data.chess);
  const members = records.filter(
    (c) => c.charId.startsWith('char_x_currency_roster_test_') && !c.isGolden && c.bonds.includes(id),
  );
  assert.deepEqual(members.map((c) => c.charId.slice(-3)).sort(), ['007', '022', '024', '037', '052', '060']);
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
    ['zh', '守护', ['<2人口>', '<3人口>']],
    ['en', 'Defender', ['<2 Members>', '<3 Members>']],
    ['ja', '守護', ['<2人>', '<3人>']],
    ['ko', '수호', ['<2명>', '<3명>']],
    ['zh-TW', '守護', ['<2人口>', '<3人口>']],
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
    checkRich(bond.descRaw, bond.desc, ['25%', '1.2%', '2', '0.01']);
    for (const [layers, def, duration] of [
      [0, '25.0%', '2.00'],
      [1, '26.2%', '2.01'],
      [30, '61.0%', '2.30'],
    ]) {
      const text = formatBondEffect(bond, layers);
      assert.doesNotMatch(text, /\{\d+[:}]/);
      checkRich(text, formatBondEffect({ ...bond, effectDescRaw: undefined }, layers), [def, duration]);
    }
  }
});

test('Defender shares field DEF but redeploys each own character only on their first knock-out', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_guard';
  const outsider = chessRec({ id: 'outsider', stats: { maxHp: 1000, def: 100, cost: 0 }, skill: null });
  const source = new DataSource({ ...data, chess: { ...data.chess, outsider } });
  const unit = (uid) => ({ chessId: 'outsider', uid, row: 10, col: uid + 3 });
  function field(tier, layers) {
    const h = makeBattle({
      data: source,
      autoFinish: false,
      players: [
        {
          playerId: 'own',
          side: 'L',
          seat: 0,
          bonds: { [id]: { active: tier > 0, tier, layers, count: tier + 1 } },
          units: [unit(1), unit(2)],
        },
        { playerId: 'partner', side: 'R', seat: 1, bonds: {}, units: [unit(3)] },
      ],
    });
    h.step();
    return h;
  }
  for (const [tier, def] of [
    [0, 100],
    [1, 125],
  ]) {
    const h = field(tier, 0);
    assert.equal(h.unit(1).s.def, def);
    h.b.kill(h.unit(1));
    assert.equal(h.unit(1).alive, false);
  }
  const h = field(2, 0);
  h.b.players[0].bonds[id].layers = 30;
  h.step();
  const [a, b, partner] = [1, 2, 3].map((uid) => h.unit(uid));
  for (const u of [a, b, partner]) assert.ok(Math.abs(u.s.def - 161) < 1e-6, u.s.def);
  h.b.kill(partner);
  assert.equal(partner.alive, false);
  h.b.retreat(b);
  assert.equal(b.alive, false);
  assert.ok(h.b.redeploy(b, { free: true }));
  for (const u of [a, b]) {
    const seq = u.deploySeq;
    h.b.kill(u);
    assert.ok(u.deploySeq > seq);
    assert.equal(u.hp, 1000);
    assert.ok(u.s.flags.invulnerable);
    h.b.dealDamage({ target: u, source: null, type: 'true', amount: 100 });
    assert.equal(u.hp, 1000);
    for (const key of ['stun', 'freeze', 'sleep', 'levitate', 'palsy'])
      assert.equal(h.b.applyStatus(u, key, { duration: 1 }), false);
    assert.ok(h.b.applyStatus(u, 'cold', { duration: 1 }));
  }
  h.run(2.2);
  assert.ok(a.s.flags.invulnerable);
  h.run(0.2);
  assert.ok(!a.s.flags.invulnerable);
  assert.ok(h.b.applyStatus(a, 'stun', { duration: 1 }));
  h.b.kill(a);
  assert.equal(a.alive, false);
  assert.deepEqual(h.b.errors, []);

  // An existing higher-priority revival still receives Defender protection without another redeploy.
  const prior = field(2, 0);
  const saved = prior.unit(1);
  let deploys = 0;
  prior.b.on('deploy', ({ unit }) => {
    if (unit === saved) deploys++;
  });
  prior.b.on(
    'death',
    (event) => {
      if (event.unit === saved && prior.b.redeploy(saved, { free: true })) event.revivedBy = 'prior';
    },
    { priority: 11, once: true },
  );
  prior.b.kill(saved);
  assert.equal(saved.alive, true);
  assert.equal(deploys, 1);
  assert.ok(saved.s.flags.invulnerable);
  assert.equal(prior.hooksOf('death').find((event) => event.unit === saved).revivedBy, 'prior');
  prior.b.kill(saved);
  assert.equal(saved.alive, false);
  assert.equal(deploys, 1);
  assert.deepEqual(prior.b.errors, []);
});

test('Defender reads its tiers through an enemy-only or partial-bond DataSource overlay', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_guard';
  const outsider = chessRec({ id: 'outsider', stats: { maxHp: 1000, def: 100, cost: 0 }, skill: null });
  const fallback = new DataSource({ ...data, chess: { ...data.chess, outsider } });
  for (const overlay of [{ enemies: { dummy: enemyRec({ key: 'dummy' }) } }, { bonds: { unrelated: {} } }]) {
    const h = makeBattle({
      data: new DataSource(overlay, fallback),
      autoFinish: false,
      bonds: { [id]: { active: true, tier: 2, layers: 30, count: 3 } },
      units: [{ chessId: 'outsider', row: 10, col: 5 }],
    });
    h.b.start();
    const unit = h.unit('outsider');
    assert.ok(Math.abs(unit.s.def - 161) < 1e-6);
    h.b.kill(unit);
    assert.equal(unit.alive, true);
    assert.ok(unit.s.flags.invulnerable);
    h.run(2.2);
    assert.ok(unit.s.flags.invulnerable);
    h.run(0.2);
    assert.ok(!unit.s.flags.invulnerable);
    h.b.kill(unit);
    assert.equal(unit.alive, false);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Defender redeploys Hyacine only after Little Ica has been retired', (t) => {
  const { data } = composed(t, ['hsr-hyacine']);
  const id = 'bond_x_currency_protocol_guard';
  for (const elite of [false, true]) {
    const chessId = 'chess_x_hsr_hyacine_one_' + (elite ? 'b' : 'a');
    const h = makeBattle({
      data: new DataSource(data),
      autoFinish: false,
      bonds: { [id]: { active: true, tier: 2, layers: 30, count: 3 } },
      units: [
        { chessId, row: 10, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_x_currency_roster_test_007_a', row: 10, col: 6, dir: 'RIGHT' },
      ],
    });
    h.b.start();
    const hyacine = h.unit(chessId);
    const ally = h.unit('chess_x_currency_roster_test_007_a');
    const foe = h.spawn('dummy', {
      pos: [10, 9],
      routeIndex: 0,
      def: enemyRec({ key: 'dummy', hp: 50000, speed: 0, atk: 0 }),
    });
    const companions = () =>
      h.b.allyUnits.filter((u) => u.ownerUnit === hyacine && u.defId === 'token_x_hsr_hyacine_ica' && u.alive);
    const [oldIca] = companions();
    assert.ok(oldIca);
    assert.equal(companions().length, 1);

    const time = h.b.time;
    let deploys = 0;
    h.b.on('deploy', ({ unit }) => {
      if (unit === hyacine) deploys++;
    });
    h.b.kill(hyacine, foe);
    assert.equal(h.b.time, time);
    assert.equal(deploys, 1);
    assert.equal(hyacine.alive, true);
    assert.ok(hyacine.s.flags.invulnerable);
    assert.equal(oldIca.alive, false);
    assert.equal(companions().length, 1);
    const [newIca] = companions();
    assert.notEqual(newIca, oldIca);

    // Observe the actual damage settlement and Little Ica's rescue, not a hand-fired hook.
    const hp = ally.hp;
    const rescue = hyacine.maxHp * (elite ? 0.05 : 0.04);
    h.b.dealDamage({ source: foe, target: ally, amount: 400, type: 'true' });
    assert.ok(Math.abs(ally.hp - (hp - 400 + rescue)) < 1e-6);
    hyacine.atkCd = 100;
    ally.atkCd = 100;
    h.run(2.4);
    assert.ok(!hyacine.s.flags.invulnerable);
    h.b.kill(hyacine, foe);
    assert.equal(hyacine.alive, false);
    assert.equal(newIca.alive, false);
    assert.equal(companions().length, 0);
    assert.deepEqual(h.b.errors, []);
  }
});

for (const [swapBond, effectId] of [
  ['kazimierzShip', 'bondeffect_kazimierz_2'],
  ['egirShip', 'bondeffect_egir_2'],
]) {
  test(`Defender reserves the first knock-out before the V3 ${swapBond} bench swap`, (t) => {
    const { data } = composed(t);
    const defender = 'bond_x_currency_protocol_guard';
    assert.ok(data.bonds[swapBond]);
    if (swapBond === 'kazimierzShip') assert.equal(data.bonds[swapBond].effectId, effectId);
    const pieces = Array.from({ length: 9 }, (_, i) =>
      chessRec({
        id: 'mixed_' + i,
        bonds: [i < 6 ? swapBond : defender],
        stats: { cost: 0 },
        skill: null,
      }),
    );
    const reserve = chessRec({ id: 'mixed_reserve', bonds: [swapBond], stats: { cost: 0 }, skill: null });
    const source = {
      ...data,
      bonds: { ...data.bonds, [swapBond]: { ...data.bonds[swapBond], effectId } },
      chess: { ...data.chess, ...Object.fromEntries([...pieces, reserve].map((p) => [p.chessId, p])) },
    };
    setGameData(source);
    t.after(() => setGameData(null));
    const h = makeBattle({
      data: new DataSource(source),
      autoFinish: false,
      players: [
        {
          playerId: 'p1',
          side: 'L',
          seat: 0,
          bonds: {
            [defender]: { count: 3, active: true, tier: 2, layers: 30 },
            [swapBond]: { count: 6, active: true, tier: 2, layers: 0 },
          },
          contentInfo: {
            handPieces: [{ slot: 3, id: reserve.chessId, bonds: [swapBond], position: 'MELEE' }],
          },
          units: pieces.map((p, i) => ({ chessId: p.chessId, row: 10 + Math.floor(i / 6), col: 3 + (i % 6) })),
        },
      ],
    });
    h.b.start();
    const u = h.unit(pieces[0].chessId);
    assert.ok(u.alive && u.deployed);
    const reserveOnField = () => h.b.allyUnits.some((a) => a.defId === reserve.chessId && a.alive);
    const time = h.b.time;
    h.b.kill(u);
    assert.equal(h.b.time, time);
    assert.ok(u.alive && u.deployed && !u.removed);
    assert.ok(u.s.flags.invulnerable);
    assert.equal(reserveOnField(), false);
    const event = h.hooksOf('death').find((event) => event.unit === u);
    assert.equal(event.revivedBy, 'defender');
    assert.equal(event.revivePending, undefined);
    h.run(2.4);
    assert.ok(!u.s.flags.invulnerable);
    h.b.kill(u);
    assert.equal(u.alive, false);
    assert.equal(u.removed, true);
    assert.equal(reserveOnField(), true);
    assert.deepEqual(h.b.errors, []);
  });
}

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

test('Summon activates from distinct deployed members and only buffs declared summons', (t) => {
  const set = composed(t);
  const id = 'bond_x_currency_protocol_summon';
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
  const members = Object.values(set.data.chess).filter(
    (c) => !c.isGolden && c.bonds?.includes(id) && c.charId.startsWith('char_x_currency_roster_test_'),
  );
  const deploy = ({ chessId }) => give(h.m, ps, chessId, 'board', legalTileFor(h.m, ps, chessId));
  deploy(members[0]);
  assert.equal(ps.bonds[id].tier, 0);
  deploy(members[1]);
  assert.equal(ps.bonds[id].tier, 1);
  const input = ps.battleInput();
  deploy(members[2]);
  assert.equal(ps.bonds[id].tier, 2);
  const field = makeBattle({ data: new DataSource(set.data), players: [input], autoFinish: false });
  field.step();
  const b = field.b,
    owner = b.allyUnits[0];
  const token = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/hsr-aglaea/data/token.json'), 'utf8')).entries[0]
    .value;
  const spawn = (def, col) =>
    b.spawnToken(owner, token.tokenId, 10, col, { def, companion: true, position: { x: owner.x, y: owner.y } });
  const sprite = spawn(token, 3),
    device = spawn({ ...token, kind: 'device' }, 4),
    unknown = spawn({ ...token, kind: undefined }, 5);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
  const control = makeBattle({
    data: new DataSource(set.data),
    players: [{ ...input, bonds: { ...input.bonds, [id]: { active: false, tier: 0, count: 1, layers: 0 } } }],
    autoFinish: false,
  });
  control.step();
  const unbuffed = control.b.allyUnits[0];
  close(owner.s.maxHp, unbuffed.s.maxHp);
  close(owner.s.atk, unbuffed.s.atk);
  const normal = control.b.spawnToken(unbuffed, token.tokenId, 10, 3, {
    def: token,
    companion: true,
    position: { x: unbuffed.x, y: unbuffed.y },
  });
  close(normal.s.atk, 140);
  close(normal.s.maxHp, 1500);
  close(sprite.s.atk, 168);
  close(sprite.s.maxHp, 1800);
  close(sprite.hp, 1800);
  close(device.s.maxHp, 1500);
  close(unknown.s.atk, 140);
  sprite.hp = 900;
  b.getPlayer(owner.ownerId).bonds[id].layers = 30;
  field.step();
  close(sprite.s.maxHp, 2160);
  close(sprite.hp, 1080);
  close(sprite.s.atk, 201.6);
  assert.match(richTextPlain(formatBondEffect(set.data.bonds[id], 60)), /68(?:\.0)?%.*8名/s);
  assert.match(formatBondEffect(set.data.bonds[id], 30), /44(\.0)?%/);
  assert.deepEqual(b.errors, []);
});

test('Summon counts distinct attackers per enemy, caps at 6 + floor(layers / 30) and excludes ship and train', (t) => {
  const { data } = composed(t);
  const id = 'bond_x_currency_protocol_summon';
  const chessId = Object.values(data.chess).find((c) => c.name === '景元' && !c.isGolden).chessId;
  const units = Array.from({ length: 7 }, (_, i) => ({ uid: i + 1, chessId, row: 10, col: i + 1 }));
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        side: 'L',
        units: units.slice(0, 6),
        bonds: {
          [id]: { active: true, tier: 2, count: 3, layers: 29 },
          bond_x_currency_protocol_xianzhou_fleet: { active: true, tier: 1, count: 3, layers: 0 },
        },
        starskiff: { items: [] },
      },
      { playerId: 'p2', seat: 1, side: 'R', units: units.slice(6), bonds: {} },
    ],
  });
  h.step();
  const b = h.b,
    first = h.unit(1);
  const spawn = () => h.spawn('enemy_1422_lrsldr', { pos: [1, 1], mods: { hpMul: 1000, defFlat: 100 } });
  const target = spawn(),
    other = spawn(),
    base = target.s.def;
  const hit = (source, extra = {}) =>
    b.dealDamage({ source, target, type: 'true', amount: 10, isAttack: true, ...extra });
  const check = (n) => {
    assert.ok(Math.abs(target.s.def - base * (1 - 0.03 * n)) < 1e-6, target.s.def + ' vs ' + base + ' at ' + n);
    assert.ok(Math.abs(target.s.dmgDealtMul - (1 - 0.01 * n)) < 1e-6);
  };
  const ship = b.starskiffs[0];
  assert.equal(ship.s.atk, ship.base.atk);
  hit(ship);
  hit(null, { credit: first, tags: ['bond:trailblazeSilverRail'] });
  hit(first, { tags: ['dot'] });
  check(0);
  hit(first);
  hit(first);
  check(1);
  const def = { kind: 'summon', stats: { maxHp: 100, atk: 100 } };
  const spawnPet = (u) => b.spawnToken(u, 'pet', 10, 1, { def, companion: true, position: { x: u.x, y: u.y } });
  b.recordEvents = true;
  const start = b._evq.length;
  const pet = spawnPet(first),
    allyPet = spawnPet(h.unit(7));
  assert.deepEqual(
    b._evq
      .slice(start)
      .filter((e) => e[1] === 'summonEntry')
      .map((e) => e[4].id),
    [pet.id],
  );
  assert.equal(allyPet.s.maxHp, 100);
  hit(pet);
  hit(pet);
  check(2);
  hit(spawnPet(first));
  check(3);
  hit(h.unit(7));
  check(4);
  for (let i = 2; i <= 6; i++) hit(h.unit(i));
  check(6);
  assert.equal(other.s.def, base);
  b.getPlayer('p1').bonds[id].layers = 30;
  h.step();
  check(7);
  assert.deepEqual(b.snapshot().summonCounts, [[target.id, 7, 7]]);
  const counter = b.dealDamage({ source: target, target: first, type: 'true', amount: 100, isAttack: true });
  assert.ok(Math.abs(counter - 93) < 1e-6);
  const physical = b.dealDamage({ source: first, target, type: 'phys', amount: 1000, isAttack: true });
  assert.ok(Math.abs(physical - (1000 - base * 0.79)) < 1e-6);
  assert.deepEqual(b.errors, []);
});

test('Summon weakening spreads through AoE ATK and deduplicates overlapping attackers', (t) => {
  const { data } = composed(t);
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    bonds: {
      bond_x_currency_protocol_area_attack: { active: true, tier: 2, count: 3, layers: 0 },
      bond_x_currency_protocol_summon: { active: true, tier: 2, count: 3, layers: 0 },
    },
    units: ['椒丘', '景元', '瓦尔特'].map((name, i) => ({
      chessId: Object.values(data.chess).find((c) => c.name === name && !c.isGolden).chessId,
      uid: i + 1,
      row: 10,
      col: i + 1,
    })),
  });
  h.step();
  const b = h.b;
  const spawn = (col) => h.spawn('enemy_1422_lrsldr', { pos: [1, col], mods: { hpMul: 1000, defFlat: 100 } });
  const a = spawn(1),
    other = spawn(2);
  const hit = (n, target, type = 'true') => b.dealDamage(h.unit(n), target, { amount: 100, type, isAttack: true });
  hit(1, a);
  hit(2, a);
  hit(2, other);
  hit(3, other);
  const chance = b.rng.chance.bind(b.rng);
  b.rng.chance = (p) => p === 0.2 || chance(p);
  const spread = [];
  b.on('debuffApplied', (e) => {
    if (e.spread) spread.push(e.target.id);
  });
  hit(1, a, 'arts');
  assert.deepEqual(spread, [other.id]);
  hit(1, other);
  assert.deepEqual(a.mem.summonCount, [2, 6]);
  assert.deepEqual(other.mem.summonCount, [3, 6]);
  assert.equal(other.s.dmgDealtMul, 0.97);
  assert.equal(other.findBuff('bond:hsr:summon:weaken').mods.defPct, -0.09);

  // A higher-priority damageApplied listener may kill the victim before Summon runs.
  const dead = spawn(3);
  b.on(
    'damageApplied',
    ({ target }) => {
      if (target === dead) b.kill(target);
    },
    { priority: 100 },
  );
  hit(1, dead);
  assert.equal(dead.alive, false);
  assert.equal(dead.mem.summonCount, undefined);
  const old = other.findBuff('bond:hsr:summon:weaken');
  assert.equal(old.onSpread({ battle: b, unit: other, target: dead, buff: old }), false);
  assert.equal(dead.mem.summonCount, undefined);

  const applications = [];
  b.on('debuffApplied', (e) => {
    if (e.buff.key === 'bond:hsr:summon:weaken') applications.push(e.target.id);
  });
  b.players[0].bonds.bond_x_currency_protocol_summon.layers = 30;
  b.emit('tick', {});
  assert.deepEqual(a.mem.summonCount, [2, 7]);
  assert.deepEqual(other.mem.summonCount, [3, 7]);
  assert.equal(other.findBuff('bond:hsr:summon:weaken'), old);
  assert.deepEqual(applications, []);
  assert.equal(dead.mem.summonCount, undefined);
  assert.deepEqual(b.errors, []);
});

test('Summon live cap is resolved once in all five locales', async (t) => {
  const set = composed(t, [], true);
  const id = 'bond_x_currency_protocol_summon';
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get('i18n/' + lang + '.json').body.toString('utf8')),
  });
  for (const [lang, tail] of [
    ['zh', '每30层'],
    ['en', 'per 30 stacks'],
    ['ja', '30層ごと'],
    ['ko', '30중첩마다'],
    ['zh-TW', '每30層'],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.ok(bond.desc.includes(tail));
    assert.ok(bond.descRaw.includes(tail));
    assert.ok(!bond.effectDesc.includes(tail));
    assert.ok(!bond.effectDescRaw.includes(tail));
    const effect = richTextPlain(formatBondEffect(bond, 60));
    assert.match(effect, /68(?:[.]0)?%/);
    assert.match(effect, /8/);
    assert.ok(!effect.includes(tail));
  }
});

test('Dreamweave counts the five distinct board members through a match and localizes the live share', async (t) => {
  const id = 'bond_x_currency_protocol_dreamweave';
  const set = composed(t, ['hsr-black-swan'], true);
  assert.equal(set.data.bonds[id].isCore, true);
  const { data } = set;
  const match = makeMatch({
    data,
    rules: set.rules,
    mode: 'solo',
    modeId: officialModeId(data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => match.m.dispose());
  match.toPrep(1, { band: match.m.gd.bandIds()[0] });
  const ps = match.ps('p_0');
  const members = Object.values(data.chess).filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.deepEqual(members.map((c) => c.name).sort(), ['长夜月', '黑天鹅', '花火', '大丽花', '黄泉'].sort());
  const deploy = (chessId) => {
    const tile = legalTileFor(match.m, ps, chessId);
    give(match.m, ps, chessId, 'board', tile);
    return tile.join(',');
  };
  deploy(members[0].chessId);
  const duplicate = deploy(members[0].goldenId);
  give(match.m, ps, members[1].chessId, 'hand');
  assert.equal(ps.bonds[id].tier, 0);
  ps.board.delete(duplicate);
  for (const member of members.slice(1, 4)) {
    deploy(member.chessId);
    assert.equal(ps.bonds[id].tier, 1);
  }
  deploy(members[4].chessId);
  assert.equal(ps.bonds[id].tier, 2);
  const h = makeBattle({ data: new DataSource(data), players: [ps.battleInput()] });
  h.step();
  assert.deepEqual(h.b.errors, []);
  assert.equal(h.snapshot().dreamweave.length, 10);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, label] of [
    ['zh', '人口'],
    ['en', ' Members'],
    ['ja', '人'],
    ['ko', '명'],
    ['zh-TW', '人口'],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(richTextPlain(fillShowTags(bond.descRaw, [])), bond.desc);
    const effect = richTextPlain(formatBondEffect(bond, 50));
    assert.ok(effect.startsWith(`<2${label}>`) && effect.includes(`\n<5${label}>`), effect);
    assert.match(effect, /25\.0%/);
  }
});

test('Elation does not put new ordinary Miracles over frozen characters', (t) => {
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
  const id = 'bond_x_currency_protocol_elation';
  const activate = () => (ps.bonds[id] = { active: true, tier: 1, count: 3, layers: 0 });
  t.mock.method(ps.m.rngShop, 'chance', () => true);
  const freeze = () => {
    ps.shop.frozen = true;
    for (const s of ps.shop.slots) if (s) s.frozen = true;
  };
  const covers = () => ps.shop.slots.flatMap((s, i) => (s?.miracle ? [i] : []));
  freeze();
  const before = ps.shop.slots.map((s) => s?.id);
  ps.endPrep();
  activate();
  ps.startRound(2);
  assert.deepEqual(
    ps.shop.slots.map((s) => s?.id),
    before,
  );
  assert.deepEqual(covers(), []);

  // Existing covers on kept slots survive, without drawing another cover.
  const first = ps.shop.slots.findIndex((s) => s?.kind === 'chess');
  assert.ok(first >= 0);
  ps.shop.slots[first].miracle = { id: 'treat', serial: 123 };
  freeze();
  activate();
  ps.rollShop({ keepFrozen: true });
  assert.deepEqual(covers(), [first]);
  assert.deepEqual(ps.shop.slots[first].miracle, { id: 'treat', serial: 123 });

  // With only one fresh character slot, the forced roll can only cover it.
  delete ps.shop.slots[first].miracle;
  const fresh = ps.shop.slots.findIndex((s, i) => i !== first && s?.kind === 'chess');
  assert.ok(fresh >= 0);
  freeze();
  ps.shop.slots[fresh].frozen = false;
  ps.rollShop({ keepFrozen: true });
  assert.deepEqual(covers(), [fresh]);
});

test('Little Giants counts six roster characters, excludes duplicates and shows live bonuses', async (t) => {
  const set = composed(t),
    id = 'bond_x_currency_protocol_little_giants';
  const members = Object.values(set.data.chess).filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.deepEqual(members.map((x) => x.name).sort(), ['克拉拉', '花火', '刻律德菈', '符玄', '藿藿', '缇宝'].sort());
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds: set.data.bonds },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, name, labels] of [
    ['zh', '小小巨人', ['<2人口>', '<3人口>']],
    ['en', 'Little Giants', ['<2 Members>', '<3 Members>']],
    ['ja', '小さな巨人', ['<2人>', '<3人>']],
    ['ko', '작은 거인', ['<2명>', '<3명>']],
    ['zh-TW', '小小巨人', ['<2人口>', '<3人口>']],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[id];
    assert.equal(bond.name, name);
    assert.equal(richTextPlain(bond.descRaw), bond.desc);
    assert.deepEqual(
      parseRichText(bond.effectDescRaw)
        .filter((s) => s.cls?.includes('autochess.dgreen'))
        .map((s) => s.text),
      labels,
    );
    for (const [layers, dmg, protect] of [
      [0, '20.0%', '15.0%'],
      [30, '32.0%', '18.0%'],
      [400, '180.0%', '50.0%'],
    ]) {
      const text = richTextPlain(formatBondEffect(bond, layers));
      assert.ok(text.includes(dmg) && text.includes(protect), text);
    }
  }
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

  deploy('002_a');
  deploy('002_b');
  assert.equal(ps.bonds[id].tier, 0);
  deploy('038_a');
  assert.equal(ps.bonds[id].tier, 1);
  deploy('057_a');
  assert.equal(ps.bonds[id].tier, 2);
});

test('Little Giants expands diagonally, overlaps once, respects stronger Shelter and expires', (t) => {
  const { data } = composed(t),
    id = 'bond_x_currency_protocol_little_giants';
  const units = [
    [10, 3],
    [10, 5],
    [10, 4],
    [9, 4],
    [10, 7],
  ];
  const h = makeBattle({
    data: new DataSource(data),
    autoFinish: false,
    bonds: { [id]: { active: true, tier: 1, count: 2, layers: 0 } },
    units: units.map(([row, col], i) => ({
      row,
      col,
      uid: i + 1,
      chessId: 'chess_x_currency_roster_test_' + (['002', '038'][i] ?? '020') + '_a',
    })),
  });
  h.b.recordEvents = true;
  h.step();
  const b = h.b,
    a = h.unit(1),
    other = h.unit(2),
    target = h.unit(3),
    diagonal = h.unit(4);
  function check(u, dmg, protect) {
    for (const [k, v] of Object.entries({ dmgDealtMul: 1 + dmg, physTakenMul: 1 - protect, artsTakenMul: 1 - protect }))
      assert.ok(Math.abs(u.s[k] - v) < 1e-6, k + ' ' + u.s[k] + ' vs ' + v);
  }
  const gains = () =>
    h
      .eventsOf('fx')
      .filter((e) => e[1] === 'littleGiantsGain')
      .map((e) => e[4].id);
  assert.deepEqual(gains(), [target.id]);
  check(a, 0, 0);
  check(target, 0.2, 0.15);
  check(diagonal, 0, 0);
  const state = b.getPlayer('p1').bonds[id];
  state.tier = 2;
  state.layers = 30;
  h.step();
  check(target, 0.32, 0.18);
  check(diagonal, 0.32, 0.18);
  check(h.unit(5), 0, 0);
  b.applyStrongest(target, 'protect', {
    duration: 0.3,
    value: 0.4,
    mods: (v) => ({ physTakenMul: 1 - v, artsTakenMul: 1 - v }),
  });
  h.step();
  check(target, 0.32, 0.4);
  h.run(0.5);
  check(target, 0.32, 0.18);
  state.layers = 400;
  h.step();
  check(target, 1.8, 0.5);
  assert.deepEqual(gains(), [target.id, diagonal.id]);
  b.kill(a);
  b.kill(other);
  h.run(0.3);
  check(target, 0, 0);
  assert.deepEqual(b.errors, []);
});

function hunterRoom(t, mode = 'solo', clientCombat = false) {
  const { data, rules } = composed(t);
  setGameData(data);
  t.after(() => setGameData(null));
  const h = makeMatch({
    registry: createRegistry(),
    clientCombat,
    headlessSliceMs: 8, // Attach deterministic kill/leak hooks before the first server slice.
    data,
    rules,
    mode,
    modeId: officialModeId(data.config, mode, 'NORMAL'),
    humans: mode === 'solo' ? 1 : 2,
    test: true,
  }).start();
  const m = h.m;
  t.after(() => m.dispose());
  h.toPrep(1, { band: m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const deploy = (id) => {
    const chess = 'chess_x_currency_roster_test_' + id;
    return give(m, ps, chess, 'board', legalTileFor(m, ps, chess));
  };
  const tickets = () => [...ps.hand, ...ps.temp].filter((p) => isHunterTicket(p?.id));
  const equip = (item, target) => m.handle(ps.playerId, { t: 'g.equip', itemUid: item.uid, targetUid: target.uid });
  const pick = (choice, idx) => m.handle(ps.playerId, { t: 'g.choice', choiceId: choice.id, idx });
  return { m, ps, h, deploy, tickets, equip, pick };
}

test('Stellaron Hunters count distinct deployed members and grant consumables only at prep start', (t) => {
  const { m, ps, deploy, tickets, equip, pick } = hunterRoom(t);
  const carrier = deploy('012_a');
  deploy('012_b');
  give(m, ps, 'chess_x_currency_roster_test_001_a');
  m.enterPrep();
  assert.equal(ps.bonds[HUNTERS].count, 1);
  assert.equal(tickets().length, 0);
  deploy('040_a');
  assert.equal(tickets().length, 0);
  m.enterPrep();
  assert.deepEqual(
    tickets()
      .map((p) => p.id)
      .sort(),
    [BOUNTY],
  );
  ps.recompute();
  assert.equal(tickets().length, 1);
  deploy('033_a');
  const chance = m.rngMeta.chance;
  m.rngMeta.chance = () => true;
  m.enterPrep();
  m.rngMeta.chance = chance;
  assert.deepEqual(
    tickets()
      .map((p) => p.id)
      .sort(),
    [BOUNTY, BOUNTY, SPECIAL_BOUNTY],
  );
  const [first, other] = tickets().filter((item) => item.id === BOUNTY);
  assert.equal(equip(first, carrier).ok, true);
  assert.equal(ps.find(first.uid), null);
  assert.equal(carrier.items.length, 0);
  const priv = ps.privateView();
  const choice = priv.personalChoice;
  assert.equal(priv.canReady, false);
  const sp = normalizePersonalChoice({ phase: 'PREP', round: m.round }, priv, ps.playerId);
  assert.equal(sp.name, '悬赏');
  assert.equal(shopBlockReason('ready', { priv, editable: true }), '请先完成悬赏选择');
  assert.equal(new Set(choice.cards.map((c) => c.enemyKey)).size, 3);
  assert.ok(choice.cards.every((c) => c.coin > 0 && m.gd.enemy(c.enemyKey).rank !== 'BOSS'));
  assert.ok(!equip(other, carrier).ok);
  assert.ok(ps.find(other.uid));
  assert.ok(!pick(choice, 3).ok);
  assert.equal(pick(choice, 1).ok, true);
  assert.ok(!pick(choice, 1).ok);
  assert.equal(ps.bounties.length, 1);
  const b = m._normalBattle(ps);
  const target = spawnBounty(b);
  assert.equal(target.defId, choice.cards[1].enemyKey);
  b.kill(target, b.allyUnits[0]);
  b.forceEnd();
  assert.equal(b.result().perPlayer.p_0.coins, choice.cards[1].coin);
  assert.deepEqual(b.errors, []);
  ps.board.clear();
  ps.recompute();
  m.enterPrep();
  assert.deepEqual(
    tickets()
      .map((p) => p.id)
      .sort(),
    [BOUNTY, SPECIAL_BOUNTY],
  );
});

function spawnBounty(b) {
  b.start();
  for (let i = 0; i < 900 && !b.finished; i++) {
    b.step();
    const target = b.enemies.find((e) => e.alive && e.mods?.bountyId);
    if (target) return target;
  }
  assert.fail('no scheduled bounty appeared');
}

function takeSpecial(room, carrier, reward) {
  const { ps, m, equip, pick } = room;
  const item = ps.acquireItem(SPECIAL_BOUNTY);
  assert.equal(equip(item, carrier).ok, true);
  const priv = ps.privateView();
  const choice = priv.personalChoice;
  assert.equal(normalizePersonalChoice({ phase: 'PREP', round: m.round }, priv, ps.playerId).name, '特殊悬赏');
  assert.equal(new Set(choice.cards.map((c) => c.enemyKey)).size, 3);
  assert.ok(choice.cards.every((c) => c.coin === 0 && m.gd.enemy(c.enemyKey).rank === 'BOSS'));
  assert.deepEqual(new Set(choice.cards.map((c) => c.id)), new Set(HUNT_REWARDS));
  assert.equal(
    pick(
      choice,
      choice.cards.findIndex((c) => c.id === reward),
    ).ok,
    true,
  );
}

test('Stellaron Hunters settle actual special kills once and keep stats after deactivation', (t) => {
  const room = hunterRoom(t);
  const { m, ps, deploy } = room;
  const carrier = deploy('040_a');
  const before = m._normalBattle(ps);
  before.start();
  const { atk, def } = before.allyUnits[0].s;
  for (const reward of [...HUNT_REWARDS, HUNT_REWARDS[1]]) takeSpecial(room, carrier, reward);
  const b = m._normalBattle(ps);
  b.start();
  let killed = 0;
  for (let i = 0; i < 900 && !b.finished && killed < 4; i++) {
    b.step();
    for (const e of b.enemies)
      if (e.alive && e.mods?.hunterReward) {
        b.kill(e, b.allyUnits[0]);
        killed++;
      }
  }
  b.forceEnd();
  const result = b.result().perPlayer.p_0;
  assert.equal(result.hunterBounties?.length, 4);
  assert.equal(result.coins, 0);
  assert.deepEqual(b.errors, []);
  m.lastResults.set(ps.playerId, result);
  m.settle(null, null);
  assert.equal(ps.bounties.length, 0);
  assert.equal([...ps.hand, ...ps.temp].filter((p) => p?.kind === 'item' && m.gd.item(p.id).tier === 2).length, 1);
  assert.equal(ps.effects.filter((e) => e.key?.includes('protocol_hunt')).length, 3);
  const after = m._normalBattle(ps);
  after.start();
  const stats = after.allyUnits[0].s;
  assert.ok(Math.abs(stats.atk - atk * 1.1) < 1e-6, JSON.stringify([stats.atk, atk]));
  assert.ok(Math.abs(stats.def - def * 1.05) < 1e-6, JSON.stringify([stats.def, def]));
  assert.deepEqual(after.errors, []);
});

test('Stellaron Hunters pay only the owner when a leaked target is killed in joint defense', (t) => {
  const room = hunterRoom(t, 'coop');
  const { m, ps, h, deploy } = room;
  takeSpecial(room, deploy('040_a'), HUNT_REWARDS[1]);
  const b = m._normalBattle(ps);
  const target = spawnBounty(b);
  b.leak(target);
  b.forceEnd();
  const result = b.result().perPlayer.p_0;
  assert.equal(result.hunterBounties, undefined);
  m.lastResults.set('p_0', result);
  m.lastResults.set('p_1', { perfect: true, leaked: [], unitsEnd: [] });
  const plan = planUnite(m, m.lastResults);
  const joint = m.newBattle(m._uniteOpts(plan, 60));
  const escaped = spawnBounty(joint);
  joint.kill(escaped);
  joint.forceEnd();
  assert.deepEqual(joint.errors, []);
  m.settle(plan, joint.result());
  assert.equal(ps.effects.filter((e) => e.key?.includes('protocol_hunt')).length, 1);
  assert.equal(h.ps('p_1').effects.filter((e) => e.key?.includes('protocol_hunt')).length, 0);
});

test('Stellaron Hunters in client combat settle equipment and stats once from server kills', (t) => {
  const room = hunterRoom(t, 'solo', true);
  const { m, ps, h, deploy } = room;
  const carrier = deploy('012_a');
  for (const reward of HUNT_REWARDS) takeSpecial(room, carrier, reward);
  m.startCombat();
  const [field] = m.fields;
  assert.equal(field.mode, 'server');
  assert.equal(h.lastTo(ps.playerId, 'b.start').authoritative, false);
  field.battle.on('enemySpawn', ({ enemy }) => field.battle.kill(enemy));
  h.runToPhase('SETTLE');
  assert.equal(field.resultSource, 'server');
  assert.equal(
    validateClientResult(field.spec, field.result, { gd: m.gd }).reason,
    'special bounties require server authority',
  );
  assert.equal(ps.bounties.length, 0);
  assert.equal([...ps.hand, ...ps.temp].filter((p) => p?.kind === 'item' && m.gd.item(p.id).tier === 2).length, 1);
  for (const id of HUNT_REWARDS.slice(1))
    assert.equal(ps.effects.filter((e) => e.key === 'choice:' + id + '_buff').length, 1);
  assert.deepEqual(h.logs.error, []);
});

test('Stellaron Hunters in client combat pay only the ticket owner after a joint-defense kill', (t) => {
  const room = hunterRoom(t, 'coop', true);
  const { m, ps, h, deploy } = room;
  const carrier = deploy('012_a');
  const [, atk, def] = HUNT_REWARDS;
  takeSpecial(room, carrier, atk);
  takeSpecial(room, carrier, def);
  const helper = h.ps('p_1');
  give(m, helper, carrier.id, 'board', legalTileFor(m, helper, carrier.id));
  const regular = m.data.choices.cards.bounty.find((c) => c.payout === 'kill' && c.coin > 0 && m.gd.enemy(c.enemyKey));
  m.addBounty(helper, regular);
  m.startCombat();
  const [own, other] = m.fields;
  assert.equal(own.mode, 'server');
  assert.equal(other.mode, 'client');
  assert.ok(other.spec.spawns.some((s) => s.tag === 'bounty'));
  own.battle.on('enemySpawn', ({ enemy }) => {
    if (enemy.mods?.hunterReward) own.battle.leak(enemy);
    else own.battle.kill(enemy);
  });
  const client = h.clients.get(helper.playerId);
  assert.ok(h.run(() => client.battles.has(other.battleId)));
  const { battle } = client.battles.get(other.battleId);
  battle.on('enemySpawn', ({ enemy }) => battle.kill(enemy));
  h.runToPhase('UNITE');
  assert.equal(other.resultSource, 'client');
  assert.equal(m.lastResults.get(ps.playerId).hunterBounties, undefined);
  const [joint] = m.fields;
  assert.equal(joint.mode, 'server');
  assert.equal(h.lastTo(helper.playerId, 'b.start').authoritative, false);
  joint.battle.on('enemySpawn', ({ enemy }) => {
    if (enemy.mods?.hunterReward === def) joint.battle.leak(enemy);
    else joint.battle.kill(enemy, joint.battle.allyUnits[0]);
  });
  h.runToPhase('SETTLE');
  assert.equal(joint.resultSource, 'server');
  assert.equal(joint.result.hunterBounties.length, 1);
  assert.equal(ps.bounties.length, 0);
  assert.deepEqual(
    ps.effects.filter((e) => e.key?.includes('protocol_hunt')).map((e) => e.key),
    ['choice:' + atk + '_buff'],
  );
  assert.equal(helper.effects.filter((e) => e.key?.includes('protocol_hunt')).length, 0);
  assert.deepEqual(h.logs.error, []);
});

test('Stellaron Hunters show the five design members, ticket descriptions and special rewards in each locale', async (t) => {
  const set = composed(t, [], true);
  const { bonds, items, effects, chess } = set.data;
  const members = Object.values(chess).filter((c) => c.visible && !c.isGolden && c.bonds.includes(HUNTERS));
  assert.deepEqual(new Set(members.map((c) => c.name)), new Set(['流萤', '银狼LV.999', '千冶•刃', '刃', '卡芙卡']));
  assert.ok(!bonds.bond_x_currency_roster_test_stellaron_hunters);
  const files = contentSetFiles(set);
  const store = createDataStore({ fetch: async () => ({ ok: false }), retryDelays: [] });
  store.setContent({
    id: set.cs,
    values: { bonds, items, effects },
    langs: ['en', 'ja', 'ko', 'zh-TW'],
    overlay: async (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')),
  });
  for (const [lang, name, ticket] of [
    ['zh', '星核猎手', '特殊悬赏'],
    ['en', 'Stellaron Hunters', 'Special Bounty'],
    ['ja', '星核ハンター', '特別懸賞'],
    ['ko', '스텔라론 헌터', '특별 현상 수배'],
    ['zh-TW', '星核獵手', '特殊懸賞'],
  ]) {
    assert.equal(await store.setLocale(lang), lang);
    const bond = store.get('bonds')[HUNTERS];
    assert.equal(bond.name, name);
    const display = fillShowTags(bond.desc, []);
    assert.equal(richTextPlain(display), bond.desc);
    assert.equal(parseRichText(display).filter((s) => s.br).length, 2);
    assert.equal(store.get('items')[SPECIAL_BOUNTY].name, ticket);
    for (const id of HUNT_REWARDS) {
      const effect = store.get('effects')[id];
      assert.equal(effect.name, ticket);
      assert.match(effect.descRaw, /Ⅱ|II|5%/);
    }
  }
});

test('Girls Band only activates at one and four and raises lower active layers in the battle copy', (t) => {
  const set = composed(t),
    id = 'bond_x_currency_protocol_girls_band';
  const members = Object.values(set.data.chess).filter((c) => !c.isGolden && c.bonds?.includes(id));
  assert.deepEqual(members.map((c) => c.name).sort(), ['火花', '知更鸟', '乱破', '希露瓦'].sort());
  for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
    const card = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'plugins/currency-protocol/i18n/' + lang + '.json'), 'utf8'),
    ).files.bonds[id];
    if (lang === 'en') assert.equal(card.name, 'Girls Band');
    assert.equal(richTextPlain(card.descRaw), card.desc);
    assert.equal(card.effectDesc, undefined);
    assert.equal(card.effectDescRaw, undefined);
  }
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

  ps.layers[id] = 30;
  deploy('059_a');
  assert.equal(ps.bonds[id].tier, 1);
  const copy = deploy('059_b');
  assert.equal(ps.bonds[id].tier, 1);
  ps.board.delete(copy);
  deploy('039_a');
  assert.equal(ps.bonds[id].active, false);
  deploy('028_a');
  assert.equal(ps.bonds[id].active, false);
  deploy('011_a');
  assert.equal(ps.bonds[id].tier, 2);
  const extra = (layers, active = true) => ({ layers, active, tier: active ? 1 : 0, count: active ? 2 : 1 });
  Object.assign(ps.bonds, { weak: extra(7), high: extra(45), off: extra(3, false), soloShip: extra(0) });
  assert.equal(set.data.bonds.soloShip.noStack, true);
  assert.equal(set.data.bonds[id].effectDesc, undefined);
  const input = ps.battleInput();
  const fight = makeBattle({ data: new DataSource(set.data), bonds: input.bonds, autoFinish: false });
  fight.step();
  const live = fight.b.getPlayer('p1').bonds;
  assert.equal(live.weak.layers, 30);
  assert.equal(live.high.layers, 45);
  assert.equal(live.off.layers, 3);
  assert.equal(live.soloShip.layers, 0);
  assert.ok(!fight.b.ensemble.p1.includes('soloShip'));
  assert.equal(input.bonds.weak.layers, 7);
  fight.b.addLayers('p1', 'weak', 1);
  assert.equal(live.weak.layers, 31);
  assert.deepEqual({ ...fight.result().perPlayer.p1.layerGains }, { weak: 1 });
  assert.equal(ps.bonds.weak.layers, 7);
  assert.equal(ps.layers[id], 30);
});
test('Girls Band solo grants two layers once at prep start and uses match RNG for ties', (t) => {
  const set = composed(t),
    id = 'bond_x_currency_protocol_girls_band';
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

  deploy('059_a');
  const before = ps.layers[id] ?? 0;
  h.m.enterPrep();
  assert.equal(ps.layers[id], before + 2);
  assert.ok(
    h.sent.some(
      ([pid, msg]) => pid === 'p_0' && msg.t === 'm.layer' && msg.girlsBand && msg.bondId === id && msg.add === 2,
    ),
  );
  ps.recompute();
  assert.equal(ps.layers[id], before + 2);
  const { bonds } = ps;
  const other = Object.keys(bonds).find((k) => k !== id && !ps.gd.bond(k)?.noStack);
  bonds.soloShip = { active: true, count: 2, tier: 1, layers: bonds[id].layers + 1 };
  const noStackBefore = ps.layers.soloShip ?? 0;
  const random = h.m.rngMeta;
  const realPick = random.pick.bind(random);
  let draws = 0;
  random.pick = (list) => {
    draws++;
    assert.deepEqual(new Set(list), new Set([id, other]));
    return other;
  };
  bonds[other] = { active: true, count: 2, tier: 1, layers: bonds[id].layers };
  const n = ps.layers[other] ?? 0;
  applyGirlsBandSolo(ps);
  random.pick = realPick;
  assert.equal(draws, 1);
  assert.equal(ps.layers[other], n + 2);
  assert.equal(ps.layers.soloShip ?? 0, noStackBefore);
});
