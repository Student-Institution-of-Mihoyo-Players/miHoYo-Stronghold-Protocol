// Evanescia, composed with Currency Protocol and without media.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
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
import { give, makeMatch } from '../match/harness.js';

const IDS = ['currency-protocol', 'hsr-evanescia'];
const ELATION = 'bond_x_currency_protocol_elation';
const ENERGY = 'bond_x_currency_protocol_energy';
const EVA = 'chess_x_hsr_evanescia_one_';
const WALL = 'enemy_eva_wall';
const ALLY = 'test_ally';
const FORMS = {
  a: { hp: 1600, atk: 430, def: 220, garrison: 'garrison_x_hsr_evanescia_price' },
  b: { hp: 2015, atk: 530, def: 275, garrison: 'garrison_x_hsr_evanescia_price_elite' },
};
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-evanescia-'));
  temp.push(dir);
  const pluginsDir = path.join(dir, 'plugins');
  const pins = {};
  for (const id of IDS) {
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
  const set = buildContentSet({ registry, ids: IDS });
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

const eva = (uid, row, col, form = 'a') => ({
  kind: 'chess',
  uid,
  chessId: EVA + form,
  row,
  col,
  dir: 'RIGHT',
});
const ally = (uid, row, col) => ({ kind: 'chess', uid, chessId: ALLY, row, col, dir: 'RIGHT' });

/** `teams`: units per player. The ally has a 30 SP skill that never casts by itself. */
function battle(teams, { bonds = {}, ...opts } = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: teams.map((units, i) => ({ playerId: `p${i + 1}`, seat: i, units, bonds })),
    autoFinish: false,
    ...opts,
  });
  h.step();
  return h;
}

/** Fills one charge and spends it. No time passes, so Energy readings around it are exact. */
function cast(unit) {
  unit.skill.gainSp(unit.skill.spCost, 'test');
  assert.equal(unit.skill.activate('test'), true);
}

test('both forms carry the archive values, the trait and every language', () => {
  for (const [form, want] of Object.entries(FORMS)) {
    const rec = built.data.chess[EVA + form];
    assert.equal(rec.name, '绯英');
    assert.equal(rec.tier, 2);
    assert.equal(rec.position, 'MELEE');
    assert.equal(rec.dmgType, 'phys');
    assert.deepEqual(rec.bonds, [ENERGY, 'bond_x_currency_protocol_phantasmoon_games']);
    assert.deepEqual(
      [rec.stats.maxHp, rec.stats.atk, rec.stats.def, rec.stats.bat, rec.stats.blockCnt],
      [want.hp, want.atk, want.def, 1.3, 2],
    );
    assert.deepEqual(rec.rangeGrid, [
      [0, 0],
      [0, 1],
      [-1, 1],
      [1, 1],
    ]);
    assert.deepEqual([rec.skill.spCost, rec.skill.initSp, rec.skill.maxChargeTime], [20, 2, 3]);
    assert.deepEqual(rec.garrisonIds, [want.garrison]);
    assert.equal(built.data.garrisons[want.garrison].desc, '购买价格为1。');
  }
  const names = { en: 'Evanescia', ja: '緋英', ko: '비영', 'zh-TW': '緋英' };
  for (const [lang, name] of Object.entries(names)) {
    const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
    for (const [form, { garrison }] of Object.entries(FORMS)) {
      const text = files.chess[EVA + form];
      assert.equal(text.name, name);
      assert.match(text.skill.desc, /300%/);
      assert.match(text.skill.desc, /3/);
      assert.match(text.trait.desc, /100%.*60.*10%/);
      assert.match(files.garrisons[garrison].desc, /1/);
    }
  }
});

test('her skill hits up to three ground enemies in range for 300% ATK', () => {
  for (const [form, { atk }] of Object.entries(FORMS)) {
    const h = battle([[eva('e', 10, 3, form)]]);
    const e = h.unit('e');
    const hits = [];
    h.b.on('damageApplied', (c) => c.source === e && c.dmg.isSkill && hits.push([c.target, c.hpRemoved]));
    e.skill.gainSp(18, 'test');
    h.run(1);
    assert.equal(e.skill.activations, 0, 'waits for an enemy');
    const outside = [h.spawn(WALL, { pos: [10, 5] }), h.spawn(WALL, { pos: [11, 3] })];
    h.run(1);
    assert.equal(e.skill.activations, 0, 'ignores enemies outside the range');
    for (const pos of [
      [9, 4],
      [10, 4],
      [11, 4],
      [10, 4],
    ])
      h.spawn(WALL, { pos });
    h.run(0.5);
    assert.equal(e.skill.activations, 1);
    assert.equal(hits.length, 3);
    assert.equal(new Set(hits.map(([target]) => target)).size, 3);
    for (const [target, amount] of hits) {
      assert.ok(!outside.includes(target));
      near(amount, atk * 3, 'skill damage', 0.01);
    }
    assert.deepEqual(h.b.errors, []);
  }
});

test('her basic attack hits one enemy for 100% ATK', () => {
  const h = battle([[eva('e', 10, 3)]]);
  const e = h.unit('e');
  const hits = [];
  h.b.on('damageApplied', (c) => c.source === e && !c.dmg.isSkill && hits.push(c.hpRemoved));
  h.spawn(WALL, { pos: [10, 4] });
  h.spawn(WALL, { pos: [9, 4] });
  h.run(1);
  assert.equal(hits.length, 1);
  near(hits[0], 430, 'basic damage', 0.01);
});

test('an enemy she cannot reach in the air does not spend a charge', () => {
  const h = battle([[eva('e', 9, 9)]]);
  const e = h.unit('e');
  h.spawn('enemy_1005_yokai', { route: { motion: 'FLY', start: [9, 10], end: [9, 2], checkpoints: [] } });
  const flyer = h.enemies()[0];
  assert.ok(flyer.fly ?? flyer.flying ?? flyer.motion === 'FLY');
  e.skill.gainSp(20, 'test');
  h.run(2);
  assert.equal(e.skill.activations, 0);
});

test('only a ground enemy inside her range opens the skill, which also hits flyers there', () => {
  const h = battle([[eva('e', 10, 3)]]);
  const e = h.unit('e');
  const hit = new Set();
  h.b.on('damageApplied', (c) => c.source === e && c.dmg.isSkill && hit.add(c.target));
  e.skill.gainSp(20, 'test');
  h.spawn('enemy_1005_yokai', { route: { motion: 'FLY', start: [10, 4], end: [10, 2], checkpoints: [] } });
  const flyer = h.enemies()[0];
  h.run(0.5);
  assert.equal(e.skill.activations, 0, 'a flying enemy alone does not open it');
  const outside = [
    [10, 5],
    [11, 3],
    [10, 2],
  ].map((pos) => h.spawn(WALL, { pos }));
  h.run(0.5);
  assert.equal(e.skill.activations, 0, 'ground enemies outside the range do not open it');
  assert.equal(e.skill.activate('test'), false, 'nor does a direct activation');
  const ground = h.spawn(WALL, { pos: [10, 4] });
  h.run(0.5);
  assert.equal(e.skill.activations, 1);
  assert.deepEqual(hit, new Set([flyer, ground]));
  assert.ok(outside.every((enemy) => !hit.has(enemy)));
  assert.deepEqual(h.b.errors, []);
});

test('Energy stops at 60 and three stored casts are at least 6s apart', () => {
  const h = battle([[eva('e', 10, 3)]]);
  const e = h.unit('e');
  near(e.skill.spTotal, 2, 'initial Energy', 0.1);
  e.skill.gainSp(500, 'test');
  assert.equal(e.skill.charges, 3);
  assert.equal(e.skill.spTotal, 60);
  const casts = [];
  h.b.on('skillStart', ({ unit }) => unit === e && casts.push(h.b.time));
  h.spawn(WALL, { pos: [10, 4] });
  h.run(13);
  assert.equal(casts.length, 3);
  for (const gap of [casts[1] - casts[0], casts[2] - casts[1]]) assert.ok(gap >= 6 - 1e-6 && gap < 6.2, `gap ${gap}`);
});

test('she recovers 10% of the Energy spent by allies and by herself, once per copy', () => {
  for (const form of ['a', 'b']) {
    const h = battle([[eva('e', 10, 3, form), eva('f', 11, 3, form), ally('m', 10, 8)]]);
    const [e, f, m] = ['e', 'f', 'm'].map((id) => h.unit(id));
    h.spawn(WALL, { pos: [10, 4] }); // her skill needs a ground enemy in range
    h.step();
    let before = [e.skill.spTotal, f.skill.spTotal];
    cast(m);
    near(e.skill.spTotal - before[0], 3, 'an ally spends 30');
    near(f.skill.spTotal - before[1], 3, 'each copy recovers');

    e.skill.gainSp(500, 'test');
    before = [e.skill.spTotal, f.skill.spTotal];
    assert.equal(e.skill.activate('test'), true);
    near(e.skill.spTotal, 42, 'her own cast costs 20 and returns 2');
    near(f.skill.spTotal - before[1], 2, 'the other copy sees that cast');

    before = e.skill.spTotal;
    assert.equal(m.skill.activate('test', { extra: true }), true);
    assert.equal(e.skill.spTotal, before, 'an extra cast spends nothing');
    assert.deepEqual(h.b.errors, []);
  }
});

test('Energy taken from an ally counts, and her own recovery never feeds itself', () => {
  const h = battle([[eva('e', 10, 3), ally('m', 10, 8)]]);
  const [e, m] = [h.unit('e'), h.unit('m')];
  const gains = [];
  h.b.on('spGain', (c) => c.unit === e && c.reason === 'talent' && gains.push(c.amount));
  const before = e.skill.spTotal;
  m.skill.lostSp(5, 'drain');
  near(e.skill.spTotal - before, 0.5, 'a drain of 5');
  assert.equal(gains.length, 1);
  e.skill.gainSp(500, 'test');
  m.skill.lostSp(30, 'drain');
  assert.equal(e.skill.spTotal, 60, 'full Energy stays at 60');
});

test('the end of an Aha Moment returns 10% of the Punchline her squad loses', () => {
  const h = battle([[eva('e', 10, 3), ally('m', 10, 8)]], {
    bonds: { [ELATION]: { active: true, tier: 1, count: 3, layers: 0 } },
    timeLimit: 120,
  });
  const [e, m] = [h.unit('e'), h.unit('m')];
  const lost = [];
  const seen = [];
  // The bond emits the loss after the pool shrank. Read her talent gain of the same moment.
  h.b.on('spGain', (c) => c.unit === e && c.reason === 'talent' && seen.push(c.amount));
  h.b.on('hsr:punchlineLoss', ({ ownerId, amount }) => lost.push([ownerId, amount]));
  h.spawn(WALL, { pos: [10, 4] });
  h.b.elation.gain(m, 100);
  h.run(50);
  assert.equal(lost.length, 1);
  assert.equal(lost[0][0], 'p1');
  assert.ok(lost[0][1] >= 100);
  assert.ok(
    seen.some((amount) => Math.abs(amount - lost[0][1] * 0.1) < 1e-6),
    `${lost[0][1]} lost, gains ${seen}`,
  );
  assert.deepEqual(h.b.errors, []);
});

test("another player's Energy and Punchline do not count", () => {
  const h = battle([
    [eva('e', 10, 3), ally('m', 10, 8)],
    [eva('g', 12, 3), ally('n', 12, 8)],
  ]);
  const [e, g, m, n] = ['e', 'g', 'm', 'n'].map((id) => h.unit(id));
  assert.notEqual(e.ownerId, g.ownerId);
  const read = () => [e.skill.spTotal, g.skill.spTotal];
  const start = read();
  cast(m);
  near(read()[0] - start[0], 3, 'own ally');
  assert.equal(read()[1], start[1]);
  cast(n);
  near(read()[0] - start[0], 3, 'the other ally changes nothing');
  near(read()[1] - start[1], 3, 'their own copy recovers');
  const mid = read();
  h.b.emit('hsr:punchlineLoss', { ownerId: g.ownerId, amount: 40 });
  assert.equal(read()[0], mid[0]);
  near(read()[1] - mid[1], 4, 'Punchline of her own squad');
});

test('she recovers nothing while off the field and exactly once after a redeploy', () => {
  const h = battle([[eva('e', 10, 3), ally('m', 10, 8)]]);
  const [e, m] = [h.unit('e'), h.unit('m')];
  h.b.retreat(e);
  let before = e.skill.spTotal;
  cast(m);
  assert.equal(e.skill.spTotal, before);
  assert.ok(h.b.redeploy(e, { free: true }));
  before = e.skill.spTotal;
  near(before, 2, 'initial Energy again', 0.1);
  cast(m);
  near(e.skill.spTotal - before, 3, 'one recovery');

  h.b.dealDamage({ source: null, target: e, type: 'true', amount: 1e6 });
  assert.equal(e.alive, false);
  before = e.skill.spTotal;
  cast(m);
  assert.equal(e.skill.spTotal, before);
  assert.deepEqual(h.b.errors, []);
});

test('the Energy bond fills all 60 at 40 layers', () => {
  const h = battle([[eva('e', 10, 3)]], { bonds: { [ENERGY]: { active: true, tier: 1, count: 2, layers: 40 } } });
  assert.equal(h.unit('e').skill.spTotal, 60);
});

test('both forms cost 1 fund, sell for 1 and take part in the shop as tier 2', (t) => {
  const h = makeMatch({
    data: built.data,
    rules: built.rules,
    mode: 'solo',
    modeId: officialModeId(built.data.config, 'solo', 'NORMAL'),
    test: true,
    fake: true,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  for (const form of ['a', 'b']) {
    const id = EVA + form;
    assert.equal(ps.priceOf({ kind: 'chess', id, basePrice: h.m.gd.chessPrice(id) }), 1);
    const piece = give(h.m, ps, id);
    const funds = ps.funds;
    assert.deepEqual(ps.sell(piece.uid), { ok: true });
    assert.equal(ps.funds - funds, 1);
  }
  // A real purchase: one fund out, and selling only returns it.
  const id = EVA + 'a';
  ps.shop.slots[0] = { kind: 'chess', id, basePrice: h.m.gd.chessPrice(id), frozen: false, sold: false };
  ps.funds = 5;
  assert.equal(h.m.handle('p_0', { t: 'g.buy', slot: 0 }).ok, true);
  assert.equal(ps.funds, 4);
  assert.deepEqual(ps.sell(ps.hand.find((p) => p?.id === id).uid), { ok: true });
  assert.equal(ps.funds, 5);
});

test('she casts in the SES sandbox worker', async (t) => {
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
    battleId: 'evanescia-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [{ playerId: 'p1', seat: 0, units: [eva(1, 9, 5)], bonds: {} }],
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
