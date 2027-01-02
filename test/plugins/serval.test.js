// Serval: independent DoTs, the DoT-extending skill and the extra layers for the operator in front, without media.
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
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const A = 'chess_x_hsr_serval_one_a';
const E = 'chess_x_hsr_serval_one_b';
const WALL = 'enemy_serval_wall';
const FLYER = 'enemy_serval_flyer';
const COMBO = B('combo');
const DOTS = B('damage_over_time');
const BAND = B('girls_band');
const SHOCK = 'plugin:hsr-serval:shock';
const FEVER = 'plugin:hsr-serval:fever';
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, extraIds = [], version = undefined) {
  const ids = ['currency-protocol', 'hsr-serval', ...extraIds];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-serval-ci-'));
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
  const still = { def: 0, res: 0, speed: 0, atk: 0 };
  data = new DataSource(
    {
      enemies: {
        [WALL]: enemyRec({ key: WALL, hp: 1e6, ...still }),
        [FLYER]: enemyRec({ key: FLYER, hp: 1e6, ...still, motion: 'FLY' }),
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

const serval = (uid, row, col, chessId = A) => ({ kind: 'chess', uid, chessId, row, col, dir: 'RIGHT' });
const bond = (count, layers = 0) => ({ active: true, tier: count >= 5 ? 3 : count - 1, count, layers });
function battle(units, { bonds = {}, ...opts } = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [{ playerId: 'p1', seat: 0, units, bonds }],
    autoFinish: false,
    ...opts,
  });
  h.step();
  return h;
}
const hold = (...units) => units.forEach((u) => (u.atkCd = 1e9));
const cast = (u) => assert.ok(u.skill.activate('test', { free: true, extra: true }));
const lost = (e) => 1e6 - e.hp;
const count = (e, key) => e.buffs.filter((b) => b.key === key).length;

const layers = (h, id, p = 'p1') => h.b.getPlayer(p).bonds[id].layers;

test('manifest and records match the archive in both forms', () => {
  for (const [id, hp, atk, def, extra] of [
    [A, 1300, 420, 95, 1],
    [E, 1650, 520, 120, 2],
  ]) {
    const rec = built.data.chess[id];
    assert.deepEqual([rec.name, rec.tier, rec.position, rec.attackKind], ['希露瓦', 4, 'RANGED', 'ranged']);
    assert.deepEqual([rec.stats.maxHp, rec.stats.atk, rec.stats.def], [hp, atk, def]);
    assert.deepEqual([rec.stats.bat, rec.stats.blockCnt, rec.dmgType], [1.8, 1, 'arts']);
    assert.deepEqual([rec.basicCombat.splashRadius, rec.basicCombat.splashScale], [1, 0.5]);
    assert.deepEqual([...rec.bonds].sort(), [COMBO, DOTS, BAND].sort());
    const rows = { '-2': [0, 1, 2], '-1': [0, 1, 2, 3], 0: [0, 1, 2, 3], 1: [0, 1, 2, 3], 2: [0, 1, 2] };
    const want = Object.entries(rows).flatMap(([r, cols]) => cols.map((c) => `${r},${c}`));
    assert.deepEqual(rec.rangeGrid.map((c) => c.join()).sort(), want.sort());
    assert.deepEqual([rec.skill.spCost, rec.skill.initSp], [20, 10]);
    const garrison = built.data.garrisons[rec.garrisonIds[0]];
    assert.deepEqual([garrison.eventType, garrison.bb.extra_cnt], ['IN_BATTLE', extra]);
  }
});

test('every language covers both forms and the trait with the same numbers', () => {
  const names = { en: 'Serval', ja: 'セーバル', ko: '서벌', 'zh-TW': '希露瓦' };
  const numbers = (text) => (text.match(/\d+/g) ?? []).sort();
  for (const [lang, name] of Object.entries(names)) {
    const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
    for (const id of [A, E]) {
      const own = files.chess[id];
      const zh = built.data.chess[id];
      assert.equal(own.name, name);
      assert.deepEqual(numbers(own.skill.desc), numbers(zh.skill.desc), lang);
      assert.deepEqual([...new Set(numbers(own.trait.desc))], [...new Set(numbers(zh.trait.desc))], lang);
      const g = zh.garrisonIds[0];
      assert.deepEqual(numbers(files.garrisons[g].desc), numbers(built.data.garrisons[g].desc), lang);
    }
  }
});

test('a basic attack hits for 100% / 50% ATK and leaves a 20% DoT for two seconds on everyone hit', () => {
  for (const [id, atk] of [
    [A, 420],
    [E, 520],
  ]) {
    const h = battle([serval(1, 10, 5, id)]);
    const u = h.unit(1);
    u.skill.setSpTotal(0);
    const flyer = h.spawn(FLYER, { pos: [10, 7] });
    const near1 = h.spawn(WALL, { pos: [10, 6] });
    const far = h.spawn(WALL, { pos: [12, 5] });
    h.runUntil(() => flyer.hp < 1e6, 3);
    hold(u);
    near(lost(flyer), atk, 'the flyer first');
    near(lost(near1), atk * 0.5, 'splash');
    assert.equal(lost(far), 0);
    assert.deepEqual(
      [flyer, near1, far].map((e) => count(e, SHOCK)),
      [1, 1, 0],
    );
    h.run(2.5);
    near(lost(flyer), atk * 1.4, 'two ticks of 20%');
    near(lost(near1), atk * 0.9, 'the splash DoT is a full one');
    assert.equal(count(flyer, SHOCK), 0);
    assert.deepEqual(h.b.errors, []);
  }
});

test('every basic attack adds a separate DoT instance', () => {
  const h = battle([serval(1, 10, 5)]);
  const u = h.unit(1);
  u.skill.setSpTotal(0);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.runUntil(() => count(enemy, SHOCK) === 1, 3);
  h.runUntil(() => count(enemy, SHOCK) === 2, 1.9);
  assert.equal(count(enemy, SHOCK), 2, 'the first still has time left');
  hold(u);
  h.run(2.5);
  near(lost(enemy), 2 * 420 * 1.4, 'both ran in full');
});

test('the skill hits everyone in range for 50% ATK with 1 Palsy and a 100% DoT for three seconds', () => {
  for (const [id, atk] of [
    [A, 420],
    [E, 520],
  ]) {
    const h = battle([serval(1, 10, 5, id)]);
    const u = h.unit(1);
    hold(u);
    u.skill.setSpTotal(20);
    h.run(1);
    assert.equal(u.skill.activations, 0, 'it waits for an enemy');
    const wall = h.spawn(WALL, { pos: [12, 7] });
    const flyer = h.spawn(FLYER, { pos: [9, 8] });
    const out = h.spawn(WALL, { pos: [12, 8] });
    h.runUntil(() => u.skill.activations > 0, 1);
    for (const e of [wall, flyer]) {
      near(lost(e), atk * 0.5, '50% ATK');
      assert.deepEqual([e.findBuff('palsy').stacks, count(e, FEVER), count(e, SHOCK)], [1, 1, 0]);
    }
    assert.deepEqual([lost(out), out.buffs.length], [0, 0]);
    u.skill.setSpTotal(20);
    h.run(11);
    assert.equal(u.skill.activations, 1, '12s cooldown');
    near(lost(wall), atk * 3.5, 'three ticks');
    assert.equal(count(wall, FEVER), 0);
    h.runUntil(() => u.skill.activations > 1, 2);
    assert.equal(u.skill.activations, 2);
    assert.equal(wall.findBuff('palsy').stacks, 2, 'Palsy stays and stacks');
    assert.deepEqual(h.b.errors, []);
  }
});

test('repeated casts stack Palsy to three and leave a separate DoT each', () => {
  const h = battle([serval(1, 10, 5)]);
  const u = h.unit(1);
  hold(u);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  for (let i = 0; i < 4; i++) cast(u);
  assert.equal(enemy.findBuff('palsy').stacks, 3);
  assert.equal(count(enemy, FEVER), 4, 'four independent DoTs');
  h.run(3.5);
  near(lost(enemy), 4 * 420 * 3.5, 'all four paid in full');
});

test('an enemy killed by the cast gets no Palsy or DoT', () => {
  const h = battle([serval(1, 10, 5)]);
  const u = h.unit(1);
  hold(u);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  enemy.hp = 100;
  const applied = [];
  h.b.on('statusApplied', (e) => applied.push(e.status));
  cast(u);
  assert.equal(enemy.alive, false);
  assert.deepEqual([applied, count(enemy, FEVER)], [[], 0]);
  assert.deepEqual(h.b.errors, []);
});

test('the skill asks to extend each target by 1s up to 10s, before her own DoT lands', () => {
  const h = battle([serval(1, 10, 5)]);
  const u = h.unit(1);
  hold(u);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  const calls = [];
  h.b.extendDots = (target, seconds, max) => calls.push([target.id, seconds, max, count(target, FEVER), lost(target)]);
  cast(u);
  assert.deepEqual(calls, [[enemy.id, 1, 10, 0, 210]]);
});

test('the skill extends every DoT by one tick, whoever applied it, up to 10s', () => {
  const h = battle([serval(1, 10, 5), serval(2, 12, 1)]);
  const [u, ally] = [h.unit(1), h.unit(2)];
  hold(u, ally);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  u.skill.setSpTotal(0);
  let ticks = {};
  h.b.on('damaged', ({ target, dmg }) => {
    const key = dmg?.tags?.find((tag) => tag.startsWith('len'));
    if (target === enemy && key) ticks[key] = (ticks[key] ?? 0) + 1;
  });
  for (const n of [2, 10, 12])
    h.b.applyDot(enemy, { key: 'test:dot', source: ally, amount: 1, ticks: n, tags: [`len${n}`] });
  h.run(0.5);
  cast(u);
  // 1.5s left becomes 2.5s, 9.5s becomes 10s (no further whole tick), 11.5s is left alone.
  h.run(14);
  assert.deepEqual(ticks, { len2: 3, len10: 10, len12: 12 });
  near(lost(enemy), 420 * 3.5 + 25, 'her own new DoT is not extended by the same cast');
  u.skill.setSpTotal(0);
  ticks = {};
  h.b.applyDot(enemy, { key: 'test:dot', source: ally, amount: 1, ticks: 2, tags: ['len2'] });
  cast(u);
  cast(u);
  h.run(6);
  assert.deepEqual(ticks, { len2: 4 }, 'repeated casts add up');
  assert.deepEqual(h.b.errors, []);
});

test('Damage over Time triggers the fresh DoT at once and adds two seconds at five members', () => {
  const h = battle([serval(1, 10, 5)], { bonds: { [DOTS]: bond(5) } });
  const u = h.unit(1);
  hold(u);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  cast(u);
  near(lost(enemy), 210 + 420 * 1.02, 'the hit, then one trigger with the bond exposure');
  h.run(5.5);
  near(lost(enemy), 210 + 6 * 420 * 1.02, 'five ticks');
  assert.equal(count(enemy, FEVER), 0);
  assert.deepEqual(h.b.errors, []);
});

test('each layer gain of the operator in front gets +1 / +2 per bond, on top of its cap', () => {
  for (const [id, extra] of [
    [A, 1],
    [E, 2],
  ]) {
    const h = battle([serval(1, 10, 5, id), serval(2, 10, 6), serval(3, 10, 4)], {
      bonds: { [COMBO]: bond(2), [DOTS]: bond(2) },
    });
    const [front, back] = [h.unit(2), h.unit(3)];
    const gain = (unit, cap = Infinity) => h.b.traitLayers(unit, { id: 'test', gain: 1, cap });
    const now = () => [layers(h, COMBO), layers(h, DOTS)];
    let total = 0;
    for (let i = 1; i <= 3; i++) {
      gain(front, 3);
      total = i * (1 + extra);
      assert.deepEqual(now(), [total, total], 'the cap of 3 counts the own gains only');
    }
    assert.equal(gain(front, 3), 0, 'no gain, no extra');
    assert.deepEqual(now(), [total, total]);
    h.b.addLayers('p1', COMBO, 5, 'test', { source: front });
    assert.equal(layers(h, COMBO), total + 5 + extra, 'once per gain, whatever its size');
    h.b.addLayers('p1', COMBO, 1, 'test');
    h.b.addLayers('p1', COMBO, 1, 'test', { source: front });
    assert.equal(layers(h, COMBO), total + 7 + 2 * extra, 'a gain without a source gets nothing');
    const before = layers(h, DOTS);
    h.b.addLayers('p1', DOTS, 1, 'test', { source: back });
    assert.equal(layers(h, DOTS), before + 1, 'the operator behind her does not count');
    assert.deepEqual(h.b.errors, []);
  }
});

test('the trait follows her facing and position and ends while she is away', () => {
  const up = { ...serval(1, 10, 5, E), dir: 'UP' };
  const h = battle([up, serval(2, 9, 5), serval(3, 11, 5)], { bonds: { [COMBO]: bond(2) } });
  const [u, above, below] = [1, 2, 3].map((uid) => h.unit(uid));
  const added = (source) => h.b.addLayers('p1', COMBO, 1, 'test', { source });
  const [front, behind] = added(above) === 3 ? [above, below] : [below, above];
  assert.deepEqual([added(front), added(behind)], [3, 1]);
  h.b.retreat(u);
  assert.equal(added(front), 1, 'gone');
  assert.ok(h.b.redeploy(u, { free: true }));
  assert.equal(added(front), 3, 'back, and only once');
  h.b.kill(u);
  assert.equal(added(front), 1, 'fallen');
  assert.deepEqual(h.b.errors, []);
});

test('two Servals facing one operator both add, and facing each other they do not loop', () => {
  const left = { ...serval(3, 10, 7, E), dir: 'LEFT' };
  const h = battle([serval(1, 10, 5), serval(2, 10, 6), left], { bonds: { [COMBO]: bond(2) } });
  assert.equal(h.b.addLayers('p1', COMBO, 1, 'test', { source: h.unit(2) }), 4, '1 + 1 + 2');
  const g = battle([serval(1, 10, 5), { ...serval(2, 10, 6), dir: 'LEFT' }], { bonds: { [COMBO]: bond(2) } });
  assert.equal(g.b.addLayers('p1', COMBO, 1, 'test', { source: g.unit(2) }), 2);
  assert.deepEqual([...h.b.errors, ...g.b.errors], []);
});

test("another player's operator in front gains nothing extra", () => {
  const h = battle([], {
    players: [
      { playerId: 'p1', seat: 0, units: [serval(1, 10, 5, E)], bonds: { [COMBO]: bond(2) } },
      { playerId: 'p2', seat: 1, units: [serval(2, 10, 6)], bonds: { [COMBO]: bond(2) } },
    ],
  });
  h.b.addLayers('p2', COMBO, 1, 'test', { source: h.unit(2) });
  assert.deepEqual([layers(h, COMBO), layers(h, COMBO, 'p2')], [0, 1]);
});

test('two copies stay inside the script budget through a five-minute battle', () => {
  const h = battle([serval(1, 10, 5), serval(2, 11, 5)], { bonds: { [DOTS]: bond(5) }, timeLimit: 400 });
  for (const col of [5, 6, 6, 7, 7, 8]) h.spawn(WALL, { pos: [10, col], mods: { hpMul: 1e6 } });
  h.run(300);
  assert.ok(h.unit(1).skill.activations > 5);
  assert.deepEqual(h.b.errors, []);
});

test('Serval fights in the SES sandbox', async (t) => {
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
    battleId: 'serval-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 40,
    players: [{ playerId: 'p1', seat: 0, units: [serval(1, 10, 4)], bonds: {} }],
    routes: [{ start: [9, 9], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 12, interval: 3, routeIndex: 0 }],
  });
  let casts = 0;
  let dots = 0;
  for (let i = 0; i < 40; i++) {
    await host.step(30);
    for (const e of host.battle.drainEvents()) {
      if (e[0] === 'skill' && e[2] === 1) casts++;
      if (e[0] === 'status' && e[2] === FEVER && e[3] === 1) dots++;
    }
  }
  assert.ok(casts >= 1, 'the skill casts');
  assert.ok(dots >= 1, 'her DoT reaches the replay');
});
