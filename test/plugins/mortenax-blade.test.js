// Mortenax Blade: cleanse, HP burn, area hit, lethal exit, Sanctuary, prep-start equipment. Composed without media.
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
import { officialModeId } from '../../shared/versions.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { give, legalTileFor, makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const N = 'chess_x_hsr_mortenax_blade_one_a';
const E = 'chess_x_hsr_mortenax_blade_one_b';
const ID = 'plugin:hsr-mortenax-blade';
const CRATE = 'garrison_x_hsr_mortenax_blade_crate';
const IDS = ['currency-protocol', 'hsr-mortenax-blade'];
const WALL = 'enemy_mortenax_wall';
const FLYER = 'enemy_mortenax_flyer';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = IDS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-hsr-party-'));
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
  const wall = { hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 };
  data = new DataSource(
    {
      enemies: {
        [WALL]: enemyRec({ key: WALL, ...wall }),
        [FLYER]: enemyRec({ key: FLYER, ...wall, motion: 'FLY' }),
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

const place = (uid, col, extra = {}) => ({ kind: 'chess', uid, chessId: N, row: 10, col, dir: 'RIGHT', ...extra });

function battle(units, opts = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [{ playerId: 'p1', seat: 0, units, bonds: {} }],
    timeLimit: 300,
    ...opts,
  });
  h.step();
  return h;
}

const hurt = (h, target, amount, extra = {}) =>
  h.b.dealDamage({ source: null, target, type: 'phys', amount, calculation: 'resolved', ...extra });

/** Fill the bar and let the next tick cast. */
function cast(h, u) {
  u.skill.gainSp(99, 'talent');
  h.step();
  assert.equal(u.skill.active, true);
}

/** The hits of the skill itself, without the basic attacks he makes meanwhile: [target, HP removed]. */
function pulsesOf(h, u) {
  const seen = [];
  h.b.on('damageApplied', (c) => c.source === u && c.dmg.tags?.includes(ID) && seen.push([c.target, c.hpRemoved]));
  return seen;
}

test('both forms compose with the archive numbers, bonds, trait and every language', () => {
  for (const [id, hp, atk, def, count] of [
    [N, 3500, 200, 480, 1],
    [E, 4450, 250, 590, 2],
  ]) {
    const rec = built.data.chess[id];
    assert.deepEqual([rec.tier, rec.position, rec.dmgType, rec.attackKind], [3, 'MELEE', 'phys', 'melee']);
    assert.deepEqual(rec.rangeGrid, [
      [0, 0],
      [0, 1],
      [-1, 0],
      [1, 0],
    ]);
    assert.deepEqual(rec.basicCombat, { atkScale: 0.5, splashRadius: 1, splashScale: 1 });
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.blockCnt], [hp, atk, def, 1.4, 4]);
    assert.deepEqual(rec.bonds, [B('area_attack'), B('phantasmoon_games'), B('stellaron_hunters')]);
    const garrison = built.data.garrisons[rec.garrisonIds[0]];
    assert.deepEqual(rec.garrisonIds, [count === 1 ? CRATE : `${CRATE}_elite`]);
    assert.deepEqual([garrison.eventType, garrison.bb.count], ['SERVER_PREP_START', count]);
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
      const own = files.chess[id];
      assert.ok(own.name && own.skill.name && own.skill.desc && own.trait.desc, `${lang} ${id}`);
      assert.match(files.garrisons[rec.garrisonIds[0]].desc, new RegExp(String(count)));
    }
  }
});

test('the basic attack deals 50% ATK with full splash and never picks a flyer', () => {
  const h = battle([place('b', 4)]);
  const u = h.unit('b');
  u.skill.gainSp(-99, 'talent');
  const near1 = h.spawn(WALL, { pos: [10, 5] });
  const near2 = h.spawn(WALL, { pos: [10, 6] });
  const far = h.spawn(WALL, { pos: [10, 7] });
  const hits = [];
  h.b.on('damageApplied', (c) => c.source === u && hits.push([c.target, c.hpRemoved]));
  h.runUntil(() => hits.length > 0, 3);
  h.run(0.2);
  assert.deepEqual(new Set(hits.map((x) => x[0])), new Set([near1, near2]));
  for (const [, n] of hits) near(n, 100, '50% ATK', 0.01);
  assert.ok(!hits.some((x) => x[0] === far));

  const air = battle([place('b', 4)]);
  const flyer = air.spawn(FLYER, { pos: [10, 5] });
  air.run(3);
  assert.equal(air.unit('b').skill.active, false);
  assert.equal(flyer.hp, flyer.s.maxHp);
});

test('20% Sanctuary is shared and strongest wins; healing taken is +20%', () => {
  for (const chessId of [N, E]) {
    const h = battle([place('b', 4, { chessId })]);
    const u = h.unit('b');
    const check = (v) => {
      near(u.s.physTakenMul, 1 - v, 'physical');
      near(u.s.artsTakenMul, 1 - v, 'arts');
    };
    check(0.2);
    h.run(2);
    check(0.2);
    const mods = (v) => ({ physTakenMul: 1 - v, artsTakenMul: 1 - v });
    h.b.applyStrongest(u, 'protect', { source: null, value: 0.4, mods, duration: 1 });
    h.run(0.5);
    check(0.4);
    h.run(0.6);
    check(0.2);
    hurt(h, u, 2000, { type: 'true' });
    const before = u.hp;
    h.b.heal({ source: u, target: u, amount: 500 });
    near(u.hp - before, 600, 'healing', 0.01);
    h.b.retreat(u);
    h.b.redeploy(u);
    check(0.2);
    near(u.s.healingTakenMul, 1.2, 'not stacked by a redeploy');
  }
});

test('hits taken charge the skill, which waits for an enemy in the expanded range', () => {
  const h = battle([place('b', 4)]);
  const u = h.unit('b');
  near(u.skill.spTotal, 10, 'initial SP');
  assert.equal(u.skill.spCost, 24);
  hurt(h, u, 10);
  near(u.skill.spTotal, 11, 'one SP per hit');
  h.run(2);
  near(u.skill.spTotal, 11, 'no SP over time');
  u.skill.gainSp(99, 'talent');
  h.spawn(WALL, { pos: [10, 7] });
  h.run(1);
  assert.equal(u.skill.active, false, 'three tiles away');
  h.spawn(WALL, { pos: [10, 6] });
  h.run(0.1);
  assert.equal(u.skill.active, true, 'two tiles away');
});

test('every second: 200 HP lost, 50% ATK to everyone in the expanded range, then DEF -30% for 0.8s', () => {
  for (const [chessId, dealt] of [
    [N, 100],
    [E, 125],
  ]) {
    const h = battle([place('b', 4, { chessId })]);
    const u = h.unit('b');
    const cells = [
      [10, 4],
      [10, 5],
      [10, 6],
      [9, 4],
      [9, 5],
      [11, 4],
      [11, 5],
      [12, 4],
    ];
    const inside = cells.map((pos) => h.spawn(WALL, { pos }));
    const flyer = h.spawn(FLYER, { pos: [10, 6] });
    const outside = [
      [10, 3],
      [10, 7],
      [9, 6],
      [12, 5],
    ].map((pos) => h.spawn(WALL, { pos }));
    const pulses = pulsesOf(h, u);
    cast(h, u);
    const hp = u.hp;
    h.run(0.9);
    assert.equal(pulses.length, 0);
    near(u.hp, hp, 'nothing before the first second');
    h.run(0.15);
    near(u.hp, hp - 200, 'HP loss ignores Sanctuary', 0.01);
    assert.deepEqual(new Set(pulses.map((x) => x[0])), new Set([...inside, flyer]));
    assert.equal(pulses.length, inside.length + 1);
    for (const [, n] of pulses) near(n, dealt, '50% ATK', 0.01);
    for (const foe of [...inside, flyer]) near(foe.findBuff('defDown').data.value, 0.3, 'DEF');
    for (const foe of outside) assert.ok(!foe.findBuff('defDown'));
    h.run(0.6);
    assert.ok(inside[0].findBuff('defDown'));
    h.run(0.25);
    assert.ok(!inside[0].findBuff('defDown'), 'gone after 0.8s');
    h.run(1.1);
    assert.equal(pulses.length, 3 * (inside.length + 1), 'one hit per second');
    assert.deepEqual(h.b.errors, []);
  }
});

test('DEF reduction lowers DEF by 30% and does not stack between two Blades', () => {
  const h = battle([place('a', 4), place('b', 6, { dir: 'LEFT' })]);
  const foe = h.spawn(WALL, { pos: [10, 5] });
  foe.base.def = 1000;
  h.b.addBuff(foe, { key: 'test:refresh', mods: { atkFlat: 0 } });
  near(foe.s.def, 1000, 'before');
  h.unit('b').skill.gainSp(99, 'talent');
  cast(h, h.unit('a'));
  assert.equal(h.unit('b').skill.active, true);
  h.run(1.05);
  near(foe.s.def, 700, 'DEF', 0.01);
  assert.equal(foe.buffs.filter((x) => x.key === 'defDown').length, 1);
});

test('the cast removes his debuffs and leaves everything else', () => {
  const h = battle([place('b', 4)]);
  const u = h.unit('b');
  const foe = h.spawn(WALL, { pos: [10, 6] });
  const gone = ['weaken', 'defDown', 'cold', 'disarm'];
  for (const key of gone) h.b.applyStatus(u, key, { source: foe, duration: 30, force: true });
  h.b.addBuff(u, { key: 'test:foe', source: foe, mods: { atkPct: -0.5 } });
  h.b.addBuff(u, { key: 'test:zone', duration: 30, mods: { aspd: -20 } });
  h.b.addBuff(u, { key: 'test:drawback', source: u, mods: { defPct: -0.1 } });
  h.b.addBuff(u, { key: 'test:good', duration: 30, mods: { atkPct: 0.1 } });
  h.b.applyStatus(u, 'resist', { source: u, duration: 30, value: 0.5 });
  for (const key of [...gone, 'test:foe', 'test:zone']) assert.ok(u.findBuff(key), key);
  cast(h, u);
  for (const key of [...gone, 'test:foe', 'test:zone']) assert.ok(!u.findBuff(key), key);
  for (const key of ['test:drawback', 'test:good', 'resist', 'protect', `${ID}:healing-taken`])
    assert.ok(u.findBuff(key), key);
  h.b.applyStatus(u, 'weaken', { source: foe, duration: 30 });
  h.run(1.1);
  assert.ok(u.findBuff('weaken'), 'only the cast cleanses');
});

test('a lethal hit or his own HP loss ends the skill at 50% HP, once per cast', () => {
  for (const how of ['phys', 'true', 'loss', 'own']) {
    const h = battle([place('b', 4)]);
    const u = h.unit('b');
    h.spawn(WALL, { pos: [10, 5] });
    const pulses = pulsesOf(h, u);
    cast(h, u);
    if (how === 'own') {
      u.hp = 150;
      h.run(1.05);
      assert.equal(pulses.length, 0, 'the loss came first');
    } else if (how === 'loss') h.b.dealHPLose({ source: null, target: u, amount: 1e6 });
    else hurt(h, u, 1e6, { type: how });
    assert.equal(u.alive, true, how);
    near(u.hp, 1750, how, 0.01);
    assert.equal(u.skill.active, false);
    const hp = u.hp;
    h.run(3);
    near(u.hp, hp, 'no more HP loss');
    u.skill.gainSp(99, 'talent');
    h.run(10.8);
    assert.equal(u.skill.active, false, '14s cooldown');
    h.run(0.5);
    assert.equal(u.skill.active, true);
    u.skill.stop();
    hurt(h, u, 1e6);
    assert.equal(u.alive, false, 'no rescue outside the skill');
    assert.deepEqual(h.b.errors, []);
  }
});

test('the skill lasts 40s with 40 pulses', () => {
  const h = battle([place('b', 4)]);
  const u = h.unit('b');
  h.spawn(WALL, { pos: [10, 6] });
  const pulses = pulsesOf(h, u);
  h.b.every(0.5, () => u.skill.active && (u.hp = u.s.maxHp));
  cast(h, u);
  h.run(39.9);
  assert.equal(u.skill.active, true);
  h.run(0.2);
  assert.equal(u.skill.active, false);
  assert.equal(pulses.length, 40);
});

test('retreat and redeploy restart the clock, and two players do not share a state', () => {
  const h = battle([], {
    players: ['p1', 'p2'].map((playerId, seat) => ({
      playerId,
      seat,
      units: [{ ...place(`b${seat}`, 4), row: 10 + seat }],
      bonds: {},
    })),
  });
  const [a, b] = [h.unit('b0'), h.unit('b1')];
  h.spawn(WALL, { pos: [a.tileR, 5] });
  cast(h, a);
  b.skill.stop();
  const hp = b.hp;
  h.run(0.8);
  h.b.retreat(a);
  h.run(1);
  assert.ok(h.b.redeploy(a));
  cast(h, a);
  const own = a.hp;
  h.run(0.8);
  near(a.hp, own, 'a full second after the new cast');
  h.run(0.3);
  near(a.hp, own - 200, 'first loss', 0.01);
  near(b.hp, hp, 'the other copy loses nothing');
  hurt(h, b, 1e6);
  assert.equal(b.alive, false, 'the rescue belongs to the active copy');
  assert.equal(a.alive, true);
  assert.deepEqual(h.b.errors, []);
});

test('prep start grants one or two basic items every round, on the board only', (t) => {
  for (const [id, count] of [
    [N, 1],
    [E, 2],
  ]) {
    const h = makeMatch({
      data: built.data,
      mode: 'solo',
      modeId: officialModeId(built.data.config, 'solo', 'NORMAL'),
      test: true,
      fake: true,
    }).start();
    t.after(() => h.m.dispose());
    h.toPrep(1, { band: h.m.gd.bandIds()[0] });
    const ps = h.ps('p_0');
    let granted = [];
    const acquire = ps.acquireItem;
    ps.acquireItem = function (item, ...rest) {
      granted.push(item);
      return acquire.call(this, item, ...rest);
    };
    const start = () => {
      granted = [];
      h.m.dispatch(ps, 'onPrepStart', { round: h.m.round });
      return granted.length;
    };
    const idle = start();
    give(h.m, ps, id, 'hand');
    assert.equal(granted.length, idle, 'nothing on acquisition');
    assert.equal(start(), idle, 'not from the bench');
    give(h.m, ps, id, 'board', legalTileFor(h.m, ps, id));
    for (let round = 0; round < 2; round++) {
      assert.equal(start(), idle + count);
      for (const item of granted) {
        const rec = h.m.gd.item(item);
        assert.deepEqual([rec.itemType, rec.tier, rec.isGolden], ['EQUIP', 1, false]);
      }
    }
    assert.deepEqual(h.logs.error, []);
  }
});

test('two copies stay inside the script budget through a five-minute battle', () => {
  const h = battle([place('a', 4), place('b', 5)], { timeLimit: 400, autoFinish: false });
  h.spawn(WALL, { pos: [10, 6], mods: { hpMul: 1e6 } });
  for (let i = 0; i < 300; i++) {
    for (const id of ['a', 'b']) {
      const u = h.unit(id);
      u.hp = u.s.maxHp;
      hurt(h, u, 1);
    }
    h.run(1);
  }
  assert.ok(h.unit('b').skill.activations >= 2);
  assert.deepEqual(h.b.errors, []);
});

test('the kit fights in the SES sandbox', async (t) => {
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
    battleId: 'mortenax-blade-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [{ playerId: 'p1', seat: 0, units: [{ ...place(1, 8), row: 9 }], bonds: {} }],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1234_dsubrl_2', count: 12, interval: 0.5, routeIndex: 0 }],
  });
  let casts = 0;
  let on = false;
  for (let i = 0; i < 60; i++) {
    const { snap } = await host.step(30);
    const now = snap.units.some((row) => row[7] & UF.SKILL);
    if (now && !on) casts++;
    on = now;
  }
  assert.ok(casts >= 1, 'he casts in the sandbox');
});
