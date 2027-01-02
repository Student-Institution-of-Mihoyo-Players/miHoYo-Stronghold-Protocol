// Aventurine • Waveflair, composed with Currency Protocol and without media.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { rosterRewards } from '../helpers/currencyRoster.js';
import { ROOT } from '../../server/data.js';
import { createPluginRegistry } from '../../server/plugins/registry.js';
import { packPlugin } from '../../server/plugins/pack.js';
import { nodeSha256 } from '../../server/plugins/identity.js';
import { buildContentSet, contentSetFiles } from '../../server/plugins/contentSet.js';
import { DataSource } from '../../server/sim/simdata.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { resetExtensions } from '../../server/sim/content/extensions.js';
import { loadScripts } from '../../shared/plugins/scriptLoad.js';
import { installOfficialBounds } from '../../shared/plugins/officialBounds.js';
import { officialModeId } from '../../shared/versions.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { chessRec, enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { give, legalTileFor, makeMatch } from '../match/harness.js';

const IDS = ['currency-protocol', 'hsr-waveflair-aventurine'];
const ELATION = 'bond_x_currency_protocol_elation';
const STARS = 'bond_x_currency_protocol_ten_thousand_stars';
const VOYAGER = 'bond_x_currency_protocol_stellar_travelers';
const AVE = 'chess_x_hsr_waveflair_aventurine_one_';
const WALL = 'enemy_waveflair_wall';
const ALLY = 'test_ally';
const FORMS = {
  a: { hp: 1400, atk: 400, def: 115, layers: 1, garrison: 'garrison_x_hsr_waveflair_aventurine_refresh' },
  b: { hp: 1790, atk: 490, def: 140, layers: 2, garrison: 'garrison_x_hsr_waveflair_aventurine_refresh_elite' },
};
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, extraIds = [], version = undefined) {
  const ids = [...IDS, ...extraIds];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-waveflair-'));
  temp.push(dir);
  const pluginsDir = path.join(dir, 'plugins');
  const pins = {};
  for (const id of ids) {
    const src = path.join(ROOT, 'plugins', id);
    const dst = path.join(pluginsDir, id);
    fs.mkdirSync(dst, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(src, 'plugin.json'), 'utf8'));
    delete manifest.assets;
    manifest.permissions = manifest.permissions.filter((p) => p !== 'assets.add');
    for (const rel of new Set([
      ...(manifest.data ?? []),
      ...(manifest.operators ?? []),
      ...Object.values(manifest.i18n ?? {}),
      ...Object.values(manifest.entry ?? {}),
    ])) {
      fs.mkdirSync(path.dirname(path.join(dst, rel)), { recursive: true });
      fs.copyFileSync(path.join(src, rel), path.join(dst, rel));
    }
    fs.writeFileSync(path.join(dst, 'plugin.json'), JSON.stringify(manifest));
    if (manifest.class !== 'script') continue;
    const packed = packPlugin(dst);
    assert.ok(packed.wrote, JSON.stringify(packed.build));
    pins[id] = nodeSha256(fs.readFileSync(path.join(dst, 'plugin.lock.json')));
  }
  if (scriptMode === 'trusted')
    fs.writeFileSync(
      path.join(pluginsDir, 'config.json'),
      JSON.stringify({ trusted: pins, classes: { script: true } }),
    );
  const registry = createPluginRegistry(
    {
      publicDir: path.join(ROOT, 'public'),
      dataDir: path.join(ROOT, 'data'),
      packsDir: path.join(dir, 'packs'),
      pluginsDir,
    },
    { scriptMode, scriptHost: '127.0.0.1' },
  );
  const set = buildContentSet({ registry, ids, version });
  assert.deepEqual(set.problems, []);
  return set;
}

before(async () => {
  built = compose('trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  data = new DataSource(
    {
      enemies: { [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }) },
      chess: {
        [ALLY]: chessRec({
          id: ALLY,
          bonds: [ELATION],
          skill: { spCost: 30, duration: 0, trigger: { rule: 'NEVER' } },
        }),
      },
    },
    new DataSource(built.data),
  );
});

after(() => {
  setGameData(null);
  resetExtensions();
  for (const dir of temp) fs.rmSync(dir, { recursive: true, force: true });
});

const ave = (uid, row, col, form = 'a') => ({ kind: 'chess', uid, chessId: AVE + form, row, col, dir: 'RIGHT' });
const ally = (uid, row, col) => ({ kind: 'chess', uid, chessId: ALLY, row, col, dir: 'RIGHT' });
const elation = (layers = 0, tier = 1) => ({ [ELATION]: { active: true, tier, count: 3, layers } });

/** `teams`: units per player. */
function battle(teams, { bonds = {}, input = {}, ...opts } = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: teams.map((units, i) => ({ playerId: `p${i + 1}`, seat: i, units, bonds, ...input })),
    autoFinish: false,
    ...opts,
  });
  h.step();
  return h;
}

/** Skill hits of one unit as [target, damage]. */
function skillHits(h, unit) {
  const hits = [];
  h.b.on('damageApplied', (c) => c.source === unit && c.dmg.isSkill && hits.push([c.target, c.hpRemoved]));
  return hits;
}
const team = (h, id = 'p1') => h.b.elation.teams.get(id);
const aha = (h, ownerId = 'p1') => h.b.emit('hsr:ahaMoment', { ownerId, duration: 14 });
/** The Elation formula of the design archive. */
const expected = (scale, points, layers = 0) =>
  (800 + layers) * (scale + points / 100) * (1 + (2 * points) / (points + 300));

/** One paid cast with exactly `points` Punchline. Filling the bar adds Punchline, so it is set afterwards. */
function cast(h, unit, points) {
  unit.skill.gainSp(unit.skill.spCost, 'test');
  if (team(h)) team(h).points = points;
  assert.equal(unit.skill.activate('test'), true);
}

test('both forms carry the archive values, the trait and every language', () => {
  for (const [form, want] of Object.entries(FORMS)) {
    const rec = built.data.chess[AVE + form];
    assert.equal(rec.name, '砂金•戏浪');
    assert.equal(rec.tier, 4);
    assert.equal(rec.position, 'RANGED');
    assert.equal(rec.dmgType, 'phys');
    assert.deepEqual(rec.bonds, [ELATION, STARS]);
    for (const id of rec.bonds) assert.ok(built.data.bonds[id], id);
    assert.deepEqual(
      [rec.stats.maxHp, rec.stats.atk, rec.stats.def, rec.stats.bat, rec.stats.blockCnt],
      [want.hp, want.atk, want.def, 2, 1],
    );
    const cells = [-1, 0, 1].flatMap((r) => [0, 1, 2, 3].map((c) => `${r},${c}`));
    assert.deepEqual(rec.rangeGrid.map(String).sort(), cells.sort());
    assert.deepEqual([rec.skill.spCost, rec.skill.initSp], [34, 15]);
    assert.deepEqual(rec.garrisonIds, [want.garrison]);
    assert.equal(
      built.data.garrisons[want.garrison].desc,
      `<整备期结束时>此回合每刷新过1次，使已激活的【欢愉】羁绊层数+${want.layers}。`,
    );
  }
  const names = {
    en: 'Aventurine • Waveflair',
    ja: 'アベンチュリン・波と戯れる夏',
    ko: '어벤츄린•웨이브',
    'zh-TW': '砂金•戲浪',
  };
  for (const [lang, name] of Object.entries(names)) {
    const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
    for (const [form, { garrison, layers }] of Object.entries(FORMS)) {
      const text = files.chess[AVE + form];
      assert.equal(text.name, name);
      assert.ok(text.skill.name);
      assert.match(text.skill.desc, /300%.*1%/);
      assert.match(text.trait.desc, /100%.*50%.*100%/);
      assert.ok(files.garrisons[garrison].desc.includes(`+${layers}`));
    }
  }
});

test('his basic attack deals 100% ATK and half of it within one tile of the target', () => {
  for (const [form, { atk }] of Object.entries(FORMS)) {
    const h = battle([[ave('a', 10, 3, form)]]);
    const a = h.unit('a');
    const hits = new Map();
    h.b.on('damageApplied', (c) => c.source === a && !c.dmg.isSkill && hits.set(c.target, c.hpRemoved));
    const main = h.spawn(WALL, { pos: [10, 6] });
    const close = h.spawn(WALL, { pos: [10, 7] });
    const far = h.spawn(WALL, { pos: [10, 8] });
    h.run(1.5);
    near(hits.get(main), atk, 'main target', 0.01);
    near(hits.get(close), atk / 2, 'splash', 0.01);
    assert.equal(hits.has(far), false);
    assert.deepEqual(h.b.errors, []);
  }
});

test('the skill waits for an enemy in range and hits all of them, ground and air', () => {
  const h = battle([[ave('a', 10, 3)]]);
  const a = h.unit('a');
  const hits = skillHits(h, a);
  a.skill.gainSp(34, 'test');
  const outside = [
    [10, 7],
    [12, 4],
    [10, 2],
  ].map((pos) => h.spawn(WALL, { pos }));
  h.run(1);
  assert.equal(a.skill.activations, 0);
  assert.equal(a.skill.spTotal, 34, 'no SP is spent on nothing');
  h.spawn('enemy_1005_yokai', { route: { motion: 'FLY', start: [10, 5], end: [10, 2], checkpoints: [] } });
  const flyer = h.enemies().find((e) => !outside.includes(e));
  const ground = [
    [9, 3],
    [10, 6],
    [11, 6],
    [9, 4],
  ].map((pos) => h.spawn(WALL, { pos }));
  h.step(2);
  assert.equal(a.skill.activations, 1);
  assert.deepEqual(new Set(hits.map(([target]) => target)), new Set([flyer, ...ground]));
  assert.equal(hits.length, 5);
  assert.deepEqual(h.b.errors, []);
});

test('300% Elation DMG: Punchline raises both the multiplier and the formula, ATK and DMG boosts do not', () => {
  for (const form of ['a', 'b']) {
    const h = battle([[ave('a', 10, 3, form)]], { bonds: elation(40) });
    const a = h.unit('a');
    const hits = skillHits(h, a);
    h.spawn(WALL, { pos: [10, 4] });
    h.step();
    h.b.addBuff(a, { key: 'test:boost', mods: { atkPct: 1, dmgDealtMul: 2 } });
    for (const points of [0, 1, 100, 300]) {
      a.skill.cooldownUntil = -Infinity;
      cast(h, a, points);
      near(hits.at(-1)[1], expected(3, points, 40), `${points} Punchline`, 0.01);
    }
    near(hits.at(-1)[1], 840 * 6 * 2, '300 Punchline', 0.01);
    assert.equal(team(h).points, 300, 'a cast spends no Punchline');
    assert.deepEqual(h.b.errors, []);
  }
});

test('without the Elation bond the skill is still Elation DMG on the plain base', () => {
  const h = battle([[ave('a', 10, 3)]]);
  const a = h.unit('a');
  const hits = skillHits(h, a);
  h.spawn(WALL, { pos: [10, 4] });
  h.step();
  cast(h, a);
  near(hits[0][1], 2400, 'skill hit', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('Aha Instant casts the skill once more at +100%, during the cooldown and for free', () => {
  const h = battle([[ave('a', 10, 3)]], { bonds: elation() });
  const a = h.unit('a');
  const hits = skillHits(h, a);
  const starts = [];
  h.b.on('skillStart', (c) => c.unit === a && starts.push(c.extra));
  h.spawn(WALL, { pos: [10, 4] });
  h.step();
  cast(h, a, 0);
  h.run(1);
  const { cooldownUntil } = a.skill;
  assert.ok(cooldownUntil > h.b.time, 'the cooldown runs');
  a.skill.gainSp(20, 'test');
  const energy = a.skill.spTotal;
  hits.length = 0;
  team(h).points = 100;
  aha(h);
  assert.equal(hits.length, 1);
  near(hits[0][1], 800 * 5 * 1.5, 'the extra cast', 0.01);
  assert.equal(a.skill.spTotal, energy);
  assert.equal(a.skill.cooldownUntil, cooldownUntil, 'the running cooldown is kept');
  assert.deepEqual(starts, [false, true]);
  // A paid cast and another effect's extra cast during Aha Instant stay at 300%.
  a.skill.cooldownUntil = -Infinity;
  cast(h, a, 100);
  near(hits.at(-1)[1], expected(3, 100), 'paid cast', 0.01);
  assert.equal(a.skill.activate('elation', { extra: true }), true);
  near(hits.at(-1)[1], expected(3, 100), 'other extra cast', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('the 50 extra points of Shared Punchline count for both parts', () => {
  const h = battle([[ave('a', 10, 3)]], { bonds: elation(), input: { elation: { joke: 1 } } });
  const hits = skillHits(h, h.unit('a'));
  h.spawn(WALL, { pos: [10, 4] });
  h.step();
  team(h).points = 100;
  aha(h);
  near(hits.at(-1)[1], expected(4, 150), 'extra cast', 0.01);
});

test('a cast on the tick an Aha Instant runs out uses one Punchline for every target', () => {
  for (const tier of [1, 2]) {
    const h = battle([[ave(1, 10, 3)]], { bonds: elation(0, tier) });
    const u = h.b.allyUnits[0];
    u.atkCd = 1e6;
    for (const pos of [
      [10, 4],
      [10, 5],
    ])
      h.spawn(WALL, { pos });
    h.step();
    const hits = skillHits(h, u);
    team(h).until = h.b.time;
    cast(h, u, 100);
    const left = tier >= 2 ? 50 : 0;
    assert.equal(hits.length, 2);
    for (const [, n] of hits) near(n, expected(3, left), `tier ${tier}`, 0.01);
    assert.deepEqual(h.b.errors, []);
  }
});

test('the bond itself starts Aha Instant 30s after contact and he answers each one once', () => {
  const h = battle([[ave('a', 10, 3)]], { bonds: elation(), timeLimit: 120 });
  const a = h.unit('a');
  const at = [];
  h.b.on('skillStart', (c) => c.unit === a && c.extra && at.push(h.b.time));
  h.spawn(WALL, { pos: [10, 4] });
  h.run(70);
  assert.equal(at.length, 2);
  near(at[1] - at[0], 30, 'one per Aha Instant', 0.1);
  assert.deepEqual(h.b.errors, []);
});

test('no extra cast without an enemy in range, while stunned or off the field, and one after a redeploy', () => {
  const h = battle([[ave('a', 10, 3)]], { bonds: elation() });
  const a = h.unit('a');
  const hits = skillHits(h, a);
  aha(h);
  assert.equal(a.skill.activations, 0, 'nothing in range');
  h.spawn(WALL, { pos: [10, 4] });
  h.step();
  h.b.addBuff(a, { key: 'test:stun', flags: { stun: true }, duration: 1 });
  assert.equal(a.canAct, false);
  aha(h);
  assert.equal(hits.length, 0, 'stunned');
  h.b.retreat(a);
  aha(h);
  assert.equal(hits.length, 0, 'retreated');
  assert.ok(h.b.redeploy(a, { free: true }));
  h.step();
  hits.length = 0;
  aha(h);
  assert.equal(hits.length, 1, 'the listener is installed once');
  h.b.dealDamage({ source: null, target: a, type: 'true', amount: 1e6 });
  assert.equal(a.alive, false);
  aha(h);
  assert.equal(hits.length, 1, 'dead');
  assert.deepEqual(h.b.errors, []);
});

test("each player's copy uses its own Punchline and Aha Instant, two copies of one player both cast", () => {
  const h = battle([[ave('a', 9, 3), ave('b', 10, 3), ally('m', 12, 8)], [ave('c', 11, 3)]], { bonds: elation() });
  const [a, b, c] = ['a', 'b', 'c'].map((id) => h.unit(id));
  const hits = [a, b, c].map((u) => skillHits(h, u));
  h.spawn(WALL, { pos: [10, 4] });
  h.step();
  team(h).points = 100;
  team(h, c.ownerId).points = 300;
  aha(h, a.ownerId);
  assert.deepEqual(
    hits.map((x) => x.length),
    [1, 1, 0],
  );
  near(hits[0][0][1], expected(4, 100), 'own pool', 0.01);
  near(hits[1][0][1], expected(4, 100), 'own pool', 0.01);
  aha(h, c.ownerId);
  assert.deepEqual(
    hits.map((x) => x.length),
    [1, 1, 1],
  );
  near(hits[2][0][1], expected(4, 300), 'the other pool', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('an Aha Instant that interrupts the last one reads the Punchline that is left', () => {
  for (const [tier, left] of [
    [1, 0],
    [2, 100],
  ]) {
    const h = battle([[ave('a', 10, 3)]], { bonds: elation(0, tier) });
    const hits = skillHits(h, h.unit('a'));
    h.spawn(WALL, { pos: [10, 4] });
    h.step();
    aha(h);
    team(h).points = 200;
    aha(h);
    near(hits.at(-1)[1], expected(4, left), `tier ${tier}`, 0.01);
  }
});

/** A preparation phase with an empty board. */
function prep(t, set) {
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
  return {
    h,
    ps,
    put: (id, where = 'board') => give(h.m, ps, id, where, where === 'board' ? legalTileFor(h.m, ps, id) : undefined),
    /** Layers per bond that `refreshes` add at one deadline, without what the rest of the match adds. */
    gain(refreshes) {
      const run = (n) => {
        ps.round.refreshes = n;
        const before = { ...ps.layers };
        h.m.dispatch(ps, 'onPrepEnd', { round: h.m.round, voyager: { uids: [] } });
        const after = { ...ps.layers };
        return (id) => (after[id] ?? 0) - (before[id] ?? 0);
      };
      const idle = run(0);
      const all = run(refreshes);
      return (id) => all(id) - idle(id);
    },
  };
}
/** Normal roster characters with bond `id` and without `not`. */
const roster = (set, id, not) =>
  Object.entries(set.data.chess)
    .filter(
      ([key, r]) =>
        /^chess_x_(hsr_aha|hsr_clara|hsr_yao_guang|hsr_fugue|hsr_boothill)_.*_a$/.test(key) &&
        r.bonds.includes(id) &&
        !r.bonds.includes(not),
    )
    .map(([key]) => key);

test('the trait adds layers per refresh to the active Elation bond only', (t) => {
  const set = compose('trusted', ['currency-roster-test', ...rosterRewards, 'hsr-yao-guang'], 'act3autochess@V3_1');
  const others = roster(set, ELATION, VOYAGER);
  assert.ok(others.length >= 2, others.join());
  for (const [form, { layers }] of Object.entries(FORMS)) {
    const p = prep(t, set);
    p.put(AVE + form);
    assert.ok(!p.ps.bonds[ELATION]?.active);
    assert.equal(p.gain(5)(ELATION), 0, 'an inactive bond gains nothing');
    p.put(others[0]);
    p.put(others[1]);
    assert.equal(p.ps.bonds[ELATION].active, true);
    const total = p.gain(5);
    assert.equal(total(ELATION), 5 * layers);
    assert.equal(total(STARS), 0);
    assert.equal(p.gain(40)(ELATION), 40 * layers, 'no cap');
    // A paid and a free refresh both count.
    p.ps.round.refreshes = 0;
    p.ps.funds = 10;
    p.ps.shop.freeRefreshes = 1;
    for (let i = 0; i < 2; i++) assert.equal(p.ps.refresh().ok, true);
    assert.equal(p.ps.round.refreshes, 2);
  }
  const bench = prep(t, set);
  for (const id of [AVE + 'a', others[0], others[1]]) bench.put(id);
  bench.put(AVE + 'b', 'hand');
  assert.equal(bench.ps.bonds[ELATION].active, true);
  assert.equal(bench.gain(5)(ELATION), 5, 'the board copy only, nothing from the bench');
});

test('Galactic Voyager repeats the trait at three members', (t) => {
  const set = compose(
    'trusted',
    ['currency-roster-test', ...rosterRewards, 'hsr-yao-guang', 'hsr-fugue', 'hsr-boothill'],
    'act3autochess@V3_1',
  );
  const others = roster(set, ELATION, VOYAGER);
  const voyagers = roster(set, VOYAGER, ELATION);
  for (const [form, { layers }] of Object.entries(FORMS)) {
    const p = prep(t, set);
    for (const id of [AVE + form, others[0], others[1], voyagers[0], voyagers[1]]) p.put(id);
    assert.equal(p.gain(5)(ELATION), 5 * layers, 'two members');
    p.put(voyagers[2]);
    assert.equal(p.ps.bonds[VOYAGER].tier, 2);
    assert.equal(p.gain(5)(ELATION), 10 * layers, 'three members');
  }
});

test('he casts in the SES sandbox worker', async (t) => {
  const set = compose('sandbox');
  const served = contentSetFiles(set);
  const loaded = await loadContentSet(set.cs, {
    fetch: async (url) => {
      const body = url.startsWith('/cs/')
        ? served.get(url.split('/').slice(3).join('/'))?.body
        : fs.readFileSync(path.join(ROOT, url.split('?')[0].replace(/^\//, '')));
      return { ok: !!body, arrayBuffer: async () => new Uint8Array(body).buffer };
    },
    retryDelays: [],
  });
  assert.equal(loaded.canSim, true);
  const host = new WorkerSimHost({
    loadTimeoutMs: WORKER_LOAD_MS,
    workerFactory: () => {
      const worker = new Worker(new URL('../helpers/simWorkerNode.mjs', import.meta.url));
      const port = { postMessage: (m) => worker.postMessage(m), terminate: () => worker.terminate() };
      worker.on('message', (message) => port.onmessage?.({ data: message }));
      worker.on('error', (e) => port.onerror?.(e));
      return port;
    },
  });
  t.after(() => host.stop());
  await host.load(set.cs, {
    cs: set.cs,
    data: Object.fromEntries(loaded.values),
    bounds: loaded.bounds,
    scripts: loaded.scripts,
    hashInput: set.index,
  });
  await host.start({
    v: 1,
    seed: 7,
    kind: 'normal',
    fieldId: 'n:p1',
    battleId: 'waveflair-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [{ playerId: 'p1', seat: 0, units: [ave(1, 9, 5)], bonds: {} }],
    routes: [{ start: [9, 8], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 14, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 }],
  });
  const events = [];
  let sp = 0;
  for (let i = 0; i < 30; i++) {
    await host.step(30);
    const drained = host.battle.drainEvents();
    events.push(...drained);
    if (!sp && drained.some((e) => e[0] === 'skill' && e[2] === 1)) sp = i + 1;
  }
  assert.ok(
    events.some((e) => e[0] === 'skill' && e[2] === 1),
    'casts once an enemy walks in',
  );
  assert.ok(sp > 14, 'and not before');
});
