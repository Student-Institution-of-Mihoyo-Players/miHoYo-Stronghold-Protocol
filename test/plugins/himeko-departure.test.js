// Himeko • Nova, composed without media.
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
import { UF } from '../../shared/constants.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { chessRec, enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const ENERGY = 'bond_x_currency_protocol_energy';
const RAIL = 'bond_x_currency_protocol_express_rail';
const HIMEKO = 'chess_x_hsr_himeko_departure_one_';
const GARRISON = 'garrison_x_hsr_himeko_departure_haste';
const WALL = 'enemy_himeko_wall';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = ['currency-protocol', 'hsr-himeko-departure'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-himeko-departure-'));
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
  const set = buildContentSet({ registry, ids });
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
      chess: Object.fromEntries(
        ['one', 'two'].map((n) => [
          `rail_${n}`,
          chessRec({ id: `rail_${n}`, bonds: [RAIL], stats: { atk: 0 }, skill: null }),
        ]),
      ),
      enemies: { [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }) },
    },
    new DataSource(built.data),
  );
});

after(() => {
  setGameData(null);
  resetExtensions();
  for (const dir of temp) fs.rmSync(dir, { recursive: true, force: true });
});

const bond = (tier, layers = 0) => ({ active: true, tier, count: tier, layers });
const unitAt = (uid, row, col, form = 'a') => ({
  kind: 'chess',
  uid,
  chessId: HIMEKO + form,
  row,
  col,
  dir: 'RIGHT',
});

/** `units`: [uid, row, col, form]; a second list belongs to player p2. */
function battle(units, bonds = {}, partner = []) {
  const team = (playerId, seat, list) => ({ playerId, seat, units: list.map((u) => unitAt(...u)), bonds });
  const h = makeBattle({
    data,
    stage: flatStage(),
    autoFinish: false,
    players: [team('p1', 0, units), ...(partner.length ? [team('p2', 1, partner)] : [])],
  });
  h.step();
  return h;
}

const HASTE = 'plugin:hsr-himeko-departure:aspd';
/** Hold her own attacks, so that a test controls every hit. */
const hold = (...units) => units.forEach((u) => (u.atkCd = 1e6));
const speed = (u) => u.findBuff(HASTE)?.data.aspd ?? 0;
const armed = (u) => u.mem.himekoDeparture.ready;

/** Start the skill with a full bar, with her attacks held. */
function cast(u) {
  hold(u);
  u.skill.cooldownUntil = 0;
  u.skill.setSpTotal(60);
  assert.equal(u.skill.activate('test'), true);
}

/** One attack of `u`: damage per enemy. */
function attack(h, u, targets) {
  const seen = new Map();
  const off = h.b.on('damageApplied', ({ source, target, amount }) => source === u && seen.set(target, amount));
  h.b.forceAttack(u, targets);
  h.b.off(off);
  return seen;
}

test('both forms match the archive', () => {
  const grid = ['0,0', '0,1', '0,2', '-1,1', '-1,2', '1,1', '1,2'].sort();
  for (const [form, maxHp, atk, def, gid] of [
    ['a', 1350, 600, 110, GARRISON],
    ['b', 1730, 730, 125, `${GARRISON}_elite`],
  ]) {
    const rec = built.data.chess[HIMEKO + form];
    assert.equal(rec.name, '姬子•启行');
    assert.deepEqual([rec.tier, rec.position, rec.dmgType], [4, 'RANGED', 'phys']);
    assert.deepEqual(rec.bonds, [ENERGY, RAIL]);
    assert.deepEqual(rec.garrisonIds, [gid]);
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.blockCnt], [maxHp, atk, def, 1.6, 1]);
    assert.deepEqual(rec.rangeGrid.map((c) => c.join()).sort(), grid);
  }
  assert.match(built.data.garrisons[GARRISON].desc, /每叠加4层，攻击速度\+1/);
  assert.match(built.data.garrisons[`${GARRISON}_elite`].desc, /每叠加2层，攻击速度\+1/);
});

test('every language covers both forms with the same numbers', () => {
  const load = (lang) => JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8')).files;
  // "1" also counts units in some languages, so only the other values must agree.
  const numbers = (s) => [...new Set(s.match(/\d+(\.\d+)?/g) ?? [])].filter((n) => n !== '1').sort();
  const names = { en: 'Himeko • Nova', ja: '姫子・旅立ち', ko: '히메코•노바', 'zh-TW': '姬子•啟行' };
  for (const [lang, name] of Object.entries(names)) {
    const files = load(lang);
    for (const form of ['a', 'b']) {
      const own = files.chess[HIMEKO + form];
      assert.equal(own.name, name);
      assert.ok(own.skill.name);
      assert.deepEqual(numbers(own.skill.desc), ['0.25', '125', '180'], lang);
      for (const key of ['trait', ...(form === 'b' ? ['traitBase'] : [])])
        assert.deepEqual(numbers(own[key].desc), ['100', '4'], `${lang} ${key}`);
    }
    assert.deepEqual(numbers(files.garrisons[GARRISON].desc), ['4'], lang);
    assert.deepEqual(numbers(files.garrisons[`${GARRISON}_elite`].desc), ['2'], lang);
  }
});

test('her basic attack hits one enemy for 100% ATK and may target flyers', () => {
  const h = battle([['n', 10, 3]]);
  const n = h.unit('n');
  const [e, side] = [h.spawn(WALL, { pos: [10, 4] }), h.spawn(WALL, { pos: [10, 4] })];
  const seen = attack(h, n, [e]);
  assert.deepEqual([...seen.keys()], [e]);
  near(seen.get(e), 600, 'basic attack');
  assert.equal(seen.has(side), false);
  assert.equal(n.profile.canHitFly, true);
  assert.deepEqual(h.b.errors, []);
});

test('a skill of an operator in range strengthens one attack to 200% and gives 4 Energy', () => {
  const h = battle([
    ['n', 10, 3],
    ['ally', 10, 5],
    ['far', 12, 3],
  ]);
  const [n, ally, far] = ['n', 'ally', 'far'].map(h.unit);
  hold(n, ally, far);
  const e = h.spawn(WALL, { pos: [10, 4] });
  cast(far);
  assert.equal(armed(n), false, 'out of range');
  cast(ally);
  assert.equal(armed(n), true);
  ally.skill.end('test');
  cast(ally);
  n.skill.setSpTotal(10);
  near(attack(h, n, [e]).get(e), 1200, 'strengthened');
  near(n.skill.spTotal, 14, '4 Energy');
  near(attack(h, n, [e]).get(e), 600, 'two casts do not stack');
  near(n.skill.spTotal, 14, 'no Energy without the bonus');
  cast(n);
  assert.equal(armed(n), true, 'her own cast');
  assert.deepEqual(h.b.errors, []);
});

test('an attack that is cancelled keeps the bonus', () => {
  const h = battle([['n', 10, 3]]);
  const n = h.unit('n');
  hold(n);
  const e = h.spawn(WALL, { pos: [10, 4] });
  h.b.emit('hsr:trainPassed', { ownerId: 'p1' });
  const off = h.b.on('beforeAttack', (ctx) => (ctx.targets = []));
  assert.equal(attack(h, n, [e]).size, 0);
  h.b.off(off);
  near(attack(h, n, [e]).get(e), 1200, 'still strengthened');
});

test('the Astral Express strengthens her attack once its engine has crossed', () => {
  const player = (playerId, seat, units, extra = {}) => ({ playerId, seat, units, ...extra });
  const rail = (uid, chessId, row) => ({ kind: 'chess', uid, chessId, row, col: 2, dir: 'RIGHT' });
  const h = makeBattle({
    data,
    stage: flatStage(),
    autoFinish: false,
    timeLimit: 120,
    players: [
      player('p1', 0, [unitAt('n', 10, 3), rail('r1', 'rail_one', 11), rail('r2', 'rail_two', 12)], {
        bonds: { [RAIL]: { active: true, tier: 1, count: 3, layers: 0 } },
        spaceAnchors: [{ row: 9, col: 6, dir: 'RIGHT' }],
      }),
      player('p2', 1, [unitAt('other', 12, 4)]),
    ],
  });
  h.step();
  const [n, other] = [h.unit('n'), h.unit('other')];
  hold(n, other);
  let passed = 0;
  h.b.on('hsr:trainPassed', () => passed++);
  let departed = false;
  h.b.on('hsr:trainDeparture', () => (departed = true));
  assert.ok(h.runUntil(() => departed, 30));
  assert.equal(armed(n), false, 'not at the departure');
  assert.ok(h.runUntil(() => passed === 1, 10));
  assert.equal(armed(n), true);
  assert.equal(armed(other), false, "another player's train");
  assert.deepEqual(h.b.errors, []);
});

test('transformed, she hits every enemy in the larger range for 125%, 225% when strengthened', () => {
  const h = battle([['n', 10, 3]]);
  const n = h.unit('n');
  hold(n);
  assert.deepEqual([n.skill.spCost, n.skill.initSp, n.skill.spec.endCooldown], [60, 40, 10]);
  const inside = [
    [10, 5],
    [9, 3],
    [12, 4],
    [11, 5],
    [12, 3],
    [10, 3],
  ].map((pos) => h.spawn(WALL, { pos }));
  const outside = [
    [12, 5],
    [10, 6],
    [10, 2],
  ].map((pos) => h.spawn(WALL, { pos }));
  cast(n);
  near(n.skill.timeLeft, 10, 'duration');
  const strike = () => {
    const seen = new Map();
    const off = h.b.on('damageApplied', ({ source, target, amount }) => source === n && seen.set(target, amount));
    n.atkCd = 0;
    h.step();
    h.b.off(off);
    return seen;
  };
  let seen = strike();
  assert.equal(seen.size, inside.length);
  for (const e of inside) near(seen.get(e), 1350, 'her own cast strengthens the first sweep');
  for (const e of outside) assert.equal(seen.has(e), false);
  seen = strike();
  for (const e of inside) near(seen.get(e), 750, 'sweep');
  h.b.emit('hsr:trainPassed', { ownerId: 'p1' });
  const left = n.skill.timeLeft;
  seen = strike();
  for (const e of inside) near(seen.get(e), 1350, 'strengthened sweep');
  near(n.skill.timeLeft, left + 1, 'one second longer', 0.05);
  assert.equal(n.skill.spTotal, 0);
  near(strike().get(inside[0]), 750, 'once');
  assert.ok(h.runUntil(() => !n.skill.active, 12));
  near(n.skill.cooldownUntil - h.b.time, 10, 'cooldown', 0.05);
  hold(n);
  near(attack(h, n, [inside[0]]).get(inside[0]), 600, 'back to normal');
  assert.equal(n.rangeKeys.length, 7);
  assert.deepEqual(h.b.errors, []);
});

test('Energy gifts extend a running skill by 0.25s per point without a limit, natural recovery does not', () => {
  const h = battle([['n', 10, 3]], {}, [['other', 12, 3]]);
  const [n, other] = [h.unit('n'), h.unit('other')];
  hold(n, other);
  cast(n);
  cast(other);
  n.skill.gainSp(8, 'bond');
  near(n.skill.timeLeft, 12, 'eight points');
  n.skill.gainSp(100, 'skill');
  near(n.skill.timeLeft, 37, 'no limit');
  h.b.addBuff(n, { key: 'test:sealed', flags: { noSp: true } });
  assert.equal(n.skill.gainSp(8, 'skill'), 0);
  near(n.skill.timeLeft, 37, 'no Energy reaches her while recovery is prohibited');
  h.b.removeBuff(n, 'test:sealed');
  n.skill.gainSp(4, 'skill');
  near(n.skill.timeLeft, 38, 'and the running skill alone does not stop the extension');
  n.skill.timeLeft = 37;
  near(other.skill.timeLeft, 10, 'the other copy');
  h.run(1);
  near(n.skill.timeLeft, 36, 'natural recovery', 0.05);
  n.skill.end('test');
  assert.equal(n.skill.gainSp(5, 'skill'), 5);
  assert.equal(n.skill.active, false);
  near(n.skill.spTotal, 5, 'ordinary gain after the skill');
});

test('the Energy bond refunds her when the skill ends and fills her bar at 40 layers', () => {
  const h = battle([['n', 10, 3]], { [ENERGY]: { ...bond(1, 40), count: 2 } });
  const n = h.unit('n');
  near(n.skill.spTotal, 60, 'full bar');
  cast(n);
  n.skill.end('test');
  assert.ok(n.skill.spTotal >= 0 && n.skill.spTotal <= 60 * 0.18 + 1e-9);
  assert.equal(n.skill.active, false);
  assert.deepEqual(h.b.errors, []);
});

test('her attack speed follows the layers of her own active bonds', () => {
  const OTHER = 'bond_x_currency_protocol_dot';
  for (const [form, start, later] of [
    ['a', 7, 8],
    ['b', 15, 16],
  ]) {
    const h = battle([['n', 10, 3, form]], {
      [ENERGY]: bond(1, 21),
      [RAIL]: bond(1, 10),
      [OTHER]: bond(1, 100),
    });
    const n = h.unit('n');
    hold(n);
    assert.equal(speed(n), start);
    near(n.s.interval, 1.6 / (1 + start / 100), 'interval', 0.02);
    h.b.addLayers('p1', RAIL, 1, 'test');
    h.run(0.3);
    assert.equal(speed(n), later);
    h.b.retreat(n);
    h.step(2);
    h.b.redeploy(n, { free: true });
    h.step(2);
    assert.equal(n.deployed, true);
    assert.equal(speed(n), later, 'after a redeployment');
    h.b.getPlayer('p1').bonds[RAIL].active = false;
    h.run(0.3);
    assert.equal(speed(n), form === 'a' ? 5 : 10, 'inactive bond');
    assert.deepEqual(h.b.errors, []);
  }
});

test('leaving the field drops the bonus and the transformation', () => {
  const h = battle([['n', 10, 3]], {}, [['other', 10, 5]]);
  const [n, other] = [h.unit('n'), h.unit('other')];
  hold(n, other);
  cast(n);
  assert.equal(armed(other), false, 'n stands outside the range of the other copy');
  n.mem.himekoDeparture.ready = false;
  cast(other);
  assert.equal(armed(n), true, "a partner's operator in range");
  other.mem.himekoDeparture.ready = false;
  h.b.retreat(n);
  assert.equal(n.skill.active, false);
  h.b.emit('hsr:trainPassed', { ownerId: 'p1' });
  h.step(2);
  h.b.redeploy(n, { free: true });
  assert.equal(n.deployed, true);
  assert.equal(armed(n), false);
  h.b.emit('hsr:trainPassed', { ownerId: 'p1' });
  assert.deepEqual([armed(n), armed(other)], [true, false]);
  cast(n);
  h.b.dealDamage({ source: null, target: n, amount: 1e9, type: 'true' });
  assert.equal(n.alive, false);
  assert.equal(n.skill.active, false, 'defeat ends the skill');
  h.step(2);
  h.b.redeploy(n, { free: true });
  assert.equal(n.alive && n.deployed, true);
  assert.equal(armed(n), false, 'defeat drops the bonus');
  assert.deepEqual(h.b.errors, []);
});

test('she casts and fights in the SES sandbox', async (t) => {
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
    battleId: 'himeko-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [{ playerId: 'p1', seat: 0, units: [unitAt(1, 10, 4)], bonds: { [ENERGY]: bond(3), [RAIL]: bond(1) } }],
    routes: [{ start: [10, 10], end: [10, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 20, interval: 1.5, routeIndex: 0 }],
  });
  let casting = false;
  for (let i = 0; i < 40; i++) {
    const { snap } = await host.step(30);
    if (snap.units.some((row) => row[7] & UF.SKILL)) casting = true;
  }
  assert.ok(casting, 'the skill starts in the sandbox');
});
