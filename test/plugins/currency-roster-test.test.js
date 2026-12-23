import {
  moon,
  travelers,
  commerce,
  band,
  hotel,
  garden,
  hunters,
  mark,
  invite,
  bounty,
  special,
} from '../../server/match/rosterBonds.js';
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
import { makeMatch, DATA } from '../match/harness.js';
import { officialModeId } from '../../shared/versions.js';
import { installOperatorTraits } from '../../public/js/battle/operatorTraits.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { canPlace, positionClass } from '../../server/match/board.js';
import { deploymentForAttack } from '../../shared/plugins/hsrCombat.js';
import { resolveProfile } from '../../server/sim/professions.js';
import { DataSource } from '../../server/sim/simdata.js';
import { makeBattle } from '../helpers/battleHarness.js';
import { resolveTestChessId, testChessOptionLabel, testChessOptions } from '../../public/js/ui/testContentIds.js';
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
    for (const form of ['normal', 'elite']) {
      const desc = operator.forms[form].trait.desc;
      assert.ok(desc.length > 0);
      assert.doesNotMatch(desc, /[{}\[\]]|休整期/);
      assert.equal(
        desc,
        character.traitDesc
          .replace(/\{([^}]+)\}/g, form === 'normal' ? '$1' : '')
          .replace(/\[([^\]]+)\]/g, form === 'elite' ? '$1' : ''),
      );
    }
    assert.equal(operator?.chess.tier, character.cost);
    assert.deepEqual(
      operator?.chess.bonds.map((id) => data.bonds[id].name),
      character.bonds,
    );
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
    (c) => c.id === '052' && c.bonds.some((name) => roster.bonds.find((bond) => bond.name === name).thresholds[0] > 1),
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

test('test console grants a plugin character and fires its gain trait', (t) => {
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
  const anaxa = Object.values(set.data.chess).find((c) => c.name === '那刻夏' && !c.isGolden);
  assert.ok(anaxa);
  const before = Object.fromEntries(anaxa.bonds.map((id) => [id, ps.layers[id] ?? 0]));
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: anaxa.chessId } }), { ok: true });
  assert.ok(ps.allChess().some((piece) => piece.id === anaxa.chessId));
  for (const id of anaxa.bonds) assert.equal(ps.layers[id], before[id] + 1);
  assert.deepEqual(h.logs.error, []);
});

test('March on the board gains an active bond layer at the real prep deadline', (t) => {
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
  const character = roster.characters.find((c) => c.id === '052');
  const piece = Object.values(set.data.chess).find((c) => c.name === character.name && !c.isGolden);
  const bond = piece.bonds[0];
  const ps = h.ps('p_0');
  assert.deepEqual(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: piece.chessId } }), { ok: true });
  assert.deepEqual(
    h.m.handle('p_0', { t: 'g.test', cmd: 'bond', args: { id: bond, layers: ps.layers[bond] ?? 0, count: 5 } }),
    { ok: true },
  );
  assert.equal(ps.bonds[bond].active, true);
  const march = ps.allChess().find((p) => p.id === piece.chessId);
  assert.ok(
    [...ps.deployMap().keys()].some((key) => {
      const [row, col] = key.split(',').map(Number);
      return ps.move(march.uid, { area: 'board', row, col }, 'RIGHT').ok;
    }),
  );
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

test('Herta grants only active bonds when the placeholder skill starts', async (t) => {
  const set = composed(t);
  await installOperatorTraits(set.data);
  setGameData(set.data);
  t.after(async () => {
    await installOperatorTraits(DATA);
    setGameData(null);
  });
  const herta = Object.values(set.data.chess).find((c) => c.name === '大黑塔' && !c.isGolden);
  const h = makeBattle({ data: new DataSource(set.data), units: [{ chessId: herta.chessId, row: 10, col: 5 }] });
  h.step();
  const unit = h.b.allyUnits[0];
  const player = h.b.getPlayer(unit.ownerId);
  const active = herta.bonds[0];
  const inactive = herta.bonds[1];
  player.bonds[active] = { active: true, layers: 0 };
  if (inactive) player.bonds[inactive] = { active: false, layers: 0 };
  h.b.emit('skillStart', { unit });
  assert.equal(player.bonds[active].layers, 2);
  if (inactive) assert.equal(player.bonds[inactive].layers, 0);
  h.spawn('enemy_1422_lrsldr', { pos: [10, 6], mods: { hpMul: 100, speedMul: 0, atkMul: 0 } });
  assert.ok(
    h.runUntil(() => unit.skill.activations > 0, 30),
    'the placeholder skill should cast automatically',
  );
  h.b.emit('skillStart', { unit });
  assert.equal(player.bonds[active].layers, 4);
  assert.deepEqual(h.b.errors, []);
});

// Both branches run against the real composed game data, including the placeholder skill.
test('roster normal and elite forms survive acquisition, prep hooks and combat setup', async (t) => {
  const set = composed(t);
  await installOperatorTraits(set.data);
  setGameData(set.data);
  t.after(async () => {
    await installOperatorTraits(DATA);
    setGameData(null);
  });
  const data = new DataSource(set.data);
  const records = Object.values(set.data.chess).filter((c) => c.charId?.startsWith('char_x_currency_roster_test_'));
  assert.equal(records.length, 110);
  for (const c of records) {
    const h = makeMatch({
      data: set.data,
      rules: set.rules,
      mode: 'solo',
      modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
      test: true,
      fake: true,
    }).start();
    try {
      h.toPrep(1, { band: h.m.gd.bandIds()[0] });
      const ps = h.ps('p_0');
      const p = ps.acquireChess(c.chessId);
      assert.ok(p, c.name);
      const deploy = (p, style) =>
        [...ps.deployMap().keys()].some((key) => {
          const [row, col] = key.split(',').map(Number);
          return !ps.board.has(key) && ps.move(p.uid, { area: 'board', row, col, style }, 'RIGHT').ok;
        });
      for (const id of c.bonds)
        assert.ok(h.m.handle('p_0', { t: 'g.test', cmd: 'bond', args: { id, layers: 12, count: 5 } }).ok);
      const rank = c.isGolden ? 2 : 1;
      if (c.charId.endsWith('_052')) {
        h.m.dispatch(ps, 'onPrepEnd', {});
        for (const id of c.bonds) assert.equal(ps.layers[id], 12);
      }
      assert.ok(deploy(p, 'combo'), c.name);
      h.m.dispatch(ps, 'onPrepStart', {});
      h.m.dispatch(ps, 'onPrepEnd', {});
      if (c.charId.endsWith('_052')) for (const id of c.bonds) assert.equal(ps.layers[id], 12 + rank);
      if (c.charId.endsWith('_007')) {
        const other = ps.acquireChess(records.find((x) => x.charId.endsWith('_052') && !x.isGolden).chessId);
        const target = ps.privateView().board.find((x) => x.uid === p.uid);
        assert.ok(ps.move(other.uid, { area: 'board', row: target.row, col: target.col, fuelFor: p.uid }, 'RIGHT').ok);
        assert.ok(p.rosterFuel.atkFlat > 0);
        assert.ok(!ps.find(other.uid));
      }
      if (c.charId.endsWith('_045')) assert.equal(ps.priceOf({ kind: 'chess', id: c.chessId, basePrice: 5 }), 1);
      assert.deepEqual(h.logs.error, [], c.name);
      const battle = makeBattle({
        data,
        units: [{ uid: p.uid, chessId: c.chessId, row: 10, col: 5, rosterTrial: true, rosterFuel: p.rosterFuel }],
      });
      battle.step();
      const u = battle.b.allyUnits[0];
      const player = battle.b.getPlayer(u.ownerId);
      if (c.charId.endsWith('_007')) assert.ok(u.s.atk > c.stats.atk, c.name);
      if (c.charId.endsWith('_010')) assert.equal(ps.trainComponents, rank);
      if (c.charId.endsWith('_009')) assert.deepEqual(ps.rosterMiracles, [rank]);
      if (c.charId.endsWith('_044')) assert.ok(ps.round.rosterItem, c.name);
      for (const id of c.bonds) player.bonds[id] = { active: true, layers: 12 };
      if (c.charId.endsWith('_040')) {
        battle.spawn('enemy_1422_lrsldr', { pos: [10, 6], mods: { hpMul: 100, speedMul: 0, atkMul: 0 } });
        const enemy = battle.b.enemies[0];
        for (let j = 0; j < 10; j++) battle.b.emit('attack', { attacker: u, targets: [enemy] });
        for (const id of c.bonds) assert.equal(player.bonds[id].layers, 12 + rank);
      }
      for (let j = 0; j < 20; j++) battle.b.emit('skillStart', { unit: u });
      if (c.charId.endsWith('_047')) for (const id of c.bonds) assert.equal(player.bonds[id].layers, 12 + rank);
      battle.b.emit('battleEnd', { result: {} });
      assert.deepEqual(battle.b.errors, [], c.name);
    } finally {
      h.m.dispose();
    }
  }
});
test('bench exceptions, repeat gain, sale, purchases and cap support', async (t) => {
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
  const rec = (id, elite = false) =>
    Object.values(set.data.chess).find((c) => c.charId === 'char_x_currency_roster_test_' + id && c.isGolden === elite);
  const get = (id, elite) => ps.acquireChess(rec(id, elite).chessId);
  get('043');
  const before = ps.shop.freeRefreshes;
  get('060');
  assert.equal(ps.shop.freeRefreshes, before + 2);
  get('060');
  assert.equal(ps.shop.freeRefreshes, before + 3);
  const f = get('053', true);
  const pending = ps.pendingFunds;
  assert.ok(ps.sell(f.uid).ok);
  assert.equal(ps.pendingFunds, pending + 2);
  get('039');
  const bond = rec('039').bonds[0];
  assert.ok(h.m.handle('p_0', { t: 'g.test', cmd: 'bond', args: { id: bond, layers: 25, count: 1 } }).ok);
  h.m.dispatch(ps, 'onPrepEnd', {});
  assert.equal(ps.layers[bond], 27);
  const jade = get('005');
  assert.ok(
    [...ps.deployMap().keys()].some((key) => {
      const [row, col] = key.split(',').map(Number);
      return ps.move(jade.uid, { area: 'board', row, col }, 'RIGHT').ok;
    }),
  );
  h.m.dispatch(ps, 'onPrepStart', {});
  ps.shop.slots[0] = { kind: 'chess', id: rec('045').chessId, basePrice: 4, sold: false };
  assert.equal(ps.priceOf(ps.shop.slots[0]), 0);
  const funds = ps.funds;
  assert.ok(ps.buy(0).ok);
  assert.equal(ps.funds, funds);
  assert.equal(ps.priceOf(ps.shop.slots[0]), 1);
  assert.deepEqual(h.logs.error, []);
  await installOperatorTraits(set.data);
  setGameData(set.data);
  t.after(async () => {
    await installOperatorTraits(DATA);
    setGameData(null);
  });
  const battle = makeBattle({
    data: new DataSource(set.data),
    units: ['047', '011', '016'].map((id, i) => ({
      uid: 'holder' + i,
      chessId: rec(id).chessId,
      row: i === 2 ? 11 : 10,
      col: i === 1 ? 4 : 5,
      dir: 'RIGHT',
    })),
  });
  battle.step();
  const unit = battle.b.allyUnits.find((x) => x.def.charId === rec('047').charId);
  const player = battle.b.getPlayer(unit.ownerId);
  const active = rec('047').bonds[0];
  player.bonds[active] = { active: true, layers: 0 };
  for (let j = 0; j < 15; j++) battle.b.emit('skillStart', { unit });
  // Welt 1 + Tribbie 7, Serval adds 1 to each of the eight successful triggers.
  assert.equal(player.bonds[active].layers, 16);
  assert.deepEqual(battle.b.errors, []);
});

import { blankTrial, maximumTrial, trialGains, trialNumber } from '../../shared/rosterTrial.js';
import { guardTestMessage, parseTestArgs } from '../../shared/testMode.js';

test('test win accepts only bounded unique numeric rows', () => {
  const args = { trialRound: 1, trial: [blankTrial(1)] };
  assert.deepEqual(parseTestArgs('winRound', args).args, args);
  assert.deepEqual(guardTestMessage({ t: 'g.test', cmd: 'winRound', args }).args, args);
  for (const row of [{ kills: 1000 }, { skills: -1 }, { special: 0.5 }, { alive: 0 }, { num: 15 }]) {
    assert.ok(parseTestArgs('winRound', { ...args, trial: [{ ...blankTrial(1), ...row }] }).error);
  }
  assert.ok(parseTestArgs('winRound', { ...args, trial: [blankTrial(1), blankTrial(1)] }).error);
});
test('max and manual trials respect adjacency, special events, separate caps and survival', () => {
  const unit = (num, row, col, rank = 1) => ({
    uid: num,
    num,
    row,
    col,
    rank,
    dir: 'RIGHT',
    bonds: ['a', 'b', 'inactive'],
  });
  const active = {
    a: { active: true, layers: 0 },
    b: { active: true, layers: 997 },
    inactive: { active: false, layers: 0 },
  };
  const calc = (board, rows = maximumTrial(board)) => trialGains(board, rows, active);
  assert.equal(trialNumber('char_x_hsr_trailblazer_one'), 34);
  for (const rank of [1, 2]) {
    const trailblazer = unit(34, 10, 4, rank);
    assert.equal(calc([trailblazer]).a, 10);
    assert.equal(calc([trailblazer], [{ ...blankTrial(34), special: 4 }]).a, 4);
  }
  const team = [unit(15, 10, 4), unit(11, 10, 3), unit(16, 11, 4)];
  assert.equal(maximumTrial(team)[0].kills, 23);
  assert.deepEqual(calc(team), { a: 46, b: 2 });
  assert.equal(calc([unit(8, 10, 3), unit(15, 10, 4)]).a, 48);
  assert.equal(calc([unit(23, 10, 3), unit(42, 10, 4)]).a, 10);
  assert.equal(
    calc([unit(13, 10, 3), { ...unit(47, 10, 4), equipped: true }], [{ ...blankTrial(47), skills: 3 }]).a,
    7,
  );
  for (const [num, n] of [
    [29, 8],
    [40, 4],
    [55, 1],
  ])
    assert.equal(calc([unit(num, 10, 4, 2)]).a, 2 * n);
  const healer = [unit(14, 10, 3), unit(47, 10, 4)];
  assert.equal(calc(healer, [blankTrial(14), { ...blankTrial(47), alive: false }]).a, 2);
  assert.deepEqual(calc(healer, [{ ...blankTrial(14), alive: false }, blankTrial(47)]), {});
});
test('simulated win settles once and records actual income and permanent gains in both runners', (t) => {
  const set = composed(t);
  for (const clientCombat of [false, true]) {
    const h = makeMatch({
      data: set.data,
      rules: set.rules,
      mode: 'solo',
      modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
      test: true,
      fake: true,
      clientCombat,
    }).start();
    t.after(() => h.m.dispose());
    h.toPrep(1, { band: h.m.gd.bandIds()[0] });
    const ps = h.ps('p_0');
    const c = Object.values(set.data.chess).find((x) => x.charId === 'char_x_currency_roster_test_015' && !x.isGolden);
    const p = ps.acquireChess(c.chessId);
    assert.ok(
      [...ps.deployMap().keys()].some((key) => {
        const [row, col] = key.split(',').map(Number);
        return ps.move(p.uid, { area: 'board', row, col }, 'RIGHT').ok;
      }),
    );
    const cmd = (cmd, args) => h.m.handle('p_0', { t: 'g.test', cmd, args });
    const id = c.bonds[0];
    const prior = ps.privateView().trialHistory.at(-1);
    assert.ok(cmd('bond', { id, layers: 20, count: 5 }).ok);
    assert.ok(cmd('funds', { amount: 999 }).ok);
    assert.equal(ps.trialHistory.at(-1).income, prior.income);
    assert.equal(ps.trialHistory.at(-1).layers, prior.layers);
    ps.addFunds(3);
    assert.ok(ps.refresh().ok);
    const args = { trialRound: 1, trial: [{ ...blankTrial(p.uid), kills: 5 }] };
    assert.equal(cmd('winRound', { ...args, trial: [] }).error, 'BAD_TARGET');
    assert.ok(cmd('winRound', args).ok);
    assert.equal(cmd('winRound', args).error, 'WRONG_PHASE');
    assert.ok(h.run(() => h.m.phase === 'SETTLE'));
    assert.equal(ps.layers[id], 25);
    const first = ps.privateView().trialHistory.at(-1);
    assert.equal(first.refreshes, 1);
    assert.equal(first.income, prior.income + 3);
    assert.ok(first.combat >= 5);
    assert.equal(first.done, true);
    assert.ok(h.run(() => h.m.round === 2 && h.m.phase === 'PREP'));
    assert.deepEqual(ps.privateView().trialRows, args.trial);
    assert.deepEqual(ps.privateView().trialHistory[0], first);
    assert.equal(ps.trialHistory.at(-1).combat, 0);
    assert.deepEqual(h.logs.error, []);
  }
});

test('roster economy bonds in the composed test room', async (t) => {
  const set = composed(t, ['hsr-castorice', 'hsr-black-swan']);
  const rec = (id, elite = false) =>
    Object.values(set.data.chess).find(
      (x) =>
        x.charId ===
          (id === '031'
            ? 'char_x_hsr_castorice_one'
            : id === '054'
              ? 'char_x_hsr_black_swan_one'
              : 'char_x_currency_roster_test_' + id) && x.isGolden === elite,
    );
  function setup(t) {
    const h = makeMatch({
      data: set.data,
      rules: set.rules,
      mode: 'solo',
      modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
      test: true,
      fake: true,
    }).start();
    t.after(() => {
      h.m.dispose();
      assert.deepEqual(h.logs.error, []);
    });
    h.toPrep(1, { band: h.m.gd.bandIds()[0] });
    const ps = h.ps('p_0');
    const get = (id, e) => ps.acquireChess(rec(id, e).chessId);
    const deploy = (p) => {
      assert.ok(
        [...ps.deployMap().keys()].some((key) => {
          const [row, col] = key.split(',').map(Number);
          return !ps.board.has(key) && ps.move(p.uid, { area: 'board', row, col }, 'RIGHT').ok;
        }),
      );
      return p;
    };
    const cmd = (cmd, args) => h.m.handle('p_0', { t: 'g.test', cmd, args });
    const setBond = (id, count, layers = ps.layers[id] ?? 0) => assert.ok(cmd('bond', { id, count, layers }).ok, id);
    const items = (id) => [...ps.hand, ...ps.temp].filter((p) => p?.id === id);
    const event = (hook) => h.m.dispatch(ps, hook, {});
    return { ps, h, get, deploy, setBond, items, event, cmd };
  }
  await t.test('commerce and special bounty modifiers reach the live battle stats', async (t) => {
    await installOperatorTraits(set.data);
    setGameData(set.data);
    t.after(async () => {
      await installOperatorTraits(DATA);
      setGameData(null);
    });
    const data = new DataSource(set.data);
    const stats = (extra) => {
      const battle = makeBattle({
        data,
        units: [{ uid: 'elite', chessId: rec('048', true).chessId, row: 10, col: 5, ...extra }],
      });
      battle.step();
      assert.deepEqual(battle.b.errors, []);
      const { atk, maxHp } = battle.b.allyUnits[0].s;
      return { atk, maxHp };
    };
    const base = stats({});
    for (const [extra, ratio] of [
      [{ commerceBonus: 0.075 }, 1.075],
      [{ bountyBonus: { atk: 0.05, hp: 0.05 } }, 1.05],
    ]) {
      const actual = stats(extra);
      for (const stat of ['atk', 'maxHp'])
        assert.ok(Math.abs(actual[stat] - base[stat] * ratio) < 1, JSON.stringify({ base, actual, ratio, stat }));
    }
  });
  await t.test('Clara recruits from eligible stock up to shop level and triggers gain', (t) => {
    const { ps, h, get, deploy, event, setBond } = setup(t);
    deploy(get('002', true));
    const pool = h.m.pool,
      roll = pool.roll.bind(pool);
    let candidates;
    pool.roll = (rng, opt) => {
      candidates = pool._eligible(opt).map(([id]) => ps.gd.chess(id));
      return roll(rng, opt);
    };
    event('onPrepStart');
    assert.ok(candidates.length > 0 && candidates.every((c) => c.tier <= ps.shop.level));
    setBond(garden, 5);
    const target = rec('058');
    for (const [id, e] of pool.entries) if (id !== target.chessId) e.left = 0;
    const before = target.bonds.map((id) => ps.layers[id] ?? 0);
    event('onPrepStart');
    assert.ok(ps.allChess().some((p) => p.id === target.chessId));
    target.bonds.forEach((id, i) => assert.equal(ps.layers[id], before[i] + 2));
  });
  await t.test('band exact tiers, solo and temporary floor', (t) => {
    const { ps, setBond, event } = setup(t);
    setBond(moon, 2, 12);
    setBond(band, 1, 7);
    event('onPrepStart');
    assert.equal(ps.layers[moon], 14);
    for (const n of [2, 3, 5]) {
      setBond(band, n);
      assert.equal(ps.bonds[band].active, false);
    }
    setBond(band, 4, 50);
    setBond(commerce, 2, 60);
    const b = ps.battleInput().bonds;
    assert.equal(b[moon].layers, 50);
    assert.equal(b[commerce].layers, 60);
    assert.equal(ps.bonds[moon].layers, 14);
    assert.equal(ps.layers[moon], 14);
  });
  await t.test('bench moon, commerce and hotel, milestones and invitation', (t) => {
    const { get, ps, event, items, deploy } = setup(t);
    get('041');
    get('045');
    const target = get('060');
    get('048');
    assert.equal(ps.bonds[moon].count, 3);
    assert.equal(ps.bonds[commerce].active, true);
    const funds = ps.funds;
    ps.addLayers(moon, 9);
    event('onPrepStart');
    assert.equal(ps.layers[moon], 12);
    assert.equal(ps.funds, funds + 1);
    ps.addLayers(moon, 19);
    ps.recompute();
    assert.equal(ps.funds, funds + 3);
    deploy(target);
    get('007');
    get('018');
    get('031');
    assert.ok(ps.bonds[hotel].active);
    const before = ps.shop.freeRefreshes;
    get('060');
    assert.equal(ps.shop.freeRefreshes, before + 2);
    ps.addLayers(hotel, 100);
    ps.recompute();
    assert.equal(items(invite).length, 2);
    assert.ok(ps.equip(items(invite)[0].uid, target.uid).ok);
    assert.equal(items(invite).length, 1);
    const offer = ps.offers.at(-1);
    assert.equal(offer.source, 'rosterInvite');
    assert.ok(
      offer.slots.every(
        (s) =>
          s.price === 0 &&
          ps.gd.chess(s.id).tier <= ps.shop.level &&
          ps.gd.chess(s.id).bonds.some((b) => rec('060').bonds.includes(b)),
      ),
    );
  });
  await t.test('hotel and Mydei repeat standalone Black Swan gain without double-counting her own garrison', (t) => {
    const { ps, get, setBond } = setup(t);
    setBond(hotel, 3);
    get('043');
    const id = rec('054').bonds[0],
      before = ps.layers[id] ?? 0;
    get('054');
    assert.equal(ps.layers[id] - before, 8);
  });
  await t.test('traveler mark repeats only its wearer and is awarded once', (t) => {
    const { ps, get, deploy, setBond, event, items } = setup(t);
    const target = deploy(get('052'));
    const id = rec('052').bonds[0];
    setBond(id, 4, 10);
    setBond(travelers, 2);
    assert.equal(items(mark).length, 0);
    setBond(travelers, 3);
    assert.equal(items(mark).length, 1);
    assert.ok(ps.equip(items(mark)[0].uid, target.uid).ok);
    setBond(travelers, 0);
    setBond(travelers, 3);
    assert.equal(items(mark).length, 0);
    event('onPrepEnd');
    assert.equal(ps.layers[id], 14);
    assert.equal(ps.layers[travelers], 2);
  });
  await t.test('commerce refresh, upgrade and elite battle bonus', (t) => {
    const { ps, get, deploy, h, setBond } = setup(t);
    const p = deploy(get('048'));
    setBond(commerce, 2);
    ps.shop.freeRefreshes = 1;
    h.m.rngMeta.chance = () => true;
    assert.ok(ps.refresh().ok);
    assert.equal(ps.shop.freeRefreshes, 1);
    ps.promote(p);
    assert.equal(ps.shop.freeRefreshes, 2);
    const u = ps.battleInput().units.find((x) => x.uid === p.uid);
    assert.ok(Math.abs(u.commerceBonus - 0.075) < 1e-9);
  });
  await t.test('garden grants, shop purchases and the 40 layer milestone', (t) => {
    const { ps, setBond, h, cmd } = setup(t);
    setBond(garden, 5, 36);
    assert.ok(ps.claimChimera(garden, 0).ok);
    assert.equal(ps.layers[garden], 36);
    cmd('funds', { amount: 999 });
    ps.shop.slots[0] = { kind: 'chess', id: rec('043').chessId, basePrice: 2, sold: false };
    assert.ok(ps.buy(0).ok);
    assert.equal(ps.layers[garden], 38);
    h.m.rngShop.chance = () => true;
    assert.ok(ps.refresh().ok);
    assert.ok(ps.claimChimera(garden, 0).ok);
    assert.equal(ps.layers[garden], 40);
    assert.equal(ps.gardens[garden].pending, 1);
  });
  for (const [index, reward] of ['equipment', 'atk', 'hp'].entries())
    await t.test('hunter perfect win pays ' + reward, (t) => {
      const { ps, setBond, h, items, get, deploy, event, cmd } = setup(t);
      const target = deploy(get('052'));
      setBond(hunters, 3);
      h.m.rngMeta.chance = () => true;
      event('onPrepStart');
      for (const id of [bounty, special]) {
        assert.equal(items(id).length, 1, id);
        const result = ps.equip(items(id)[0].uid, target.uid);
        assert.ok(result.ok, JSON.stringify(result));
        assert.equal(ps.personalChoice.cards.length, 3);
        if (id === special) {
          assert.equal(ps.privateView().personalChoice.title, '特殊悬赏');
          assert.deepEqual(
            ps.personalChoice.cards.map((c) => c.rosterReward),
            ['equipment', 'atk', 'hp'],
          );
        }
        assert.ok(h.m.pickPersonalChoice(ps, id === special ? index : 0, ps.personalChoice.id).ok);
      }
      assert.equal(ps.bounties.length, 2);
      assert.ok(ps.bounties.some((b) => b.card.rosterReward === reward));
      const acquire = ps.acquireItem.bind(ps);
      let earned = 0;
      ps.acquireItem = (id, opts) => {
        if (opts?.source === 'specialBounty') earned++;
        return acquire(id, opts);
      };
      assert.ok(cmd('winRound', { trialRound: 1, trial: [blankTrial(target.uid)] }).ok);
      assert.ok(h.run(() => h.m.phase === 'SETTLE'));
      assert.equal(earned, index === 0 ? 1 : 0);
      if (index > 0) {
        assert.ok(h.run(() => h.m.round === 2 && h.m.phase === 'PREP'));
        assert.equal(ps.battleInput().units.find((u) => u.uid === target.uid).bountyBonus[reward], 0.05);
        assert.ok(ps.effectsView().some((e) => e.id === 'rosterBountyBonus'));
      }
    });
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
