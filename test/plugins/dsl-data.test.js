// A data plugin's DSL operator fights on the server and through the browser-style loader, and a bad spec
// refuses the content set (DESIGN §32.5 / §32.7, PLUGIN-DSL.md §9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { fixture } from '../helpers/contentFixtures.js';
import { buildContentSet, contentSetFiles } from '../../server/plugins/contentSet.js';
import { COLS } from '../../server/sim/constants.js';
import { DataSource } from '../../server/sim/simdata.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { DATA_SHIM_JS } from '../../server/http/static.js';
import { loadBrowserSim } from '../../public/js/battle/runner.js';
import { buildBattleSpec, createBattleFromSpec, LocalBossPool, resultDigest } from '../../server/sim/spec.js';
import { CreditPool, SharedBossPool } from '../../server/match/finalAssault.js';
import { budgetUsed } from '../../server/sim/content/dsl/budget.js';
import { makeRuntime, runActions } from '../../server/sim/content/dsl/vocab.js';
import { kitOf, selectSkillSpec } from '../../server/sim/content/index.js';
import * as enemiesMod from '../../server/sim/content/enemies.js';
import * as bossesMod from '../../server/sim/content/bosses.js';
import { getData, getVersionData } from '../../server/data.js';
import { rememberOfficialBounds } from '../../shared/plugins/officialBounds.js';
import { applyFileOverlay } from '../../shared/i18nData.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);

function operator(id, dsl) {
  const ns = id.replace(/-/g, '_');
  return {
    op: 1,
    charId: `char_x_${ns}_caster`,
    name: 'Demo caster',
    profession: 'CASTER',
    subProfessionId: 'corecaster',
    position: 'RANGED',
    rarity: 3,
    as: 'chess',
    chess: { tier: 1, bonds: ['deputShip'] },
    forms: {
      normal: {
        stats: { maxHp: 2000, atk: 200, def: 50, bat: 1.2, blockCnt: 1 },
        rangeGrid: [
          [0, 0],
          [0, 1],
        ],
      },
      elite: {
        stats: { maxHp: 3000, atk: 300, def: 80, bat: 1.2, blockCnt: 1 },
        rangeGrid: [
          [0, 0],
          [0, 1],
        ],
      },
    },
    skills: [{ skillId: `skx_${ns}_caster_1`, name: 'Cast', duration: 10, spCost: 10, initSp: 10, default: true }],
    trait: { desc: 'Ranged arts' },
    kit: { dsl },
    art: { ref: 'char_199_yak' },
  };
}

function melee(id, dsl) {
  const ns = id.replace(/-/g, '_');
  return {
    op: 1,
    charId: `char_x_${ns}_keep`,
    name: 'Keep',
    profession: 'WARRIOR',
    subProfessionId: 'fearless',
    position: 'MELEE',
    rarity: 3,
    as: 'chess',
    chess: { tier: 1, bonds: ['deputShip'] },
    forms: {
      normal: {
        stats: { maxHp: 2000, atk: 100, def: 0, bat: 2, blockCnt: 1 },
        rangeGrid: [
          [0, 0],
          [0, 1],
        ],
      },
      elite: {
        stats: { maxHp: 2000, atk: 100, def: 0, bat: 2, blockCnt: 1 },
        rangeGrid: [
          [0, 0],
          [0, 1],
        ],
      },
    },
    skills: [{ skillId: `skx_${ns}_keep_1`, name: 'K', duration: 10, spCost: 10, initSp: 0, default: true }],
    trait: { desc: 'Melee' },
    kit: { dsl },
    art: { ref: 'char_199_yak' },
  };
}

const passive = { dsl: 1, skill: { kind: 'passive', mods: { atkPct: 0.5 } } };

test('Mydei spends banked HP changes on one in-range strike with a three-second stun', (t) => {
  const f = fixture(t);
  for (const id of ['currency-protocol', 'hsr-mydei']) {
    const root = new URL(`../../plugins/${id}/`, import.meta.url);
    const read = (rel) => JSON.parse(fs.readFileSync(new URL(rel, root), 'utf8'));
    const manifest = read('plugin.json');
    delete manifest.assets;
    manifest.permissions = manifest.permissions.filter((p) => p !== 'assets.add');
    const files = [...(manifest.operators ?? []), ...(manifest.data ?? []), ...Object.values(manifest.i18n)];
    f.put(id, manifest, Object.fromEntries(files.map((file) => [file, read(file)])));
  }
  const set = buildContentSet({ registry: f.registry, ids: ['currency-protocol', 'hsr-mydei'] });
  assert.deepEqual(set.problems, []);
  for (const suffix of ['a', 'b']) {
    const chessId = `chess_x_hsr_mydei_one_${suffix}`;
    const row = set.data.chess[chessId];
    assert.equal(row.tier, 2);
    assert.equal(row.stats.blockCnt, 2);
    assert.deepEqual(
      row.bonds.map((id) => set.data.bonds[id].name),
      ['奇兽花园', '黄金大饭店', '追击'],
    );
    assert.deepEqual(
      row.bonds.map((id) => set.data.bonds[id].isCore),
      [true, true, false],
    );
    const h = makeBattle({ data: new DataSource(set.data), units: [{ chessId, row: 10, col: 5, dir: 'RIGHT' }] });
    h.step();
    const unit = h.unit(chessId);
    const def = enemyRec({ key: 'dummy', hp: 50000, atk: 0, res: 0, speed: 0 });
    const spawn = (r, c) => h.b.spawnEnemy(def.key, { pos: [r, c], routeIndex: 0, def });
    const far = spawn(10, 7),
      front = spawn(10, 6),
      behind = spawn(10, 4);
    assert.equal(unit.skill.spType, 'hurt');
    assert.equal(unit.skill.sp, 12);
    assert.equal(unit.skill.spCost, 30);
    const hits = [];
    h.b.on('damageApplied', ({ target, dmg, hpRemoved }) => {
      if (dmg.isSkill) hits.push([target.id, hpRemoved]);
    });
    h.b.dealDamage({ source: front, target: unit, type: 'true', amount: 400 });
    const hp = unit.hp;
    assert.equal(unit.skill.sp, 15);
    unit.skill.gainSp(30, 'talent');
    h.step(3);
    assert.equal(unit.hp, hp);
    assert.deepEqual(hits, [[front.id, unit.s.atk * 1.2]]);
    assert.ok(front.findBuff('stun'));
    assert.ok(!behind.findBuff('stun') && !far.findBuff('stun'));
    unit.skill.gainSp(30, 'talent');
    h.run(3.1);
    assert.ok(!front.findBuff('stun'));
    h.run(4.6);
    assert.equal(hits.length, 1);
    h.run(0.5);
    assert.deepEqual(hits[1], [front.id, unit.s.atk]);
  }
});

test('Mydei waits for a ground enemy in his skill range but hits and stuns flyers too', (t) => {
  const set = characterContent(t, 'hsr-mydei');
  for (const suffix of ['a', 'b']) {
    const chessId = 'chess_x_hsr_mydei_one_' + suffix;
    const h = makeBattle({
      data: new DataSource(set.data),
      units: [{ chessId, row: 10, col: 5, dir: 'RIGHT' }],
      autoFinish: false,
    });
    h.step();
    const unit = h.unit(chessId);
    unit.atkCd = 100;
    const ground = enemyRec({ key: 'ground', hp: 50000, atk: 0, speed: 0 });
    const air = enemyRec({ key: 'air', hp: 50000, atk: 0, speed: 0, motion: 'FLY' });
    const spawn = (def, r, c) => h.b.spawnEnemy(def.key, { pos: [r, c], routeIndex: 0, def });
    const flyer = spawn(air, 10, 6);
    assert.equal(flyer.isFlying, true);
    unit.skill.gainSp(30, 'talent');
    h.step(3);
    assert.equal(unit.skill.activations, 0, 'a lone flyer must not trigger the skill');
    assert.equal(unit.skill.spTotal, 30);
    assert.ok(!flyer.findBuff('stun'));

    const behind = spawn(ground, 10, 4.35);
    h.step(3);
    assert.equal(behind.blockedBy, unit, 'the ground enemy is blocked behind Mydei, outside his grid');
    assert.equal(unit.skill.activations, 0, 'an out-of-range blocked ground enemy is not a valid trigger');
    assert.equal(unit.skill.spTotal, 30);

    const front = spawn(ground, 10, 6);
    const hits = [];
    h.b.on('damageApplied', ({ target, dmg, hpRemoved }) => {
      if (dmg.isSkill) hits.push([target.id, hpRemoved]);
    });
    h.step(3);
    assert.equal(unit.skill.activations, 1);
    assert.equal(unit.skill.spTotal, 0);
    assert.equal(hits.length, 2);
    assert.ok(hits.some(([id, amount]) => id === flyer.id && amount === unit.s.atk));
    assert.ok(hits.some(([id, amount]) => id === front.id && amount === unit.s.atk));
    assert.ok(front.findBuff('stun'));
    assert.ok(flyer.findBuff('stun'));
    assert.ok(!behind.findBuff('stun'));
  }
});

function characterContent(t, id, ...others) {
  const f = fixture(t);
  const source = new URL('../../plugins/' + id + '/', import.meta.url);
  const read = (rel) => JSON.parse(fs.readFileSync(new URL(rel, source), 'utf8'));
  const currency = read('../currency-protocol/plugin.json');
  delete currency.assets;
  currency.permissions = ['data.add'];
  const files = [...currency.data, ...Object.values(currency.i18n)];
  f.put(
    'currency-protocol',
    currency,
    Object.fromEntries(files.map((file) => [file, read('../currency-protocol/' + file)])),
  );
  const plugin = read('plugin.json');
  delete plugin.assets;
  plugin.permissions = plugin.permissions.filter((p) => p !== 'assets.add');
  const docs = [...plugin.operators, ...(plugin.data ?? []), ...Object.values(plugin.i18n || {})];
  f.put(id, plugin, Object.fromEntries(docs.map((file) => [file, read(file)])));

  for (const other of others) {
    const load = (file) => read('../' + other + '/' + file);
    const manifest = load('plugin.json');
    delete manifest.assets;
    manifest.permissions = manifest.permissions.filter((p) => p !== 'assets.add');
    const files = [...manifest.operators, ...(manifest.data ?? []), ...Object.values(manifest.i18n || {})];
    f.put(other, manifest, Object.fromEntries(files.map((file) => [file, load(file)])));
  }
  const set = buildContentSet({ registry: f.registry, ids: ['currency-protocol', id, ...others] });
  assert.deepEqual(set.problems, []);

  return set;
}

test('Mydei localizes the entire ordinary and elite detail card and acquisition trait', (t) => {
  const set = characterContent(t, 'hsr-mydei');
  const files = contentSetFiles(set);
  for (const lang of ['ja', 'ko', 'zh-TW']) {
    const overlay = JSON.parse(files.get(`i18n/${lang}.json`).body);
    const chess = applyFileOverlay(set.data.chess, overlay.files.chess).value;
    const garrisons = applyFileOverlay(set.data.garrisons, overlay.files.garrisons).value;
    const expected = JSON.parse(
      fs.readFileSync(new URL(`../../plugins/hsr-mydei/i18n/${lang}.json`, import.meta.url), 'utf8'),
    ).files;
    for (const [suffix, rank] of [
      ['a', 'normal'],
      ['b', 'elite'],
    ]) {
      const id = `chess_x_hsr_mydei_one_${suffix}`;
      const row = chess[id];
      const text = expected.chess[id];
      assert.ok(text, `${lang}: missing ${id}`);
      assert.equal(row.name, text.name);
      for (const [actual, translated] of [
        [row.trait, text.trait],
        [row.skill, text.skill],
        [row.skills[0], text.skills[0]],
        [row.talents[0], text.talents[0]],
      ]) {
        if (translated.name) assert.equal(actual.name, translated.name);
        assert.ok(translated.desc);
        assert.equal(actual.desc, translated.desc);
        assert.equal(actual.descRaw, translated.descRaw);
      }
      const trait = `garrison_x_hsr_mydei_${rank}`;
      assert.equal(garrisons[trait].desc, expected.garrisons[trait].desc);
      assert.equal(garrisons[trait].descRaw, expected.garrisons[trait].descRaw);
    }
  }
});

for (const [id, stem] of [
  ['hsr-anaxa-test', 'anaxa_test_anaxa'],
  ['hsr-evernight-test', 'evernight_test_evernight'],
])
  test(`${id} separates Garden layer trait from the info line`, (t) => {
    const set = characterContent(t, id);
    const overlay = JSON.parse(contentSetFiles(set).get('i18n/en.json').body);
    for (const form of ['a', 'b']) {
      const chessId = `chess_x_hsr_${stem}_${form}`;
      const chess = set.data.chess[chessId];
      const garrison = chess.garrisonIds.map((key) => set.data.garrisons[key]).find((g) => g?.operatorTrait);
      assert.ok(garrison);
      if (id === 'hsr-evernight-test') {
        assert.equal(chess.talents[0].name, '梦境丝线');
        assert.match(chess.talents[0].desc, /20%脆弱/);
        const actions = garrison.operatorTrait.spec.meta.on.flatMap((entry) => entry.do);
        assert.equal(actions.length, 3);
        for (const { layers } of actions) assert.equal(layers.amount, form === 'b' ? 4 : 2);
      }
      assert.equal(
        garrison.desc,
        id === 'hsr-anaxa-test'
          ? '<获得时>自身所属羁绊各+1层，每次获得时增加的层数再+1，最多每次各+' + (form === 'a' ? 4 : 8) + '层。'
          : '<获得时>自身所属羁绊各+' + (form === 'a' ? 2 : 4) + '层。',
      );
      assert.equal(garrison.eventTypeDesc, '单次叠加');
      assert.equal(garrison.eventTypeIcon, 'icon_bond');
      assert.doesNotMatch(garrison.desc, /攻击|水母|定位|战技/);
      assert.ok(chess.trait.desc, 'the info line is present');
      assert.doesNotMatch(chess.trait.desc, /奇兽花园层数/);
      assert.ok(overlay.files.chess[chessId].trait.desc, 'the info line is translated');
      assert.doesNotMatch(overlay.files.chess[chessId].trait.desc, /Beast Garden/);
    }
  });

test('both March forms block two and hit a single enemy two tiles straight ahead', (t) => {
  const set = characterContent(t, 'hsr-march-test');
  for (const form of ['a', 'b']) {
    const chessId = 'chess_x_hsr_march_test_one_' + form;
    const rec = set.data.chess[chessId];
    assert.equal(rec.name, '三月七');
    assert.equal(rec.talents[0].name, '寒冷反击');
    const trait = set.data.garrisons[rec.garrisonIds[0]].operatorTrait.spec;
    assert.equal(trait.meta.on.length, 3);
    for (const entry of trait.meta.on) {
      assert.equal(entry.when, 'prepEnd');
      assert.equal(entry.if.bondActive, entry.do[0].layers.bond);
      assert.equal(entry.do[0].layers.amount, form === 'b' ? 2 : 1);
    }
    assert.equal(rec.tier, 1);
    assert.equal(rec.position, 'MELEE');
    assert.equal(rec.stats.blockCnt, 2);
    assert.deepEqual(
      rec.bonds.map((id) => set.data.bonds[id].name),
      ['开拓银轨', '追击', '守护'],
    );
    assert.deepEqual(rec.rangeGrid, [
      [0, 0],
      [0, 1],
      [0, 2],
    ]);
    const h = makeBattle({
      data: new DataSource(set.data),
      autoFinish: false,
      units: [{ chessId, row: 10, col: 5, dir: 'RIGHT' }],
    });
    h.step();
    const march = h.unit(chessId);
    const dummy = enemyRec({ key: 'dummy', hp: 10000, def: 0, speed: 0 });
    const spawn = (row, col) => h.b.spawnEnemy(dummy.key, { routeIndex: 0, pos: [row, col], def: dummy });
    const side = spawn(11, 6);
    const beyond = spawn(10, 8);
    const pair = [spawn(10, 7), spawn(10, 7)];
    const hits = [];
    h.b.on('damaged', ({ source, target, dmg }) => {
      if (source === march && dmg.isAttack) hits.push(target);
    });
    h.run(3);
    assert.ok(hits.length > 0);
    assert.ok(pair.includes(hits[0]));
    assert.ok(hits.every((target) => target === hits[0]));
    assert.ok(!hits.includes(side) && !hits.includes(beyond));
    assert.equal(march.skill.spCost, 25);
    assert.equal(march.skill.sp, 7);
    const random = h.b.rng;
    h.b.rng = () => 0;
    const hp = side.hp;
    h.b.dealDamage({ source: side, target: march, type: 'true', amount: 100, isAttack: true });
    h.b.rng = random;
    assert.equal(march.skill.sp, 8);
    assert.equal(hp - side.hp, march.s.atk * 0.2);
    assert.ok(side.buffs.some((b) => b.status === 'cold'));
    const before = pair.map((e) => e.hp);
    march.skill.activate('test', { free: true });
    for (const [i, e] of pair.entries()) {
      assert.equal(before[i] - e.hp, march.s.atk * 0.5);
      assert.ok(e.buffs.some((b) => b.status === 'freeze'));
    }
    assert.ok(!side.buffs.some((b) => b.status === 'freeze'));
    assert.equal(beyond.hp, 10000);
    assert.deepEqual(h.b.errors, []);
  }
});

test('March Ice Rain holds SP for the live grid and casts on an in-range flyer', (t) => {
  const set = characterContent(t, 'hsr-march-test');
  for (const form of ['a', 'b']) {
    const chessId = 'chess_x_hsr_march_test_one_' + form;
    const h = makeBattle({
      data: new DataSource(set.data),
      autoFinish: false,
      units: [{ chessId, row: 10, col: 5, dir: 'RIGHT' }],
    });
    h.step();
    const march = h.unit(chessId);
    march.atkCd = 10;
    const dummy = enemyRec({ key: 'dummy', hp: 10000, atk: 0, def: 0, speed: 0 });
    const rear = h.b.spawnEnemy(dummy.key, { routeIndex: 0, pos: [10, 4.35], def: dummy });
    assert.ok(h.runUntil(() => rear.blockedBy === march, 1));
    assert.equal(h.b.enemiesInKeys(march.rangeKeys, march, { canHitFly: true }).length, 0);
    march.skill.setSpTotal(25);
    const readyAt = march.skill.cooldownUntil;
    h.run(0.2);
    assert.equal(march.skill.spTotal, 25);
    assert.equal(march.skill.activations, 0);
    assert.equal(march.skill.cooldownUntil, readyAt);
    assert.equal(march.skill.extraTargetSatisfied(), false);
    assert.equal(march.skill.activate('test', { extra: true }), false);
    const fly = enemyRec({ key: 'flyer', hp: 10000, def: 0, speed: 0, motion: 'FLY' });
    const entrant = h.b.spawnEnemy(fly.key, { routeIndex: 0, pos: [10, 6], def: fly });
    h.run(0.2);
    assert.equal(march.skill.extraTargetSatisfied(), true);
    assert.equal(march.skill.activations, 1);
    assert.equal(march.skill.spTotal, 0);
    assert.equal(10000 - entrant.hp, march.s.atk * 0.5);
    assert.ok(entrant.buffs.some((b) => b.status === 'freeze'));
    assert.ok(!rear.buffs.some((b) => b.status === 'freeze'));
    assert.deepEqual(h.b.errors, []);
  }
});

test('a data-plugin DSL operator fights the same battle on the server and in the browser loader', async (t) => {
  const f = fixture(t);
  f.put(
    'data-demo',
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    { 'op.json': operator('data-demo', passive) },
  );
  const set = buildContentSet({ registry: f.registry, ids: ['data-demo'] });
  assert.deepEqual(set.problems, []);
  assert.equal(Object.hasOwn(set.data, 'dsl'), false, 'a battle spec is on the chess record, not data.dsl');
  const id = 'chess_x_data_demo_caster_a';
  const rec = set.data.chess[id];
  assert.equal(rec.pluginId, 'data-demo');
  assert.equal(rec.dsl.pluginId, undefined, 'the author spec is not rewritten');
  assert.equal(rec.dsl.skill.mods.atkPct, 0.5);
  assert.equal(set.data.backups.units.char_x_data_demo_caster, undefined);
  const chessBytes = contentSetFiles(set).get('data/chess.json').body.toString('utf8');
  assert.match(chessBytes, /"pluginId":"data-demo"/);
  assert.match(chessBytes, /"atkPct":0\.5/);
  setGameData(set.data);
  t.after(() => setGameData(null));

  const h = makeBattle({ data: new DataSource(set.data), units: [{ chessId: id, row: 10, col: 5 }] });
  h.step();
  const u = h.unit(id);
  assert.notEqual(u.kit.generic, true);
  assert.equal(u.def.raw.pluginId, 'data-demo');
  close(u.s.atk, 300);

  const runtime = path.join(f.dir, 'runtime');
  fs.mkdirSync(path.join(runtime, 'server'), { recursive: true });
  // as the browser gets /sim/: no Node loader (by file name — cpSync passes paths with the OS separator, `\` on
  // Windows). With it simdata.js → nodeData.js → this data.js shim → simdata.js would deadlock the imports below.
  fs.cpSync('server/sim', path.join(runtime, 'server/sim'), {
    recursive: true,
    filter: (src) => path.basename(src) !== 'nodeData.js',
  });
  assert.equal(fs.existsSync(path.join(runtime, 'server/sim/nodeData.js')), false);
  fs.cpSync('shared', path.join(runtime, 'shared'), { recursive: true });
  fs.writeFileSync(path.join(runtime, 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(runtime, 'server/data.js'), DATA_SHIM_JS);
  const table = contentSetFiles(set);
  const base = pathToFileURL(path.join(runtime, 'server/sim')).href + '/';
  const files = Object.fromEntries(
    [...table]
      .filter(([rel]) => /^data\/[^/]+\.json$/.test(rel))
      .map(([rel, file]) => [rel.slice(5, -5), JSON.parse(file.body.toString('utf8'))]),
  );
  const bounds = JSON.parse(table.get('bounds/official.json').body.toString('utf8'));
  const noFetch = async (url) => assert.fail(`no fetch for a content set (${url})`);
  const loaded = await loadBrowserSim({ base, data: files, cs: set.cs, bounds, fetchFn: noFetch });
  assert.equal(loaded.cs, set.cs);
  assert.equal(files.chess[id].pluginId, 'data-demo');
  const spec = buildBattleSpec({ ...h.b.opts, stageId: 'flat' });
  const server = createBattleFromSpec(spec, new DataSource(set.data));
  const browser = loaded.spec.createBattleFromSpec(spec, loaded.ds);
  server.start();
  browser.start();
  for (let i = 0; i < 30; i++) {
    server.step();
    browser.step();
  }
  close(browser.allyUnits[0].s.atk, 300);
  close(server.allyUnits[0].s.atk, 300);
  assert.deepEqual(browser.snapshot(), server.snapshot());
  assert.deepEqual(resultDigest(browser.result()), resultDigest(server.result()));
});

test('Welt waits for the exact gravity well footprint and covers the forward grid corners in either direction', (t) => {
  const set = characterContent(t, 'hsr-welt');
  for (const [form, dir, sign] of [
    ['a', 'RIGHT', 1],
    ['b', 'LEFT', -1],
  ]) {
    const chessId = 'chess_x_hsr_welt_caster_' + form;
    const h = makeBattle({
      data: new DataSource(set.data),
      units: [{ chessId, row: 10, col: 5, dir }],
      autoFinish: false,
    });
    h.step();
    const unit = h.unit(chessId);
    unit.atkCd = 100;
    const def = enemyRec({ key: 'well-dummy', hp: 50000, atk: 0, speed: 0 });
    const spawn = (r, c) => h.b.spawnEnemy(def.key, { pos: [r, c], routeIndex: 0, def });
    const ownTile = spawn(10, 5);
    // A centre beyond the circle but in a corner of a forward attack tile is also not a cast target.
    const tileEdge = spawn(11.4, 5 + sign * 1);
    unit.skill.gainSp(20, 'talent');
    h.step(3);
    assert.equal(unit.skill.activations, 0);
    assert.equal(unit.skill.spTotal, 20);
    assert.equal(h.eventsOf('fx').filter((e) => e[1] === 'blackHole').length, 0);

    const corner = spawn(11, 5 + sign * 1);
    const pulses = [];
    h.b.on('damageApplied', ({ target, dmg }) => {
      if (dmg.tags.includes('welt:singularity')) pulses.push(target.id);
    });
    h.step(3);
    assert.equal(unit.skill.activations, 1, 'the old 1.25-tile radius wrongly missed this corner');
    const [event] = h.eventsOf('fx').filter((e) => e[1] === 'blackHole');
    assert.deepEqual(event.slice(2, 5), [5 + sign * 2, 10, { radius: 1.5, dur: 5, persistent: true }]);
    h.run(1.1);
    assert.deepEqual(pulses, [corner.id]);
    assert.ok(corner.findBuff('welt:gravityWell'));
    assert.ok(!ownTile.findBuff('welt:gravityWell'));
    assert.ok(!tileEdge.findBuff('welt:gravityWell'));
  }
});

test('Welt deals ranged splash damage and creates a five-second gravity well with a five-second cooldown', (t) => {
  const set = characterContent(t, 'hsr-welt');
  const enemy = 'enemy_1007_slime';
  const play = (form, departure, flying = false) => {
    const id = 'chess_x_hsr_welt_caster_' + form;
    const rec = set.data.chess[id];
    assert.equal(rec.tier, 1);
    assert.equal(rec.position, 'RANGED');
    assert.deepEqual(rec.bonds, ['bond_x_currency_protocol_express_rail', 'bond_x_currency_protocol_area_attack']);
    assert.deepEqual(rec.rangeGrid, [
      [0, 0],
      [-1, 1],
      [-1, 2],
      [-1, 3],
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 1],
      [1, 2],
      [1, 3],
    ]);
    assert.equal(rec.talents[0].name, '失重');
    const foe = flying ? 'enemy_1005_yokai' : enemy;
    const h = makeBattle({
      data: new DataSource(set.data),
      seed: 1,
      autoFinish: false,
      timeLimit: 45,
      units: [{ chessId: id, row: 10, col: 5, dir: 'RIGHT' }],
      enemies: [{ key: foe, pos: [10, 7], mods: { hpMul: 100, speedMul: 0 } }],
    });
    const unit = h.unit(id);
    assert.equal(unit.skill.spCost, 20);
    assert.equal(unit.skill.initSp, 10);
    assert.equal(unit.skill.spType, 'time');
    const neighbor = h.spawn(foe, { pos: [11, 7], mods: { hpMul: 100, speedMul: 0 } });
    const outside = h.spawn(foe, { pos: [12, 7], mods: { hpMul: 100, speedMul: 0 } });
    const hits = [];
    h.b.on('damaged', ({ source, target, dmg, amount }) => {
      if (source === unit && dmg.isAttack) hits.push({ target, amount, splash: dmg.isSplash });
    });
    const casts = h.runUntil(() => unit.skill.activations > 0, 19);
    assert.ok(
      casts,
      JSON.stringify({
        skill: unit.skill.id,
        rule: unit.skill.rule,
        ready: unit.skill.ready,
        sp: unit.skill.sp,
        range: unit.rangeKeys,
        alive: unit.alive,
        enemies: h.enemies().map((e) => [e.x, e.y]),
        errors: h.battle.errors,
      }),
    );
    const main = hits.find((hit) => !hit.splash);
    const secondary = hits.find((hit) => hit.splash);
    assert.ok(main && secondary);
    assert.notEqual(main.target, secondary.target);
    assert.ok([main.target, secondary.target].includes(neighbor));
    close(secondary.amount, main.amount / 2);
    assert.ok(!hits.some((hit) => hit.target === outside));
    assert.ok(unit.skill.active);
    close(unit.skill.duration, 5);
    const [event] = h.eventsOf('fx').filter((e) => e[1] === 'blackHole');
    assert.ok(event);
    const [, , x, y, extra] = event;
    const target = main.target;
    if (flying) {
      assert.equal(target.isFlying, true);
      assert.ok(h.eventsOf('atk').some((e) => e[1] === unit.id && e[2] === target.id && e[3] === 'bolt'));
    }
    close(x, unit.x + 2);
    close(y, unit.y);
    assert.deepEqual(extra, { radius: 1.5, dur: 5, persistent: true });
    const [field] = h.battle.snapshot().blackHoles;
    assert.deepEqual(field.slice(1, 4), [x, y, 1.5]);
    close(field[5] - field[4], 5);
    const entrant = h.spawn(enemy, { pos: [10, 8], mods: { hpMul: 100, speedMul: 0 } });
    const pulses = [];
    h.b.on('damageApplied', ({ target, dmg, amount }) => {
      if (dmg.tags.includes('welt:singularity')) pulses.push([target.id, amount]);
    });
    if (departure === 'death') h.battle.kill(unit);
    if (departure === 'retreat') h.battle.retreat(unit, { permanent: true });
    h.run(0.4);
    assert.ok(entrant.x < x + 1 && entrant.x >= x);
    assert.equal(pulses.length, 0);
    h.run(0.7);
    assert.ok(entrant.findBuff('welt:gravityWell'));
    h.run(4);
    assert.equal(pulses.filter(([id]) => id === entrant.id).length, 5);
    assert.ok(!pulses.some(([id]) => id === outside.id));
    assert.equal(h.battle.snapshot().blackHoles, undefined);
    if (!departure) {
      assert.equal(unit.skill.active, false);
      unit.skill.gainSp(20, 'talent');
      h.run(4.5);
      assert.equal(unit.skill.activations, 1);
      h.run(0.5);
      assert.equal(unit.skill.activations, 2);
    }
    assert.ok(!h.hooksOf('statusApplied').some((e) => e.status === 'stun' && e.source === h.unit(id)));
    assert.deepEqual(h.battle.errors, []);
    return h.events;
  };
  assert.deepEqual(play('a'), play('a'), 'the same seed yields identical casts, hits, and status events');
  play('a', 'death', true);
  play('b', 'retreat', true);
});

test('damageDealt filters the final damage type and requires settlement against a survivor', (t) => {
  const f = fixture(t),
    pluginId = 'damage-probe';
  const dsl = {
    dsl: 1,
    talents: [
      {
        when: 'damageDealt',
        if: { damageType: 'phys' },
        do: [{ status: { target: 'target', key: 'stun', duration: 1 } }],
      },
      {
        when: 'damageDealt',
        if: { damageType: 'arts' },
        do: [{ status: { target: 'target', key: 'slow', duration: 1, value: 0.4 } }],
      },
    ],
  };
  f.put(pluginId, { permissions: ['data.add', 'dsl'], operators: ['op.json'] }, { 'op.json': operator(pluginId, dsl) });
  const set = buildContentSet({ registry: f.registry, ids: [pluginId] });
  assert.deepEqual(set.problems, []);
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    units: [{ chessId: 'chess_x_damage_probe_caster_a', row: 10, col: 3 }],
  });
  h.step();
  const b = h.battle,
    source = h.unit(1);
  const enemy = () => h.spawn('enemy_1007_slime', { pos: [10, 10] });
  const target = enemy();
  const hit = (type, amount, extra = {}) => b.dealDamage({ source, target, type, amount, ...extra });
  b.addBuff(target, { key: 'barrier', shield: 1000 });
  assert.equal(hit('arts', 100), 0);
  assert.ok(!target.findBuff('slow'));
  b.removeBuff(target, target.findBuff('barrier'));
  assert.equal(hit('arts', 0), 0);
  hit('arts', 10, { tags: ['dsl'] });
  assert.ok(!target.findBuff('slow'));
  b.addBuff(target, { key: 'special-hp', flags: { hitCountArts: true } });
  assert.equal(hit('phys', 100), 0, 'positive settlement can leave HP intact');
  assert.ok(target.findBuff('stun'));
  assert.ok(!target.findBuff('slow'));
  assert.equal(hit('arts', 100), 1);
  assert.ok(target.findBuff('slow'));
  const lethal = enemy();
  b.dealDamage({ source, target: lethal, type: 'arts', amount: 1e6 });
  assert.equal(lethal.alive, false);
  assert.ok(!lethal.findBuff('slow'));
  assert.equal(budgetUsed(b, pluginId), 2);
});

test('statusZone clamps computed bounds, composes overlapping slows, and stops at the action budget', () => {
  const h = makeBattle({ autoFinish: false, units: [{ chessId: 'chess_char_1_01_a', row: 10, col: 3 }] });
  h.step();
  const b = h.battle,
    unit = h.unit(1);
  const target = h.spawn('enemy_1007_slime', { pos: [10, 10] });
  const outside = h.spawn('enemy_1007_slime', { pos: [10, 14] });
  target.x = unit.x + 7;
  outside.x = unit.x + 11;
  target.y = outside.y = unit.y;
  target.pauseUntil = outside.pauseUntil = Infinity;
  const speed = target.s.moveSpeed;
  const cast = (pluginId, budget, radius, duration, value) => {
    const env = { pluginId, budget };
    const rt = makeRuntime(b, unit, env);
    runActions([{ statusZone: { key: 'slow', radius, duration, value, fx: 'blackHole' } }], rt);
  };
  cast('wide-probe', 1000, { mul: [10, 10] }, { mul: [10, 10] }, 0.2);
  const [wide] = b.snapshot().blackHoles;
  assert.equal(wide[3], 10);
  close(wide[5] - wide[4], 30);
  assert.ok(!outside.findBuff('slow'));
  cast('short-probe', 1, 8, 2, 0.6);
  const before = b.snapshot();
  close(target.s.moveSpeed, speed * 0.4);
  h.run(0.25);
  close(target.s.moveSpeed, speed * 0.8);
  assert.equal(b.snapshot().blackHoles.length, 1);
  assert.equal(before.blackHoles.length, 2);
  assert.equal(budgetUsed(b, 'short-probe'), 1);
  assert.ok(b.errors.some((e) => JSON.stringify(e).includes('action budget 1 exceeded')));
});

test('a bad DSL spec, a spoofed pluginId, a missing permission and an official chess are refused', (t) => {
  const f = fixture(t);
  const put = (manifest, documents) => {
    f.put('data-demo', manifest, documents);
    return buildContentSet({ registry: f.registry, ids: ['data-demo'] });
  };
  const bad = put(
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    { 'op.json': operator('data-demo', {}) },
  );
  assert.equal(bad.cs, undefined);
  assert.equal(bad.problems[0].code, 'PLUGIN_DSL_VERSION');
  assert.equal(f.registry.plugin('data-demo').status, 'loaded');

  const spoof = put(
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    { 'op.json': operator('data-demo', { ...passive, pluginId: 'other-plug' }) },
  );
  assert.equal(spoof.cs, undefined);
  assert.equal(spoof.problems[0].code, 'PLUGIN_DSL_PLUGIN_ID');

  const bare = put(
    { permissions: ['data.add'], operators: ['op.json'] },
    { 'op.json': operator('data-demo', passive) },
  );
  assert.equal(bare.cs, undefined);
  assert.ok(bare.problems.some((p) => p.code === 'PLUGIN_CONTENT_PERMISSION'));

  const official = put(
    { permissions: ['data.patch', 'dsl'], data: ['p.json'] },
    {
      'p.json': {
        patch: 1,
        ops: [{ op: 'merge', file: 'chess', id: 'chess_char_1_02_a', value: { dsl: passive, pluginId: 'data-demo' } }],
      },
    },
  );
  assert.equal(official.cs, undefined);
  assert.ok(official.problems.some((p) => p.code === 'PLUGIN_DSL_PLUGIN_ID'));

  f.put('data-demo', { permissions: ['dsl'], dsl: ['p.json'] }, { 'p.json': { dsl: 1 } });
  assert.equal(f.registry.plugin('data-demo'), null);
  assert.ok(f.registry.report().skipped.some((p) => p.problems.some((s) => s.includes('PLUGIN_DSL_META'))));

  f.put(
    'data-demo',
    { permissions: ['dsl'], dsl: ['p.json'] },
    {
      'p.json': {
        dsl: 1,
        pluginId: 'other-plug',
        meta: {
          key: 'effect:other-plug:income',
          on: [{ when: 'income', do: [{ funds: { amount: 1, setIncome: true } }] }],
        },
      },
    },
  );
  assert.equal(f.registry.plugin('data-demo'), null);
  assert.ok(f.registry.report().skipped.some((p) => p.problems.some((s) => s.includes('PLUGIN_DSL_PLUGIN_ID'))));
});

test('DSL in two data plugins spends each plugin id budget', (t) => {
  const f = fixture(t);
  const wide = {
    dsl: 1,
    talents: [{ when: 'deploy', do: [{ buff: { target: 'self', key: 'keep', duration: 30, mods: { atkFlat: 50 } } }] }],
  };
  const tiny = { dsl: 1, budget: 2, talents: [{ when: 'every', seconds: 1 / 30, do: [{ dp: { amount: 1 } }] }] };
  f.put(
    'wideplug',
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    { 'op.json': melee('wideplug', wide) },
  );
  f.put(
    'tinyplug',
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    { 'op.json': melee('tinyplug', tiny) },
  );
  const set = buildContentSet({ registry: f.registry, ids: ['wideplug', 'tinyplug'] });
  assert.deepEqual(set.problems, [], JSON.stringify(set.problems));
  assert.equal(set.data.chess.chess_x_wideplug_keep_a.pluginId, 'wideplug');
  assert.equal(set.data.chess.chess_x_tinyplug_keep_a.pluginId, 'tinyplug');
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    timeLimit: 5,
    flags: { dpPerSec: 0 },
    units: [
      { chessId: 'chess_x_wideplug_keep_a', row: 10, col: 5 },
      { chessId: 'chess_x_tinyplug_keep_a', row: 10, col: 6 },
    ],
  });
  h.step(1);
  h.run(0.4);
  const v = h.unit('chess_x_wideplug_keep_a');
  const buff = v.findBuff('keep');
  assert.ok(buff, 'the wide budget still holds its buff');
  assert.ok(buff.tags.includes('plugin:wideplug'));
  assert.notEqual(v.s.atk, 100);
  assert.ok(budgetUsed(h.battle, 'tinyplug') > 0);
  assert.notEqual(budgetUsed(h.battle, 'wideplug'), budgetUsed(h.battle, 'tinyplug'));
  assert.equal(h.battle.errors.filter((e) => e.label === 'plugin:wideplug').length, 0);
  assert.equal(h.battle.errors.filter((e) => e.label === 'plugin:tinyplug').length, 1);
});

test('a PLUGIN_DSL_* kit throw ends the battle; any other throw is still the generic kit', () => {
  const id = 'chess_char_1_02_a';
  const boom = (code) => () => {
    const e = new Error('kit');
    if (code) e.code = code;
    throw e;
  };
  const bad = makeBattle({ units: [{ chessId: id, row: 10, col: 5 }], kits: { [id]: boom('PLUGIN_DSL_VERSION') } });
  assert.equal(bad.battle.finished, true);
  assert.equal(bad.battle.started, true);
  assert.equal(bad.battle.reason, 'forced');
  assert.equal(bad.battle.contentFault.layer, 'setupUnitKit');
  assert.equal(bad.battle.contentFault.code, 'PLUGIN_DSL_VERSION');
  assert.ok(
    bad.battle.errors.some((e) => e.label === 'content:dsl' && String(e.message).includes('PLUGIN_DSL_VERSION')),
  );
  assert.equal(bad.result().reason, 'forced');
  assert.ok(bad.result().errors > 0);
  bad.step();
  assert.equal(bad.battle.time, 0);
  const plain = makeBattle({ units: [{ chessId: id, row: 10, col: 5 }], kits: { [id]: boom(null) } });
  plain.step();
  const g = plain.unit(id);
  assert.equal(g.kit.generic, true);
  assert.equal(g.skill.noSkill, false);
  assert.equal(plain.battle.finished, false);
  // PLUGIN_DATA_BOUND on a chess that has no dsl is not a content fault.
  const other = makeBattle({ units: [{ chessId: id, row: 10, col: 5 }], kits: { [id]: boom('PLUGIN_DATA_BOUND') } });
  other.step();
  assert.equal(other.unit(id).kit.generic, true);
  assert.equal(other.battle.contentFault, undefined);
});

const incomeDoc = (id, key = `effect:${id}:income`, amount = 15) => ({
  dsl: 1,
  pluginId: id,
  meta: { key, on: [{ when: 'income', do: [{ funds: { amount, setIncome: true } }] }] },
});

test('potDown cannot attach dsl or pluginId, and a form DSL write needs the owner and the dsl permission', (t) => {
  const f = fixture(t);
  f.put(
    'alpha',
    { permissions: ['data.patch'], data: ['p.json'] },
    {
      'p.json': {
        patch: 1,
        ops: [
          {
            op: 'merge',
            file: 'chess',
            id: 'chess_char_1_02_a',
            value: { potDown: { 4: { dsl: { dsl: 2 }, pluginId: 'victim', atk: 1 } } },
          },
        ],
      },
    },
  );
  const pot = buildContentSet({ registry: f.registry, ids: ['alpha'] });
  assert.equal(pot.cs, undefined);
  assert.ok(
    pot.problems.some(
      (p) =>
        p.code === 'PLUGIN_DSL_PLUGIN_ID' &&
        p.plugin === 'alpha' &&
        /potDown cannot write dsl or pluginId/.test(p.message),
    ),
  );

  f.put(
    'alpha',
    { permissions: ['data.patch'], data: ['p.json'] },
    {
      'p.json': {
        patch: 1,
        ops: [{ op: 'merge', file: 'chess', id: 'chess_char_1_02_a', value: { potDown: { 4: { 'stats.atk': 1 } } } }],
      },
    },
  );
  const stat = buildContentSet({ registry: f.registry, ids: ['alpha'] });
  assert.deepEqual(stat.problems, [], JSON.stringify(stat.problems));
  assert.equal(stat.data.chess.chess_char_1_02_a.potDown['4']['stats.atk'], 1);

  const body = operator('alpha', null);
  delete body.kit;
  f.put('alpha', { permissions: ['data.add'], operators: ['op.json'] }, { 'op.json': body });
  const alone = buildContentSet({ registry: f.registry, ids: ['alpha'] });
  assert.deepEqual(alone.problems, [], JSON.stringify(alone.problems));
  const forms = alone.data.backups.units.char_608_acpion.forms;
  const status = Object.keys(forms)[0];
  assert.equal(forms[status].dsl, undefined);
  f.put(
    'bravo',
    { permissions: ['data.patch'], requires: { alpha: '*' }, data: ['p.json'] },
    {
      'p.json': {
        patch: 1,
        ops: [
          {
            op: 'merge',
            file: 'backups',
            path: ['units', 'char_608_acpion', 'forms', status],
            value: { dsl: { dsl: 1, skill: { kind: 'passive', mods: { atkFlat: 50 } } }, pluginId: 'alpha' },
          },
        ],
      },
    },
  );
  const form = buildContentSet({ registry: f.registry, ids: ['alpha', 'bravo'] });
  assert.equal(form.cs, undefined);
  assert.ok(form.problems.some((p) => p.code === 'PLUGIN_CONTENT_PERMISSION' && p.plugin === 'bravo'));
  assert.ok(
    form.problems.some(
      (p) => p.code === 'PLUGIN_DSL_PLUGIN_ID' && p.plugin === 'bravo' && /only the record owner/.test(p.message),
    ),
  );
});

test('a data patch cannot rewrite the reserved dsl table', (t) => {
  const f = fixture(t);
  f.put(
    'alpha',
    { permissions: ['dsl'], dsl: ['dsl/income.json'] },
    { 'dsl/income.json': incomeDoc('alpha', 'effect:alpha:income', 15) },
  );
  const own = buildContentSet({ registry: f.registry, ids: ['alpha'] });
  assert.deepEqual(own.problems, []);
  assert.equal(own.data.dsl.alpha[0].meta.on[0].do[0].funds.amount, 15);
  f.put(
    'bravo',
    { permissions: ['data.patch'], data: ['p.json'] },
    {
      'p.json': {
        patch: 1,
        ops: [{ op: 'set', file: 'dsl', id: 'alpha', value: [incomeDoc('alpha', 'effect:alpha:income', 99)] }],
      },
    },
  );
  const stolen = buildContentSet({ registry: f.registry, ids: ['alpha', 'bravo'] });
  assert.equal(stolen.cs, undefined);
  assert.equal(stolen.data, undefined);
  const hit = stolen.problems.find((p) => p.code === 'PLUGIN_DSL_PLUGIN_ID' && p.plugin === 'bravo');
  assert.ok(hit, JSON.stringify(stolen.problems));
  assert.match(hit.message, /reserved dsl table/);
});

test('another plugin cannot replace a record DSL; the owner can', (t) => {
  const f = fixture(t);
  const first = { dsl: 1, skill: { kind: 'passive', mods: { atkPct: 0.1 } } };
  const next = { dsl: 1, skill: { kind: 'passive', mods: { atkPct: 0.25 } } };
  f.put(
    'alpha',
    { permissions: ['data.add', 'data.patch', 'dsl'], data: ['rec.json', 'patch.json'] },
    {
      'rec.json': { records: 1, entries: [operator('alpha', first)] },
      'patch.json': {
        patch: 1,
        ops: [{ op: 'set', file: 'chess', id: 'chess_x_alpha_caster_a', path: ['dsl'], value: next }],
      },
    },
  );
  const own = buildContentSet({ registry: f.registry, ids: ['alpha'] });
  assert.deepEqual(own.problems, [], JSON.stringify(own.problems));
  assert.equal(own.data.chess.chess_x_alpha_caster_a.pluginId, 'alpha');
  assert.equal(own.data.chess.chess_x_alpha_caster_a.dsl.skill.mods.atkPct, 0.25);

  f.put('alpha', { permissions: ['data.add', 'dsl'], operators: ['op.json'] }, { 'op.json': melee('alpha', first) });
  const stolenSpec = { dsl: 1, budget: 2, talents: [{ when: 'every', seconds: 1 / 30, do: [{ dp: { amount: 1 } }] }] };
  f.put(
    'bravo',
    { permissions: ['data.patch', 'dsl'], requires: { alpha: '*' }, data: ['p.json'] },
    {
      'p.json': {
        patch: 1,
        ops: [{ op: 'set', file: 'chess', id: 'chess_x_alpha_keep_a', path: ['dsl'], value: stolenSpec }],
      },
    },
  );
  const stolen = buildContentSet({ registry: f.registry, ids: ['alpha', 'bravo'] });
  assert.equal(stolen.cs, undefined);
  assert.equal(stolen.data, undefined);
  assert.ok(stolen.problems.some((p) => p.code === 'PLUGIN_DSL_PLUGIN_ID' && p.plugin === 'bravo'));
  assert.equal(
    stolen.problems.some((p) => p.plugin === 'alpha' && p.code === 'PLUGIN_DSL_PLUGIN_ID'),
    false,
  );
});

test('DSL literals above the official cap are refused; an in-range product is clamped', (t) => {
  const f = fixture(t);
  const put = (dsl) => {
    f.put(
      'bounds',
      { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
      { 'op.json': operator('bounds', dsl) },
    );
    return buildContentSet({ registry: f.registry, ids: ['bounds'] });
  };
  const cases = [
    [{ dsl: 1, skill: { kind: 'passive', mods: { atkPct: 1e9 } } }, /黑板 atk/, /300/],
    [{ dsl: 1, skill: { kind: 'passive', ammo: 1e9 } }, /黑板 ammo/, /64/],
    [{ dsl: 1, skill: { kind: 'passive', spCost: 1e9 } }, /字段 skill\.spCost/, /1100/],
    [{ dsl: 1, skill: { kind: 'passive', initSp: 1e9 } }, /字段 skill\.initSp/, /950/],
    [{ dsl: 1, skill: { kind: 'passive', attack: { atkScale: 1e9 } } }, /黑板 atk_scale/, /80/],
  ];
  for (const [dsl, key, cap] of cases) {
    const set = put(dsl);
    assert.equal(set.cs, undefined, JSON.stringify(set.problems));
    const hit = set.problems.find((p) => p.code === 'PLUGIN_DATA_BOUND');
    assert.ok(hit, JSON.stringify(set.problems));
    assert.match(hit.message, key);
    assert.match(hit.message, cap);
  }

  f.put(
    'mulcap',
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    {
      'op.json': operator('mulcap', { dsl: 1, skill: { kind: 'passive', mods: { atkPct: { mul: [100, 100] } } } }),
    },
  );
  f.put(
    'mulbig',
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    {
      'op.json': operator('mulbig', { dsl: 1, skill: { kind: 'passive', mods: { atkPct: { mul: [1e9, 1e9] } } } }),
    },
  );
  const set = buildContentSet({ registry: f.registry, ids: ['mulcap', 'mulbig'] });
  assert.deepEqual(set.problems, [], JSON.stringify(set.problems));
  const h = makeBattle({
    data: new DataSource(set.data),
    units: [
      { chessId: 'chess_x_mulcap_caster_a', row: 10, col: 5 },
      { chessId: 'chess_x_mulbig_caster_a', row: 10, col: 6 },
    ],
  });
  h.step();
  for (const id of ['chess_x_mulcap_caster_a', 'chess_x_mulbig_caster_a']) {
    const u = h.unit(id);
    assert.equal(u.kit.skill.mods.atkPct, 300);
    close(u.s.atk, 60200);
  }
});

test('a one-skill DSL kit binds the default skill for shop and a stand-in', (t) => {
  const f = fixture(t);
  f.put(
    'data-demo',
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    { 'op.json': operator('data-demo', passive) },
  );
  const set = buildContentSet({ registry: f.registry, ids: ['data-demo'] });
  assert.deepEqual(set.problems, [], JSON.stringify(set.problems));
  const h = makeBattle({
    data: new DataSource(set.data),
    units: [
      { chessId: 'chess_x_data_demo_caster_a', row: 10, col: 4 },
      { chessId: 'chess_x_data_demo_caster_b', row: 10, col: 5 },
    ],
  });
  h.step();
  close(h.unit('chess_x_data_demo_caster_a').s.atk, 300);
  close(h.unit('chess_x_data_demo_caster_b').s.atk, 450);
  assert.equal(h.unit('chess_x_data_demo_caster_a').kit.skillSource, undefined);

  const raw = { dsl: passive, pluginId: 'data-demo', skills: [{ skillId: 'skx_data_demo_caster_1' }] };
  const def = {
    standInFor: 'char_replaced',
    charId: 'char_x_data_demo_caster',
    skill: { id: 'skx_data_demo_caster_1' },
    raw,
  };
  const selected = selectSkillSpec(kitOf(def)({}, raw, def), {}, raw, def);
  assert.equal(selected.skillSource, 'skills');
  assert.equal(selected.skill.mods.atkPct, 0.5);
  const many = { ...raw, skills: [{ skillId: 'skx_data_demo_caster_1' }, { skillId: 'skx_data_demo_caster_2' }] };
  const unbound = kitOf(def)({}, many, { ...def, raw: many });
  assert.equal(unbound.skills, undefined);
});

test('the runtime validator refuses schema-closed fields, including through buildContentSet', (t) => {
  const f = fixture(t);
  f.put(
    'typo',
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    {
      'op.json': operator('typo', { dsl: 1, skill: { kind: 'passive', modz: { atkPct: 1 } } }),
    },
  );
  const skill = buildContentSet({ registry: f.registry, ids: ['typo'] });
  assert.equal(skill.cs, undefined);
  assert.ok(skill.problems.some((p) => p.code === 'PLUGIN_DSL_SKILL'));
  assert.equal(f.registry.plugin('typo').status, 'loaded');

  f.put(
    'aim',
    { permissions: ['data.add', 'dsl'], operators: ['op.json'] },
    {
      'op.json': operator('aim', { dsl: 1, skill: { kind: 'passive', targeting: { rangeGird: [[0, 1]] } } }),
    },
  );
  const aim = buildContentSet({ registry: f.registry, ids: ['aim'] });
  assert.equal(aim.cs, undefined);
  assert.ok(aim.problems.some((p) => p.code === 'PLUGIN_DSL_SKILL'));

  f.put(
    'badprep',
    { permissions: ['dsl'], dsl: ['p.json'] },
    {
      'p.json': {
        dsl: 1,
        pluginId: 'badprep',
        meta: { key: 'effect:badprep:income', on: [{ when: 'income', do: [{ funds: 123 }] }] },
      },
    },
  );
  assert.equal(f.registry.plugin('badprep'), null);
  assert.ok(f.registry.report().skipped.some((p) => p.problems.some((s) => String(s).includes('PLUGIN_DSL_ACTION'))));
  const skipped = buildContentSet({ registry: f.registry, ids: ['badprep'] });
  assert.equal(skipped.cs, undefined);
  assert.ok(skipped.problems.some((p) => p.code === 'PLUGIN_UNKNOWN'));
});

test('a prep key for another plugin, or an empty meta.on, fails the content set and still loads', (t) => {
  const f = fixture(t);
  const refuse = (id, doc) => {
    f.put(id, { permissions: ['dsl'], dsl: ['p.json'] }, { 'p.json': doc });
    assert.equal(f.registry.plugin(id).status, 'loaded', id);
    const set = buildContentSet({ registry: f.registry, ids: [id] });
    assert.equal(set.cs, undefined, id);
    assert.ok(
      set.problems.some((p) => p.code === 'PLUGIN_DSL_META'),
      JSON.stringify(set.problems),
    );
  };
  refuse('badkey', incomeDoc('badkey', 'effect:other:income'));
  refuse('emptykey', { dsl: 1, pluginId: 'emptykey', meta: {} });
  refuse('blankon', { dsl: 1, pluginId: 'blankon', meta: { key: 'effect:blankon:income', on: [] } });
});

test('a DSL literal that reaches kit setup is a content fault, not a fight', () => {
  const vanilla = getData({ log: { info() {}, warn() {}, error() {}, debug() {} } });
  rememberOfficialBounds(vanilla);
  const id = 'chess_char_1_02_a';
  const rec = {
    ...vanilla.chess[id],
    pluginId: 'victim',
    dsl: { dsl: 1, skill: { kind: 'passive', mods: { atkPct: 1e9 } } },
  };
  const bad = makeBattle({
    data: new DataSource({ ...vanilla, chess: { ...vanilla.chess, [id]: rec } }),
    units: [{ chessId: id, row: 10, col: 5 }],
  });
  assert.equal(bad.battle.finished, true);
  assert.equal(bad.battle.reason, 'forced');
  assert.equal(bad.battle.contentFault.code, 'PLUGIN_DATA_BOUND');
  assert.equal(bad.battle.contentFault.layer, 'setupUnitKit');
  assert.ok(
    bad.battle.errors.some((e) => e.label === 'content:dsl' && String(e.message).includes('PLUGIN_DATA_BOUND')),
  );
  assert.equal(bad.result().reason, 'forced');
  assert.ok(bad.result().errors > 0);
});

test('Cipher casts at the permanent extended edge of the Patron grid', (t) => {
  const set = characterContent(t, 'hsr-cipher');
  const id = 'chess_x_hsr_cipher_one_b';
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    units: [{ chessId: id, row: 10, col: 5, dir: 'RIGHT' }],
  });
  h.b.start();
  const unit = h.unit(id);
  unit.atkCd = 20;
  h.spawn('dummy', { pos: [10, 9], routeIndex: 0, def: enemyRec({ key: 'dummy', hp: 50000, speed: 0 }) });
  unit.skill.gainSp(18, 'talent');
  h.step();
  assert.equal(unit.skill.activations, 0);
  h.b.addBuff(unit, { key: 'module', mods: { rangeExtend: 1 }, persist: true });
  h.step();
  assert.equal(unit.skill.activations, 1);
});

test('Cipher banks in-range non-true damage and pays the ledger once', (t) => {
  const set = characterContent(t, 'hsr-cipher');
  for (const elite of [false, true]) {
    const id = 'chess_x_hsr_cipher_one_' + (elite ? 'b' : 'a');
    const h = makeBattle({
      data: new DataSource(set.data),
      autoFinish: false,
      units: [{ chessId: id, row: 10, col: 5, dir: 'RIGHT' }],
    });
    h.b.start();
    const unit = h.unit(id);
    const spawn = (col, hp) =>
      h.spawn('dummy', {
        pos: [10, col],
        routeIndex: 0,
        def: enemyRec({ key: 'dummy', hp, res: 0, def: 0, speed: 0 }),
      });
    const main = spawn(6, 50000),
      neighbor = spawn(5, 10000);
    const hit = (target, amount, type) => h.b.dealDamage({ source: unit, target, type, amount });
    const multiplier = elite ? 1.15 : 1.1,
      rate = 0.1;
    unit.atkCd = 20;
    h.step();
    close(hit(main, 1000, 'arts'), 1000 * multiplier);
    close(hit(main, 1000, 'true'), 1000);
    close(hit(neighbor, 1000, 'arts'), 1000);
    hit(spawn(9, 10000), 1000, 'arts');
    const ledger = 1000 * (multiplier + 1) * rate;
    const payout = [];
    h.b.on('damageApplied', (ctx) => {
      if (ctx.dmg.type === 'true') payout.push(ctx.hpRemoved);
    });
    unit.skill.gainSp(18, 'talent');
    h.step();
    assert.equal(unit.skill.activations, 1);
    assert.equal(payout.length, 1);
    close(payout[0], ledger);

    close(neighbor.s.dmgDealtMul, elite ? 0.85 : 0.9);
    // The finishing blow records the HP left. Its credit survives retargeting.
    main.hp = 100;
    close(hit(main, 5000, 'phys'), 100);
    assert.ok(neighbor.buffs.some((b) => b.key.includes('patronMark')));
    unit.skill.gainSp(18, 'talent');
    assert.ok(h.runUntil(() => unit.skill.activations === 2, 3));
    assert.equal(payout.length, 2);
    close(payout[1], 100 * rate);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Little Ica follows without taking a tile, heals per target, and After Rain preserves current HP', (t) => {
  const set = characterContent(t, 'hsr-hyacine');
  for (const elite of [false, true]) {
    const id = 'chess_x_hsr_hyacine_one_' + (elite ? 'b' : 'a');
    const h = makeBattle({
      data: new DataSource(set.data),
      autoFinish: false,
      units: [
        { chessId: id, row: 10, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_char_1_02_a', row: 10, col: 6, dir: 'RIGHT' },
      ],
    });
    h.b.start();
    const unit = h.unit(id),
      ally = h.unit('chess_char_1_02_a');
    const ica = h.b.allyUnits.find((a) => a.ownerUnit === unit);
    assert.equal(ica.defId, 'token_x_hsr_hyacine_ica');
    assert.equal(ica.s.blockCnt, 0);
    assert.equal(h.b._occ[10 * COLS + 5], unit);
    assert.equal(h.b.relocate(unit, 9, 5), true);
    h.step();
    assert.equal(ica.tileR, 9);
    assert.equal(h.b.relocate(unit, 10, 5), true);
    h.step();
    const foe = h.spawn('dummy', { pos: [10, 9], routeIndex: 0, def: enemyRec({ key: 'dummy', speed: 0, atk: 0 }) });
    const hit = (target) => h.b.dealDamage({ source: foe, target, amount: 550, type: 'true' });
    const selfPaid = h.b.dealHPLose({ source: ally, target: ally, amount: 50 });
    close(ally.hp, ally.maxHp - selfPaid);
    h.b.heal({ source: unit, target: ally, amount: selfPaid });

    const base = ally.maxHp,
      speed = ally.s.aspd;
    hit(ally);
    close(ally.hp, base - 550);
    hit(ally);
    close(ally.hp, base - 1100);
    hit(unit);
    close(unit.hp, unit.maxHp - 550);
    const before = ally.hp;
    unit.atkCd = 20;
    unit.skill.gainSp(24, 'talent');
    h.step();
    assert.equal(unit.skill.activations, 1);
    close(ally.maxHp, base * (elite ? 1.2 : 1.15));
    close(ally.hp, before + unit.maxHp * (elite ? 0.08 : 0.06));
    h.run(2.1);
    hit(ally);
    close(ally.s.aspd, speed + (elite ? 30 : 20));
    const saved = ally.hp;
    unit.skill.end('test');
    close(ally.maxHp, base);
    close(ally.hp, Math.min(saved, base));
    h.b.retreat(unit);
    assert.equal(ica.alive, false);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Little Ica rescues enemy-credited source-less damage and restores After Rain after redeployment', (t) => {
  const set = characterContent(t, 'hsr-hyacine');
  for (const elite of [false, true]) {
    const id = 'chess_x_hsr_hyacine_one_' + (elite ? 'b' : 'a');
    const h = makeBattle({
      data: new DataSource(set.data),
      autoFinish: false,
      units: [
        { chessId: id, row: 10, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_char_1_02_a', row: 10, col: 6, dir: 'RIGHT' },
      ],
    });
    h.b.start();
    const unit = h.unit(id),
      ally = h.unit('chess_char_1_02_a');
    const enemy = h.spawn('dummy', {
      pos: [10, 9],
      routeIndex: 0,
      def: enemyRec({ key: 'dummy', hp: 50000, speed: 0, atk: 0 }),
    });
    unit.atkCd = 100;
    ally.atkCd = 100;
    h.b.dealHPLose({ source: ally, target: ally, amount: 500 });
    unit.skill.gainSp(24, 'talent');
    h.step();
    assert.ok(unit.skill.active);
    const rescue = unit.maxHp * (elite ? 0.05 : 0.04);
    const speed = ally.s.aspd;
    const before = ally.hp;
    h.b.dealDamage({ source: null, credit: enemy, target: ally, amount: 200, type: 'true' });
    close(ally.hp, before - 200 + rescue);
    close(ally.s.aspd, speed + (elite ? 30 : 20));
    const after = ally.hp;
    h.b.dealDamage({ source: null, credit: enemy, target: ally, amount: 100, type: 'true' });
    close(ally.hp, after - 100);
    h.run(2.1);
    const friendly = ally.hp;
    h.b.dealDamage({ source: null, credit: unit, target: ally, amount: 100, type: 'true' });
    close(ally.hp, friendly - 100);
    const cap = ally.maxHp;
    h.b.retreat(ally, { reason: 'raid' });
    assert.ok(h.b.redeploy(ally, { free: true, tile: [10, 6], keepSp: true }));
    const redeployedHp = ally.hp;
    h.step();
    close(ally.maxHp, cap);
    close(ally.hp, redeployedHp);
    unit.skill.end('test');
    close(ally.maxHp, cap / (elite ? 1.2 : 1.15));
    close(ally.hp, Math.min(redeployedHp, ally.maxHp));
    assert.deepEqual(h.b.errors, []);
  }
});

test('Cipher reconstructs actual HP loss and payout after boss-field CreditPool takeover without duplicate pool credit', (t) => {
  const set = characterContent(t, 'hsr-cipher');
  const ds = new DataSource({ ...set.data, stages: { ...set.data.stages, flat: flatStage() } });
  const spec = buildBattleSpec({
    battleId: 'cipher-takeover',
    fieldId: 'b1',
    kind: 'boss',
    seed: 1,
    modeId: 'mode_multi_normal',
    round: 14,
    stageId: 'flat',
    bossId: 'boss_1',
    boss: { poolHp: 100000, poolMax: 100000 },
    players: [
      {
        playerId: 'p1',
        seat: 0,
        side: 'L',
        colOffset: 0,
        units: [{ uid: 11, chessId: 'chess_x_hsr_cipher_one_b', row: 3, col: 5, dir: 'RIGHT' }],
        bonds: {},
        playerEffects: [],
      },
    ],
    spawns: [],
    routes: [],
  });
  const playBoss = (sharedBoss, onAfterAcked) => {
    const b = createBattleFromSpec(spec, ds, { sharedBoss, recordEvents: false, quiet: true });
    b.start();
    const cipher = b.allyUnits.find((u) => u.defId === 'chess_x_hsr_cipher_one_b');
    cipher.atkCd = 100;
    const boss = b.spawnEnemy('enemy_1422_lrsldr', {
      tag: 'boss',
      pos: [3, 6],
      def: enemyRec({ key: 'enemy_1422_lrsldr', hp: 100000, def: 0, res: 0, speed: 0, atk: 0 }),
    });
    const neighbor = b.spawnEnemy('dummy', {
      pos: [3, 7],
      def: enemyRec({ key: 'dummy', hp: 50000, def: 0, res: 0, speed: 0, atk: 0 }),
    });
    const payouts = [];
    b.on('damageApplied', (ctx) => {
      if (ctx.dmg.type === 'true') payouts.push(ctx.hpRemoved);
    });
    b.step();
    assert.ok(boss.buffs.some((buf) => buf.key === 'cipher:patronMark'));
    // Shielded hit tests actual HP removed (not nominal damage) inside the acknowledged portion.
    b.addBuff(boss, { key: 'test:barrier', shield: 400, duration: 10 });
    const firstRemoved = b.dealDamage({ source: cipher, target: boss, amount: 1000, type: 'arts' });
    close(firstRemoved, 1000 * 1.15 - 400);
    const secondRemoved = b.dealDamage({ source: cipher, target: boss, amount: 1000, type: 'phys' });
    close(secondRemoved, 1000 * 1.15);
    const acked = firstRemoved + secondRemoved;
    if (onAfterAcked) onAfterAcked(b, acked);
    const postRemoved = b.dealDamage({ source: cipher, target: boss, amount: 1000, type: 'arts' });
    close(postRemoved, 1000 * 1.15);
    cipher.skill.gainSp(18, 'talent');
    b.step();
    assert.equal(cipher.skill.activations, 1);
    assert.equal(payouts.length, 1);
    const expectedTotal = (acked + postRemoved) * 0.1;
    close(payouts[0], expectedTotal);

    assert.deepEqual(b.errors, []);
    return { b, acked, postRemoved, payouts, expectedTotal, neighborDamage: neighbor.stats.taken };
  };

  const clientPool = new LocalBossPool(100000, 100000);
  const uninterrupted = playBoss(clientPool);

  const serverPool = new SharedBossPool(100000);
  serverPool.damage('p1', uninterrupted.acked);
  const creditPool = new CreditPool(serverPool, { acked: uninterrupted.acked });
  const takeover = playBoss(creditPool, (b, acked) => {
    close(acked, uninterrupted.acked);
    assert.equal(serverPool.hp, 100000 - uninterrupted.acked, 'replayed acked hits never double-credit the pool');
    assert.deepEqual(b.leaderHits(), [], 'replayed hits inside acked add no leaderHits');
    assert.equal(b.result().perPlayer.p1.bossDamage, 0);
  });

  close(serverPool.hp, 100000 - uninterrupted.acked - uninterrupted.postRemoved - takeover.payouts[0]);
  close(takeover.payouts[0], uninterrupted.payouts[0]);

  close(takeover.b.result().perPlayer.p1.bossDamage, uninterrupted.postRemoved + takeover.payouts[0]);
  close(takeover.b.result().perPlayer.p1.damageDealt, uninterrupted.b.result().perPlayer.p1.damageDealt);
  assert.equal(takeover.b.leaderHits().length, 1);
  close(takeover.b.leaderHits()[0].dmg, uninterrupted.postRemoved + takeover.payouts[0]);
});

test('Cipher updates Patron live on hit before the next spatial index rebuild', (t) => {
  const set = characterContent(t, 'hsr-cipher');
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    units: [{ chessId: 'chess_x_hsr_cipher_one_b', row: 10, col: 5, dir: 'RIGHT' }],
  });
  h.b.start();
  const unit = h.unit('chess_x_hsr_cipher_one_b');
  unit.atkCd = 100;
  const low = h.spawn('dummy', {
    pos: [10, 6],
    routeIndex: 0,
    def: enemyRec({ key: 'dummy', hp: 10000, def: 0, res: 0, speed: 0 }),
  });
  h.step();
  assert.ok(low.buffs.some((b) => b.key === 'cipher:patronMark'));

  // Spawn a higher-Max-HP target, a stealthed higher-Max-HP target, and an equal-Max-HP tie without stepping.
  const stealthed = h.spawn('dummy', {
    pos: [10, 7],
    routeIndex: 0,
    def: enemyRec({ key: 'dummy', hp: 80000, def: 0, res: 0, speed: 0 }),
  });
  h.b.applyStatus(stealthed, 'stealth', { duration: 10, source: stealthed });
  const highA = h.spawn('dummy', {
    pos: [10, 7],
    routeIndex: 0,
    def: enemyRec({ key: 'dummy', hp: 50000, def: 0, res: 0, speed: 0 }),
  });
  const highB = h.spawn('dummy', {
    pos: [10, 6],
    routeIndex: 0,
    def: enemyRec({ key: 'dummy', hp: 50000, def: 0, res: 0, speed: 0 }),
  });
  assert.equal(h.b.enemiesInKeys(unit.rangeKeys, unit).includes(highA), false, 'spatial index has not rebuilt yet');

  // highB is closer to goal (col 6 vs col 7 in left-moving route); deterministic tie-breaking picks highB.
  const hit = h.b.dealDamage({ source: unit, target: highB, amount: 1000, type: 'arts' });
  close(hit, 1000 * 1.15);
  assert.equal(
    low.buffs.some((b) => b.key === 'cipher:patronMark'),
    false,
  );
  assert.equal(
    stealthed.buffs.some((b) => b.key === 'cipher:patronMark'),
    false,
  );
  assert.equal(
    highA.buffs.some((b) => b.key === 'cipher:patronMark'),
    false,
  );
  assert.equal(
    highB.buffs.some((b) => b.key === 'cipher:patronMark'),
    true,
  );

  const payouts = [];
  h.b.on('damageApplied', (ctx) => {
    if (ctx.dmg.type === 'true') payouts.push(ctx.hpRemoved);
  });
  unit.skill.gainSp(18, 'talent');
  h.step();
  assert.equal(payouts.length, 1);
  close(payouts[0], 1000 * 1.15 * 0.1);
  assert.deepEqual(h.b.errors, []);
});

test('Little Ica resists lethal ignoreSelect and HP-loss effects, Hyacine redeploys cleanly, and After Rain maintains range without Little Ica', (t) => {
  const set = characterContent(t, 'hsr-hyacine');
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    units: [
      { chessId: 'chess_x_hsr_hyacine_one_b', row: 10, col: 5, dir: 'RIGHT' },
      { chessId: 'chess_char_1_02_a', row: 10, col: 6, dir: 'RIGHT' },
      { chessId: 'chess_char_1_01_a', row: 10, col: 9, dir: 'RIGHT' },
    ],
  });
  h.b.start();
  const unit = h.unit('chess_x_hsr_hyacine_one_b');
  const allyIn = h.unit('chess_char_1_02_a');
  const allyOut = h.unit('chess_char_1_01_a');
  unit.atkCd = 100;
  allyIn.atkCd = 100;
  allyOut.atkCd = 100;
  const ica = h.b.allyUnits.find((a) => a.ownerUnit === unit);
  const foe = h.spawn('dummy', {
    pos: [10, 9],
    routeIndex: 0,
    def: enemyRec({ key: 'dummy', hp: 50000, speed: 0, atk: 0 }),
  });

  // Independently lethal ignoreSelect damage (Faith Link style), HP loss, and hostile status cannot harm Little Ica.
  assert.equal(
    h.b.dealDamage({ source: foe, target: ica, amount: 99999, type: 'phys', ignoreSelect: true, tags: ['faithLink'] }),
    0,
  );
  assert.equal(h.b.dealHPLose({ source: foe, target: ica, amount: 99999, type: 'true' }), 0);
  assert.equal(h.b.applyStatus(ica, 'stun', { duration: 5, source: foe, force: true }), false);
  assert.equal(ica.alive, true);
  assert.equal(ica.hp, ica.maxHp);

  // Rescues still work after lethal attempts against Little Ica.
  const baseIn = allyIn.maxHp;
  const baseOut = allyOut.maxHp;

  h.b.dealDamage({ source: foe, target: allyIn, amount: 400, type: 'true' });
  close(allyIn.hp, baseIn - 400);

  // Start After Rain, then force-retire Little Ica and check aura membership updates when allies leave/enter range.
  unit.skill.gainSp(24, 'talent');
  h.step();
  close(allyIn.maxHp, baseIn * 1.2);
  close(allyOut.maxHp, baseOut);
  h.b.retreat(ica, { permanent: true, reason: 'expired' });
  assert.equal(ica.alive, false);
  assert.equal(h.b.relocate(allyIn, 10, 3), true);
  assert.equal(h.b.relocate(allyOut, 10, 7), true);
  h.step();
  close(allyIn.maxHp, baseIn);
  close(allyOut.maxHp, baseOut * 1.2);
  // Rescues do not fire without Little Ica.
  const hpBeforeHit = allyOut.hp;
  h.b.dealDamage({ source: foe, target: allyOut, amount: 100, type: 'true' });
  close(allyOut.hp, hpBeforeHit - 100);

  // Killing and redeploying Hyacine restores a fresh Little Ica, rescues, and After Rain.
  h.b.kill(unit, foe);
  assert.equal(unit.alive, false);
  close(allyOut.maxHp, baseOut);
  assert.equal(h.b.redeploy(unit, { free: true }), true);
  h.step();
  const rebornIca = h.b.allyUnits.find((a) => a.ownerUnit === unit && a.alive);
  assert.ok(rebornIca && rebornIca !== ica);
  h.run(2.1);
  const hpBeforeRescue = allyOut.hp;
  h.b.dealDamage({ source: foe, target: allyOut, amount: 200, type: 'true' });
  close(allyOut.hp, hpBeforeRescue - 200);
  unit.skill.gainSp(24, 'talent');
  h.step();
  close(allyOut.maxHp, baseOut * 1.2);
  assert.deepEqual(h.b.errors, []);
});

test('overlapping Cipher marks and Hyacine After Rain caps take the strongest effect without stacking', (t) => {
  const cipherSet = characterContent(t, 'hsr-cipher');
  {
    const h = makeBattle({
      data: new DataSource(cipherSet.data),
      autoFinish: false,
      units: [
        { chessId: 'chess_x_hsr_cipher_one_a', row: 10, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_x_hsr_cipher_one_b', row: 11, col: 5, dir: 'RIGHT' },
      ],
    });
    h.b.start();
    const normal = h.unit('chess_x_hsr_cipher_one_a');
    const elite = h.unit('chess_x_hsr_cipher_one_b');
    normal.atkCd = 100;
    elite.atkCd = 100;
    const shared = h.spawn('dummy', {
      pos: [10, 7],
      routeIndex: 0,
      def: enemyRec({ key: 'dummy', hp: 50000, def: 0, res: 0, speed: 0 }),
    });
    h.step();
    // Overlapping normal (+10%) + elite (+15%) applies +15%, not multiplicative +26.5%.
    close(shared.s.artsTakenMul, 1.15);
    assert.equal(shared.buffs.filter((b) => b.key === 'cipher:patronMark').length, 1);
    close(h.b.dealDamage({ source: normal, target: shared, amount: 1000, type: 'arts' }), 1150);

    // When elite retargets to a higher-HP enemy outside normal's range, shared falls back to normal (+10%).
    h.spawn('dummy', {
      pos: [12, 7],
      routeIndex: 0,
      def: enemyRec({ key: 'dummy', hp: 90000, def: 0, res: 0, speed: 0 }),
    });
    h.step();
    close(shared.s.artsTakenMul, 1.1);
    close(h.b.dealDamage({ source: normal, target: shared, amount: 1000, type: 'arts' }), 1100);

    h.b.kill(normal);
    close(shared.s.artsTakenMul, 1.0);
    assert.deepEqual(h.b.errors, []);
  }

  {
    const h = makeBattle({
      data: new DataSource(cipherSet.data),
      autoFinish: false,
      units: [
        { chessId: 'chess_x_hsr_cipher_one_b', row: 10, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_x_hsr_cipher_one_b', row: 11, col: 5, dir: 'RIGHT' },
      ],
    });
    h.b.start();
    for (const c of h.b.allyUnits) c.atkCd = 100;
    const target = h.spawn('dummy', {
      pos: [10, 7],
      routeIndex: 0,
      def: enemyRec({ key: 'dummy', hp: 50000, def: 0, res: 0, speed: 0 }),
    });
    h.step();
    close(target.s.artsTakenMul, 1.15);
    assert.deepEqual(h.b.errors, []);
  }

  const hyacineSet = characterContent(t, 'hsr-hyacine');
  {
    const h = makeBattle({
      data: new DataSource(hyacineSet.data),
      autoFinish: false,
      units: [
        { chessId: 'chess_x_hsr_hyacine_one_a', row: 10, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_x_hsr_hyacine_one_b', row: 11, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_char_1_02_a', row: 10, col: 6, dir: 'RIGHT' },
      ],
    });
    h.b.start();
    const normal = h.unit('chess_x_hsr_hyacine_one_a');
    const elite = h.unit('chess_x_hsr_hyacine_one_b');
    const ally = h.unit('chess_char_1_02_a');
    normal.atkCd = 100;
    elite.atkCd = 100;
    ally.atkCd = 100;
    const base = ally.maxHp;

    h.b.dealHPLose({ source: ally, target: ally, amount: 1000 });
    normal.skill.gainSp(24, 'talent');
    h.step();
    const burstN = normal.maxHp * 0.06;
    close(ally.maxHp, base * 1.15);
    close(ally.hp, base - 1000 + burstN);

    elite.skill.gainSp(24, 'talent');
    h.step();
    const burstE = elite.maxHp * 0.08;
    close(ally.maxHp, base * 1.2);
    close(ally.hp, base - 1000 + burstN + burstE);

    // Fill HP to cap then drop into the gap between +15% and +20%, then end elite's After Rain.
    h.b.heal({ source: elite, target: ally, amount: base });
    close(ally.hp, base * 1.2);
    h.b.dealHPLose({ source: ally, target: ally, amount: base * 0.02 });
    close(ally.hp, base * 1.18);
    elite.skill.end('test');
    close(ally.maxHp, base * 1.15);
    close(ally.hp, base * 1.15);

    normal.skill.end('test');
    close(ally.maxHp, base);
    close(ally.hp, base);
    assert.deepEqual(h.b.errors, []);
  }

  {
    const h = makeBattle({
      data: new DataSource(hyacineSet.data),
      autoFinish: false,
      units: [
        { chessId: 'chess_x_hsr_hyacine_one_b', row: 10, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_x_hsr_hyacine_one_b', row: 11, col: 5, dir: 'RIGHT' },
        { chessId: 'chess_char_1_02_a', row: 10, col: 6, dir: 'RIGHT' },
      ],
    });
    h.b.start();
    const hyacines = h.b.allyUnits.filter((u) => u.defId === 'chess_x_hsr_hyacine_one_b');
    const ally = h.unit('chess_char_1_02_a');
    const base = ally.maxHp;
    h.b.dealHPLose({ source: ally, target: ally, amount: 1000 });
    for (const u of hyacines) {
      u.atkCd = 100;
      u.skill.gainSp(24, 'talent');
    }
    h.step();
    close(ally.maxHp, base * 1.2);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Little Ica is skipped by regulation enemy selectors (CrossBomb and strikeCrowd)', (t) => {
  const reg = getVersionData('act3autochess@V3_1');
  const hyacineSet = characterContent(t, 'hsr-hyacine');
  const mergedData = { ...hyacineSet.data, enemies: { ...hyacineSet.data.enemies, ...reg.enemies } };
  const waitAt = (r, c) => ({ motion: 'WALK', start: [r, c], end: [r, c], steps: [{ t: 'wait', s: 99999 }] });

  // 1) CrossBomb (enemy_1409_bdguad_2): Little Ica at (x + 0.32, y - 0.22) is closer to the enemy at [10, 6]
  // than Hyacine at [10, 5], yet CrossBomb must skip the untargetable companion and strike Hyacine instead.
  {
    const h = makeBattle({
      data: new DataSource(mergedData),
      extraContent: [enemiesMod],
      autoFinish: false,
      units: [{ chessId: 'chess_x_hsr_hyacine_one_b', row: 10, col: 5, dir: 'RIGHT' }],
    });
    h.b.start();
    const hyacine = h.unit('chess_x_hsr_hyacine_one_b');
    hyacine.atkCd = 100;
    const ica = h.b.allyUnits.find((a) => a.ownerUnit === hyacine && a.alive);
    assert.ok(ica, 'Little Ica spawned');
    const enemy = h.spawn('enemy_1409_bdguad_2', { pos: [10, 6], route: waitAt(10, 6) });
    assert.ok(enemy, 'enemy_1409_bdguad_2 spawned');
    enemy.profile.noAttack = true;
    const dIca = Math.hypot(ica.x - enemy.x, ica.y - enemy.y);
    const dHyacine = Math.hypot(hyacine.x - enemy.x, hyacine.y - enemy.y);
    assert.ok(
      dIca < dHyacine,
      `Little Ica (${dIca.toFixed(3)}) should be closer than Hyacine (${dHyacine.toFixed(3)})`,
    );
    const hpBefore = hyacine.hp;
    h.run(12);
    assert.ok(hyacine.hp < hpBefore, `CrossBomb should damage Hyacine (${hyacine.hp} < ${hpBefore})`);
    assert.equal(ica.hp, ica.maxHp);
    assert.deepEqual(h.b.errors, []);
  }

  // 2) strikeCrowd (enemy_9037_aceel): Hyacine and Little Ica share the same tile, but a lone Hyacine
  // must not be miscounted as >= 2 allies on that tile.
  {
    const h = makeBattle({
      data: new DataSource(mergedData),
      extraContent: [enemiesMod, bossesMod],
      autoFinish: false,
      units: [{ chessId: 'chess_x_hsr_hyacine_one_b', row: 10, col: 5, dir: 'RIGHT' }],
    });
    h.b.start();
    const hyacine = h.unit('chess_x_hsr_hyacine_one_b');
    hyacine.atkCd = 100;
    const eel = h.spawn('enemy_9037_aceel', { pos: [10, 9], route: waitAt(10, 9) });
    assert.ok(eel, 'enemy_9037_aceel spawned');
    eel.profile.noAttack = true;
    h.run(15);
    assert.equal(hyacine.hp, hyacine.maxHp, 'lone Hyacine + Little Ica should not trigger strikeCrowd');
    assert.deepEqual(h.b.errors, []);
  }
});

test('CreditPool straddling-acked hits return gameplay hpRemoved for dealDamage/dealHPLose while crediting only excess', (t) => {
  const cipherSet = characterContent(t, 'hsr-cipher');
  const pool = new SharedBossPool(20000);
  const credit = new CreditPool(pool, { acked: 500 });
  const h = makeBattle({
    kind: 'boss',
    data: new DataSource(cipherSet.data),
    sharedBoss: credit,
    autoFinish: false,
    units: [{ chessId: 'chess_x_hsr_cipher_one_b', uid: 21, row: 3, col: 5, dir: 'RIGHT' }],
  });
  h.b.start();
  const cipher = h.unit(21);
  cipher.atkCd = 100;
  const boss = h.spawn('dummy', {
    pos: [3, 6],
    tag: 'boss',
    routeIndex: 0,
    def: enemyRec({ key: 'dummy', hp: 20000, def: 0, res: 0, speed: 0, atk: 0 }),
  });
  assert.ok(boss && boss.bossPool);
  h.step();

  // 1) Fully inside acked (0 -> 230 <= 500): returns gameplay hpRemoved (230), pool untouched.
  close(h.b.dealDamage({ source: cipher, target: boss, amount: 200, type: 'phys' }), 230);
  assert.equal(pool.hp, 20000);
  assert.deepEqual(h.b.leaderHits(), []);

  // 2) Straddles acked (230 < 500 < 690): returns full hpRemoved (460), pool drops by 190.
  close(h.b.dealDamage({ source: cipher, target: boss, amount: 400, type: 'phys' }), 460);
  close(pool.hp, 19810);
  close(h.b.leaderHits()[0].dmg, 190);
  close(h.b.result().perPlayer.p1.bossDamage, 190);

  // 3) Past acked via dealHPLose (690 -> 940): returns hpRemoved (250), pool drops by 250.
  close(h.b.dealHPLose({ source: cipher, target: boss, amount: 250, type: 'true' }), 250);
  close(pool.hp, 19560);
  close(h.b.leaderHits()[0].dmg, 440);
  close(h.b.result().perPlayer.p1.bossDamage, 440);
  close(cipher.stats.dmg, 940);

  // Trigger Cipher's skill: Patron tally (230 + 460 = 690 from damageApplied) detonates for 10% * 690 = 69 true damage.
  cipher.skill.gainSp(18, 'talent');
  h.step();
  assert.equal(cipher.skill.activations, 1);
  close(pool.hp, 19560 - 69);
  close(h.b.result().perPlayer.p1.bossDamage, 440 + 69);
  assert.deepEqual(h.b.errors, []);
});

test('Cipher multiplayer authority handover preserves Patron damage while another field contributes to the shared pool', (t) => {
  const cipherSet = characterContent(t, 'hsr-cipher');
  const ds = new DataSource(cipherSet.data);
  const poolMax = 500000;
  const stageId = Object.keys(cipherSet.data.stages)[0];
  const bossRoute = { motion: 'WALK', start: [3, 4], end: [3, 4], steps: [{ t: 'wait', s: 99999 }] };
  const specB1 = buildBattleSpec({
    kind: 'boss',
    fieldId: 'b1',
    round: 1,
    seed: 2801,
    stageId,
    timeLimit: 25,
    boss: { poolMax },
    players: [
      {
        playerId: 'p1',
        colOffset: 0,
        units: [{ chessId: 'chess_x_hsr_cipher_one_b', uid: 1, row: 3, col: 4, dir: 'RIGHT' }],
        bonds: {},
        playerEffects: [],
      },
    ],
    spawns: [{ at: 0, enemyKey: 'enemy_1422_lrsldr', tag: 'boss', routeIndex: 0 }],
    routes: [bossRoute],
  });
  const rangedPeer =
    Object.entries(cipherSet.data.chess).find(
      ([id, c]) => c && c.position === 'RANGED' && c.profession === 'SNIPER' && !id.startsWith('chess_x_'),
    )?.[0] || 'chess_x_hsr_cipher_one_a';
  const specB2 = buildBattleSpec({
    kind: 'boss',
    fieldId: 'b2',
    round: 1,
    seed: 2802,
    stageId,
    timeLimit: 25,
    boss: { poolMax },
    players: [
      {
        playerId: 'p2',
        colOffset: 0,
        units: [{ chessId: rangedPeer, uid: 2, row: 3, col: 4, dir: 'RIGHT' }],
        bonds: {},
        playerEffects: [],
      },
    ],
    spawns: [{ at: 0, enemyKey: 'enemy_1422_lrsldr', tag: 'boss', routeIndex: 0 }],
    routes: [bossRoute],
  });

  // Unbroken baseline: both fields fight concurrently against the same shared pool for 25s without handover.
  const runFor = (b, seconds) => {
    b.start();
    while (!b.finished && b.time < seconds) b.step();
    return b;
  };
  const basePool = new SharedBossPool(poolMax);
  const baseB1 = runFor(
    createBattleFromSpec(specB1, ds, { sharedBoss: basePool, recordEvents: false, quiet: true }),
    25,
  );
  const baseB2 = runFor(
    createBattleFromSpec(specB2, ds, { sharedBoss: basePool, recordEvents: false, quiet: true }),
    25,
  );
  const baseResB1 = baseB1.result();
  const baseResB2 = baseB2.result();
  const baseCipher = baseB1.allyUnits.find((u) => u.defId === 'chess_x_hsr_cipher_one_b');
  assert.ok(baseCipher.skill.activations >= 1, 'Cipher should activate her skill within 25s');
  assert.ok(baseResB1.perPlayer.p1.bossDamage > 0, 'field b1 damaged boss');
  assert.ok(baseResB2.perPlayer.p2.bossDamage > 0, 'field b2 damaged boss');

  // Handover run: client simulates b1 up to mid-combat (before skill detonation completes) and reports acked damage;
  // b2 concurrently damages the shared pool; then b1 authority disconnects and server replays b1 with CreditPool.
  const serverPool = new SharedBossPool(poolMax);
  const clientPool = new LocalBossPool(poolMax, poolMax);
  runFor(createBattleFromSpec(specB1, ds, { sharedBoss: clientPool, recordEvents: false, quiet: true }), 12);
  const acked = poolMax - clientPool.hp;
  assert.ok(acked > 0 && acked < baseResB1.perPlayer.p1.bossDamage, `partial acked damage (${acked})`);
  serverPool.damage('p1', acked);

  const liveB2 = runFor(
    createBattleFromSpec(specB2, ds, { sharedBoss: serverPool, recordEvents: false, quiet: true }),
    25,
  );

  const takeoverB1 = runFor(
    createBattleFromSpec(specB1, ds, {
      sharedBoss: new CreditPool(serverPool, { acked }),
      recordEvents: false,
      quiet: true,
    }),
    25,
  );
  const takeoverResB1 = takeoverB1.result();
  const takeoverCipher = takeoverB1.allyUnits.find((u) => u.defId === 'chess_x_hsr_cipher_one_b');

  // Gameplay accounting (Cipher's skill activations and total damage including Patron true damage) matches baseline.
  assert.equal(takeoverCipher.skill.activations, baseCipher.skill.activations);
  close(takeoverResB1.perPlayer.p1.damageDealt, baseResB1.perPlayer.p1.damageDealt);
  // Shared pool reflects b1 (acked + post-handover excess, no double counting) + b2, matching baseline exactly.
  close(acked + takeoverResB1.perPlayer.p1.bossDamage, baseResB1.perPlayer.p1.bossDamage);
  close(serverPool.hp, basePool.hp);
  assert.deepEqual(takeoverB1.errors, []);
  assert.deepEqual(liveB2.errors, []);
});
test('Anaxa content binds both forms to the four-hit physical skill', (t) => {
  const set = characterContent(t, 'hsr-anaxa-test');
  for (const [form, atk] of [
    ['a', 400],
    ['b', 504],
  ]) {
    const h = makeBattle({
      data: new DataSource(set.data),
      units: [{ uid: 'a', chessId: 'chess_x_hsr_anaxa_test_anaxa_' + form, row: 10, col: 5, dir: 'RIGHT' }],
      defs: { enemies: { dummy: enemyRec({ key: 'dummy', hp: 99999, def: 0, atk: 0, speed: 0 }) } },
      enemies: [{ key: 'dummy', pos: [10, 7] }],
    });
    h.step();
    const a = h.unit('a');
    assert.equal(a.s.atk, atk);
    assert.equal(a.skill.spCost, 6);
    assert.equal(a.skill.spType, 'attack');
    let hits = 0;
    h.b.on('damageApplied', (c) => {
      if (c.source === a && c.dmg.isSkill) hits++;
    });
    assert.ok(a.skill.activate('manual', { free: true }));
    assert.equal(hits, 4);
  }
});

test('AoE ATK Cipher mark copies stay linked to the actual Patron, including chained copies', (t) => {
  const set = characterContent(t, 'hsr-cipher');
  const bond = 'bond_x_currency_protocol_area_attack';
  for (const leave of ['retreat', 'kill', 'retarget']) {
    const h = makeBattle({
      data: new DataSource(set.data),
      autoFinish: false,
      bonds: { [bond]: { active: true, tier: 3, count: 5, layers: 0 } },
      units: [{ chessId: 'chess_x_hsr_cipher_one_b', uid: 1, row: 10, col: 5, dir: 'RIGHT' }],
    });
    h.b.start();
    const b = h.b,
      cipher = h.unit(1);
    cipher.atkCd = 100;
    const spawn = (col, hp) =>
      h.spawn('dummy', {
        pos: [10, col],
        routeIndex: 0,
        def: enemyRec({ key: 'dummy', hp, def: 0, res: 0, speed: 0 }),
      });
    const patron = spawn(6, 50000),
      copy = spawn(7, 10000),
      chain = spawn(8, 10000);
    h.step();
    assert.equal(patron.findBuff('cipher:patronMark')?.timeLeft, Infinity);
    const chance = b.rng.chance.bind(b.rng);
    b.rng.chance = (p) => p === 0.2 || chance(p);
    b.rng.pick = (values) => values[0];
    const hit = (target) => b.dealDamage({ source: cipher, target, amount: 100, type: 'arts', isAttack: true });
    const patronDmg = hit(patron);
    assert.equal(copy.findBuff('cipher:patronMark')?.timeLeft, Infinity);
    close(copy.s.artsTakenMul, 1.15);
    hit(copy);
    assert.equal(chain.findBuff('cipher:patronMark')?.timeLeft, Infinity);
    close(chain.s.physTakenMul, 1.15);
    const payout = [];
    b.on('damageApplied', (c) => {
      if (c.dmg.type === 'true' && !c.dmg.tags.includes('hsr:areaAttack')) payout.push(c.hpRemoved);
    });
    cipher.skill.gainSp(18, 'talent');
    h.step();
    close(
      payout.reduce((a, n) => a + n, 0),
      patronDmg * 0.1,
    );
    if (leave === 'retarget') {
      const newPatron = spawn(6, 90000);
      h.step();
      assert.ok(newPatron.findBuff('cipher:patronMark'));
    } else b[leave](cipher);
    assert.equal(patron.findBuff('cipher:patronMark'), null, leave);
    assert.equal(copy.findBuff('cipher:patronMark'), null, leave);
    assert.equal(chain.findBuff('cipher:patronMark'), null, leave);
    close(copy.s.artsTakenMul, 1);
    assert.deepEqual(b.errors, []);
  }
});

test('AoE ATK strongest debuff copy preserves recipient precedence and original expiry and source', (t) => {
  const set = characterContent(t, 'hsr-cipher');
  const bond = 'bond_x_currency_protocol_area_attack';
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    bonds: { [bond]: { active: true, tier: 3, count: 5, layers: 0 } },
    units: [
      { chessId: 'chess_x_hsr_cipher_one_a', uid: 1, row: 10, col: 5, dir: 'RIGHT' },
      { chessId: 'chess_x_hsr_cipher_one_b', uid: 2, row: 11, col: 5, dir: 'RIGHT' },
    ],
  });
  h.b.start();
  const b = h.b,
    weak = h.unit(1),
    strong = h.unit(2);
  weak.atkCd = strong.atkCd = 100;
  const spawn = (col) =>
    h.spawn('dummy', {
      pos: [10, col],
      routeIndex: 0,
      def: enemyRec({ key: 'dummy', hp: 100000, def: 0, res: 0, speed: 0 }),
    });
  const a = spawn(7),
    recipient = spawn(8);
  h.step();
  const key = 'cipher:weak';
  const place = (target, source, value, duration) =>
    b.applyStrongest(target, key, {
      source,
      value,
      duration,
      mods: (v) => ({ dmgDealtMul: 1 - v }),
    });
  const chance = b.rng.chance.bind(b.rng);
  b.rng.chance = (p) => p === 0.2 || chance(p);
  b.rng.pick = (values) => (Array.isArray(values[0]) ? values.find(([id]) => id === key) : values[0]);
  const hit = () => b.dealDamage({ source: weak, target: a, amount: 10, type: 'arts', isAttack: true });
  const clear = () => {
    b.removeBuff(a, key);
    b.removeBuff(recipient, key);
  };
  const tick = (n) => {
    b.time += n;
    b._tickBuffs(n, [a, recipient]);
  };
  const spreads = [];
  b.on('debuffApplied', (c) => {
    if (c.spread && c.buff.key === key) spreads.push(c);
  });
  place(a, weak, 0.1, 0.8);
  place(recipient, strong, 0.3, 4.8);
  hit();
  close(recipient.s.dmgDealtMul, 0.7);
  close(recipient.findBuff(key).timeLeft, 6);
  assert.equal(spreads.length, 1);
  assert.equal(recipient.findBuff(key).source, strong);
  clear();
  place(a, strong, 0.3, 0.8);
  place(recipient, weak, 0.1, 4.8);
  hit();
  close(recipient.s.dmgDealtMul, 0.7);
  close(recipient.findBuff(key).timeLeft, 1);
  assert.equal(recipient.findBuff(key).source, strong);
  tick(1);
  close(recipient.s.dmgDealtMul, 0.9);
  close(recipient.findBuff(key).timeLeft, 5);
  assert.equal(recipient.findBuff(key).source, weak);
  tick(5);
  assert.equal(recipient.findBuff(key), null);
  clear();
  place(a, weak, 0.1, 4);
  place(recipient, weak, 0.1, 2);
  hit();
  close(recipient.findBuff(key).timeLeft, 5);
  clear();
  place(a, weak, 0.1, 6);
  place(a, strong, 0.3, 0.8);
  hit();
  tick(1);
  assert.ok(a.findBuff(key));
  assert.equal(recipient.findBuff(key), null);
  assert.deepEqual(b.errors, []);
});

test('AoE ATK Cipher linked copies take strongest source and clean up on root death and source retreat', (t) => {
  const set = characterContent(t, 'hsr-cipher');
  const bond = 'bond_x_currency_protocol_area_attack';
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    bonds: { [bond]: { active: true, tier: 3, count: 5, layers: 0 } },
    units: [
      { chessId: 'chess_x_hsr_cipher_one_a', uid: 1, row: 10, col: 5, dir: 'RIGHT' },
      { chessId: 'chess_x_hsr_cipher_one_b', uid: 2, row: 11, col: 5, dir: 'RIGHT' },
    ],
  });
  h.b.start();
  const b = h.b,
    normal = h.unit(1),
    elite = h.unit(2);
  normal.atkCd = elite.atkCd = 100;
  const spawn = (row, col, hp) =>
    h.spawn('dummy', {
      pos: [row, col],
      routeIndex: 0,
      def: enemyRec({ key: 'dummy', hp, def: 0, res: 0, speed: 0 }),
    });
  const normalRoot = spawn(9, 7, 50000),
    eliteRoot = spawn(12, 7, 80000),
    copy = spawn(10, 9, 10000);
  copy.isBoss = true;
  h.step();
  assert.equal(normalRoot.findBuff('cipher:patronMark').source, normal);
  assert.equal(eliteRoot.findBuff('cipher:patronMark').source, elite);
  const chance = b.rng.chance.bind(b.rng);
  b.rng.chance = (p) => p === 0.2 || chance(p);
  b.rng.pick = (values) => (values.includes(copy) ? copy : values[0]);
  const hit = (source, target) => b.dealDamage({ source, target, amount: 100, type: 'arts', isAttack: true });
  hit(normal, normalRoot);
  close(copy.s.artsTakenMul, 1.1);
  hit(elite, eliteRoot);
  close(copy.s.artsTakenMul, 1.15);
  assert.equal(copy.buffs.filter((buf) => buf.key === 'cipher:patronMark').length, 1);
  b.retreat(elite);
  close(copy.s.artsTakenMul, 1.1);
  assert.equal(copy.findBuff('cipher:patronMark').source, normal);
  b.kill(normalRoot);
  assert.equal(copy.findBuff('cipher:patronMark'), null);
  close(copy.s.artsTakenMul, 1);
  assert.deepEqual(b.errors, []);
});

test('Mydei repeats Hyacine once and Cipher grants coins on the board', async (t) => {
  const set = characterContent(t, 'hsr-mydei', 'hsr-hyacine', 'hsr-cipher', 'hsr-welt');
  const { makeMatch } = await import('../match/harness.js');
  const h = makeMatch({ mode: 'solo', data: set.data, rules: set.rules }).start().toPrep(1);
  t.after(() => h.m.dispose());
  const ps = h.ps('p_0');
  ps.board.clear();
  ps.hand.fill(null);
  ps.temp.fill(null);
  ps.recompute();
  const my = 'chess_x_hsr_mydei_one_a',
    hy = 'chess_x_hsr_hyacine_one_a';
  const get = (id) => ps.acquireChess(id, { fromPool: false });
  for (const x of ps.shop.slots.slice(0, 3)) x.sold = true;
  get(my);
  assert.equal(ps.counters['mydei:pending'], 1);
  const c = get('chess_x_hsr_cipher_one_a');
  assert.equal(ps.counters['mydei:pending'], 1);
  get(my);
  assert.equal(ps.counters['mydei:pending'], 2, 'Mydei spends one and grants two');
  get(hy);
  assert.equal(ps.counters['mydei:pending'], 1);
  assert.equal(ps.gardens.bond_x_currency_protocol_chimera_garden.overlays.filter(Boolean).length, 2);
  get(hy);
  assert.equal(ps.counters['mydei:pending'], 0);
  const coins = () => ps.hand.filter((x) => x?.id === 'chess_item_1_03_e_a').length;
  h.m.dispatch(ps, 'onPrepStart', {});
  assert.equal(coins(), 0);
  ps.bonds.bond_x_currency_protocol_chimera_garden = { active: true, tier: 1 };
  h.m.dispatch(ps, 'onPrepStart', {});
  assert.equal(coins(), 1);
  // Clear the first coin to avoid the automatic two-coin equipment merge.
  ps.hand[ps.hand.findIndex((x) => x?.id === 'chess_item_1_03_e_a')] = null;
  assert.ok(ps.move(c.uid, { area: 'board', row: 9, col: 3 }).ok);
  h.m.dispatch(ps, 'onPrepStart', {});
  assert.equal(coins(), 1);
});
test('Mydei survives three lethal hits and gains energy from cumulative HP changes', (t) => {
  const set = characterContent(t, 'hsr-mydei');
  const chessId = 'chess_x_hsr_mydei_one_a';
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    units: [{ chessId, row: 10, col: 5, dir: 'RIGHT' }],
  });
  h.b.start();
  const u = h.unit(chessId),
    sp = u.skill.sp;
  const hit = (amount) => h.b.dealDamage({ target: u, type: 'true', amount });
  hit(100);
  close(u.skill.sp, sp + 1); // SP from being hit
  h.b.heal({ source: u, target: u, amount: 100 });
  close(u.skill.sp, sp + 2); // 200 total HP change
  for (let i = 0; i < 3; i++) {
    hit(u.maxHp);
    close(u.hp, u.maxHp / 2);
  }
  hit(u.maxHp);
  assert.equal(u.alive, false);
});
test('Mydei counts only net HP change from a lethal save, including upward saves', (t) => {
  const set = characterContent(t, 'hsr-mydei');
  for (const suffix of ['a', 'b']) {
    const chessId = 'chess_x_hsr_mydei_one_' + suffix;
    const castDamage = (hpOffset, extraHealing = 0) => {
      const h = makeBattle({
        data: new DataSource(set.data),
        autoFinish: false,
        units: [{ chessId, row: 10, col: 5, dir: 'RIGHT' }],
      });
      h.b.start();
      const u = h.unit(chessId);
      const half = u.s.maxHp / 2;
      u.hp = half + hpOffset;
      u.skill.setSpTotal(0);
      h.b.dealDamage({ target: u, type: 'true', amount: u.s.maxHp, noSp: true });
      assert.ok(u.alive);
      close(u.hp, half);
      close(u.skill.spTotal, Math.floor(Math.abs(hpOffset) / 200));
      if (extraHealing) h.b.heal({ source: u, target: u, amount: extraHealing });
      const stacks = Math.floor((Math.abs(hpOffset) + extraHealing) / 200);
      close(u.skill.spTotal, stacks);

      const def = enemyRec({ key: 'dummy', hp: 50000, atk: 0, def: 0, res: 0, speed: 0 });
      const enemy = h.b.spawnEnemy(def.key, { pos: [10, 6], routeIndex: 0, def });
      const hits = [];
      h.b.on('damageApplied', ({ source, target, dmg, amount }) => {
        if (source === u && target === enemy && dmg.isSkill) hits.push(amount);
      });
      u.atkCd = 100;
      u.skill.gainSp(u.skill.spCost, 'talent');
      h.runUntil(() => hits.length > 0, 1);
      assert.equal(u.skill.activations, 1);
      assert.equal(hits.length, 1);
      assert.deepEqual(h.b.errors, []);
      return hits[0];
    };

    const base = castDamage(0); // A save at exactly half HP contributes no change.
    close(castDamage(-1000), base * 1.5); // 200 -> 1200 HP on the normal form: five stacks.
    close(castDamage(600), base * 1.3); // Existing hpChanged decrease must not be counted twice.
    close(castDamage(-900, 100), base * 1.5); // Carry the remaining 100 into the next heal.
  }
});

test('Hyacine prevents one lethal hit in range, heals the team and recharges on cast', (t) => {
  const set = characterContent(t, 'hsr-hyacine');
  const chessId = 'chess_x_hsr_hyacine_one_a',
    other = 'chess_char_1_02_a';
  const h = makeBattle({
    data: new DataSource(set.data),
    autoFinish: false,
    units: [
      { chessId, row: 10, col: 5, dir: 'RIGHT' },
      { chessId: other, row: 10, col: 6, dir: 'RIGHT' },
    ],
  });
  h.b.start();
  h.step();
  const u = h.unit(chessId),
    a = h.unit(other);
  u.hp = u.maxHp / 4;
  const hit = () => h.b.dealDamage({ target: a, type: 'true', amount: a.maxHp * 2 });
  hit();
  close(a.hp, a.maxHp);
  close(u.hp, u.maxHp * 0.75);
  u.skill.gainSp(24, 'talent');
  h.step();
  assert.equal(u.skill.activations, 1);
  hit();
  assert.ok(a.alive);
  hit();
  assert.equal(a.alive, false);
});

test('Welt skill starts cap active personal bonds in both forms', async (t) => {
  const { installOperatorTraits } = await import('../../public/js/battle/operatorTraits.js');
  const { DATA } = await import('../match/harness.js');
  const set = characterContent(t, 'hsr-welt');
  await installOperatorTraits(set.data);
  setGameData(set.data);
  t.after(async () => {
    await installOperatorTraits(DATA);
    setGameData(null);
  });
  for (const [form, cap] of [
    ['a', 1],
    ['b', 2],
  ]) {
    const chessId = 'chess_x_hsr_welt_caster_' + form;
    const h = makeBattle({
      data: new DataSource(set.data),
      autoFinish: false,
      units: [{ chessId, row: 10, col: 5, dir: 'RIGHT' }],
    });
    h.b.start();
    h.step();
    const unit = h.unit(chessId),
      ps = h.b.getPlayer(unit.ownerId);
    const neighbor = h.spawn('enemy_1007_slime', { pos: [11, 7], mods: { hpMul: 100, speedMul: 0 } });
    h.b.emit('hsr:trainImpact', { enemy: neighbor, ownerId: unit.ownerId });
    assert.equal(neighbor.findBuff('welt:gravity')?.timeLeft, 5);
    assert.equal(neighbor.findBuff('slowdown')?.timeLeft, 5);
    const [active, inactive] = set.data.chess[chessId].bonds;
    ps.bonds[active] = { active: true, layers: 0 };
    ps.bonds[inactive] = { active: false, layers: 0 };
    for (let i = 0; i < 3; i++) h.b.emit('skillStart', { unit, skill: unit.skill });
    assert.equal(ps.bonds[active].layers, cap);
    assert.equal(ps.bonds[inactive].layers, 0);
  }
});
