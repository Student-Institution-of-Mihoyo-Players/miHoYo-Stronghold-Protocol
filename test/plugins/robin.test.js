// Robin (知更鸟), composed without media.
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
const ROBIN = 'chess_x_hsr_robin_one_a';
const ELITE = 'chess_x_hsr_robin_one_b';
const TRAIT = 'garrison_x_hsr_robin_top_bond';
const GIRLS = B('girls_band');
const VOYAGER = B('stellar_travelers');
// Neutral vanilla operator, and a Girls Band member without a prep-end trait.
const ALLY = 'chess_char_1_01_a';
const SPARXIE = 'chess_x_hsr_sparxie_one_a';
const IDS = ['currency-protocol', 'hsr-robin', 'hsr-sparxie'];
const WALL = 'enemy_robin_wall';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, extraIds = [], version = undefined) {
  const ids = [...IDS, ...extraIds];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-hsr-robin-'));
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
    { enemies: { [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }) } },
    new DataSource(built.data),
  );
});

after(() => {
  setGameData(null);
  resetExtensions();
  for (const dir of temp) fs.rmSync(dir, { recursive: true, force: true });
});

const chessUnit = ([uid, chessId, row, col, dir = 'RIGHT']) => ({ kind: 'chess', uid, chessId, row, col, dir });

function battle(units, { partner = null, ...opts } = {}) {
  const players = [{ playerId: 'p1', seat: 0, units: units.map(chessUnit), bonds: {} }];
  if (partner) players.push({ playerId: 'p2', seat: 1, units: partner.map(chessUnit), bonds: {} });
  const h = makeBattle({ data, stage: flatStage(), players, ...opts });
  h.step(2);
  return h;
}

const cast = (h, robin) => {
  robin.skill.gainSp(99, 'talent');
  h.step(2);
  assert.equal(robin.skill.active, true, 'the skill runs');
};
const hit = (h, source, target, extra = { isAttack: true }) =>
  h.b.dealDamage({ source, target, type: 'phys', amount: 100, ...extra });
function extras(h) {
  const seen = [];
  h.b.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
    if (dmg.tags?.includes('additional')) seen.push({ source, target, dmg, amount: hpRemoved });
  });
  return seen;
}

test('both forms, bonds, trait records and every translation compose', () => {
  const range = [
    [-2, 0],
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [0, -1],
    [0, 0],
    [0, 1],
    [0, 2],
    [1, -1],
    [1, 0],
    [1, 1],
    [2, 0],
  ];
  for (const [id, atk, hp, def, trait, layer] of [
    [ROBIN, 330, 1150, 95, TRAIT, 2],
    [ELITE, 405, 1480, 120, TRAIT + '_elite', 4],
  ]) {
    const rec = built.data.chess[id];
    assert.equal(rec.tier, 2);
    assert.equal(rec.position, 'RANGED');
    assert.deepEqual(rec.bonds, [B('follow_up'), GIRLS]);
    const { stats } = rec;
    assert.deepEqual([stats.atk, stats.maxHp, stats.def, stats.bat, stats.blockCnt], [atk, hp, def, 1.7, 1]);
    assert.deepEqual(rec.rangeGrid, range);
    assert.deepEqual(rec.garrisonIds, [trait]);
    assert.equal(built.data.garrisons[trait].bb.layer, layer);
    assert.equal(built.data.garrisons[trait].eventType, 'SERVER_PREP_FIN');
    const names = { en: 'Robin', ja: 'ロビン', ko: '로빈', 'zh-TW': '知更鳥' };
    for (const [lang, name] of Object.entries(names)) {
      const { files } = JSON.parse(
        contentSetFiles(built)
          .get('i18n/' + lang + '.json')
          .body.toString('utf8'),
      );
      const own = files.chess[id];
      assert.equal(own.name, name);
      assert.ok(own.skill.name);
      assert.match(own.skill.desc, /10%.*20%/s);
      assert.match(own.trait.desc, /100%.*15/s);
      assert.match(files.garrisons[trait].desc, new RegExp(String(layer)));
    }
  }
});

test('basic attack and the ATK Speed aura, which copies do not stack', () => {
  const h = battle([
    ['r', ROBIN, 10, 5],
    ['r2', ELITE, 10, 4],
    ['in', ALLY, 9, 5],
    ['out', ALLY, 12, 9],
  ]);
  for (const id of ['r', 'r2', 'in']) assert.equal(h.unit(id).s.aspd, 115, id);
  assert.equal(h.unit('out').s.aspd, 100);
  const r = h.unit('r');
  const seen = [];
  h.b.on('damageApplied', ({ source, target, dmg, hpRemoved }) => source === r && seen.push([target, dmg, hpRemoved]));
  const wall = h.spawn(WALL, { pos: [10, 7] });
  h.spawn(WALL, { pos: [11, 6] });
  h.b.forceAttack(r, { target: wall });
  h.step(20);
  assert.ok(seen.length >= 1);
  assert.equal(seen[0][1].type, 'phys');
  near(seen[0][2], 330, 'basic attack', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('the aura follows movement, redeployment, death and retreat', () => {
  const h = battle([
    ['r', ROBIN, 10, 5],
    ['a', ALLY, 10, 7],
  ]);
  const [r, a] = [h.unit('r'), h.unit('a')];
  assert.equal(a.s.aspd, 115);
  h.b.relocate(a, 12, 9);
  h.step(9);
  assert.equal(a.s.aspd, 100, 'left the range');
  h.b.moveRedeploy(a, 9, 6);
  assert.equal(a.s.aspd, 115, 'entered by redeploying');
  h.b.moveRedeploy(r, 12, 3);
  assert.equal(a.s.aspd, 100, 'she moved away');
  h.b.moveRedeploy(r, 10, 5);
  assert.equal(a.s.aspd, 115);
  h.b.retreat(r);
  assert.equal(a.s.aspd, 100, 'retreat');
  h.b.redeploy(r);
  assert.equal(a.s.aspd, 115, 'redeploy');
  h.b.loseHp(r, 1e9);
  h.step();
  assert.equal(r.alive, false);
  assert.equal(a.s.aspd, 100, 'death');
  assert.deepEqual(h.b.errors, []);
});

test('the skill waits for an enemy, lasts 20s, stops her attacks and cools down for 10s', () => {
  const h = battle([['r', ROBIN, 10, 5]]);
  const r = h.unit('r');
  assert.deepEqual([r.skill.spCost, r.skill.maxCharges], [30, 1]);
  near(r.skill.sp, 10, 'initial SP', 0.2);
  r.skill.gainSp(99, 'talent');
  h.step(30);
  assert.equal(r.skill.active, false, 'no enemy in range');
  h.spawn(WALL, { pos: [10, 6] });
  h.runUntil(() => r.skill.active, 1);
  assert.equal(r.skill.active, true);
  near(r.s.atk, 363, 'her own ATK +10%');
  assert.equal(r.s.blockCnt, 0);
  const attacks = r.stats.attacks;
  h.step(30 * 19);
  assert.equal(r.skill.active, true);
  assert.equal(r.stats.attacks, attacks, 'no attack during the skill');
  h.step(45);
  assert.equal(r.skill.active, false);
  near(r.s.atk, 330, 'ATK ends with the skill');
  assert.equal(r.s.blockCnt, 1);
  assert.ok(r.stats.attacks > attacks, 'she attacks again');
  r.skill.gainSp(99, 'talent');
  h.step(30 * 8);
  assert.equal(r.skill.active, false, 'cooldown');
  h.step(30 * 2);
  assert.equal(r.skill.active, true);
  assert.deepEqual(h.b.errors, []);
});

test('a blocking Robin releases her enemies when the skill starts', () => {
  const h = battle([['r', ROBIN, 10, 5]]);
  const r = h.unit('r');
  const wall = h.spawn(WALL, { pos: [10, 5] });
  h.runUntil(() => wall.blockedBy === r, 2);
  assert.equal(wall.blockedBy, r);
  cast(h, r);
  assert.equal(wall.blockedBy, null);
  assert.equal(r.blocking.length, 0);
  h.step(30);
  assert.equal(wall.blockedBy, null);
  assert.deepEqual(h.b.errors, []);
});

test('covered characters add 20% of her ATK as True DMG once per attack damage instance', () => {
  const h = battle([
    ['r', ROBIN, 10, 5],
    ['in', ALLY, 9, 5],
    ['out', ALLY, 12, 9],
  ]);
  const [r, ally, out] = ['r', 'in', 'out'].map((id) => h.unit(id));
  const wall = h.spawn(WALL, { pos: [10, 6] });
  const seen = extras(h);
  h.b.addBuff(ally, { key: 'test:idle', flags: { disarm: true } });
  h.b.addBuff(out, { key: 'test:idle', flags: { disarm: true } });
  hit(h, ally, wall);
  assert.equal(seen.length, 0, 'not before the skill');
  const atk = ally.s.atk;
  cast(h, r);
  near(ally.s.atk, atk * 1.1, 'ATK +10%', 0.01);
  seen.length = 0;
  const before = r.stats.dmg;
  hit(h, ally, wall);
  assert.equal(seen.length, 1, 'does not trigger itself');
  near(seen[0].amount, 363 * 0.2, 'additional damage');
  near(r.stats.dmg - before, 72.6, 'credited to Robin');
  assert.equal(seen[0].source, r);
  assert.equal(seen[0].dmg.type, 'true');
  assert.ok(!seen[0].dmg.isAttack && !seen[0].dmg.isSkill);
  hit(h, ally, wall, { isSkill: true });
  hit(h, ally, wall, { isAttack: true });
  assert.equal(seen.length, 3, 'every instance');
  hit(h, ally, wall, { tags: ['dot'] });
  hit(h, ally, wall, { isSkill: true, tags: ['dot'] });
  hit(h, ally, wall, { isAttack: true, type: 'true' });
  hit(h, out, wall);
  hit(h, wall, ally);
  assert.equal(seen.length, 3, 'DoT, True DMG, outsiders and enemies add nothing');
  const weak = h.spawn(WALL, { pos: [10, 6], mods: {} });
  hit(h, ally, weak, { isAttack: true, amount: 2e6 });
  assert.equal(weak.alive, false);
  assert.equal(seen.length, 3, 'nothing on a dead target');
  h.b.retreat(r);
  near(ally.s.atk, atk, 'ATK ends when she leaves', 0.01);
  hit(h, ally, wall);
  assert.equal(seen.length, 3);
  h.b.redeploy(r);
  hit(h, ally, wall);
  assert.equal(seen.length, 3, 'the skill does not survive a redeploy');
  cast(h, r);
  hit(h, ally, wall);
  assert.equal(seen.length, 4);
  assert.deepEqual(h.b.errors, []);
});

test('copies of two players do not stack and the strongest covering Robin adds the damage', () => {
  const h = battle(
    [
      ['r', ROBIN, 10, 5],
      ['a', ALLY, 10, 6],
    ],
    { partner: [['e', ELITE, 9, 6]] },
  );
  const [r, a, e] = ['r', 'a', 'e'].map((id) => h.unit(id));
  h.b.addBuff(a, { key: 'test:idle', flags: { disarm: true } });
  const wall = h.spawn(WALL, { pos: [10, 7] });
  const seen = extras(h);
  const atk = a.s.atk;
  cast(h, r);
  cast(h, e);
  near(a.s.atk, atk * 1.1, 'ATK once', 0.01);
  assert.equal(a.s.aspd, 115);
  seen.length = 0;
  hit(h, a, wall);
  assert.deepEqual(
    seen.map((s) => s.source),
    [e],
  );
  near(seen[0].amount, 405 * 1.1 * 0.2, 'elite value', 0.01);
  h.b.retreat(e);
  hit(h, a, wall);
  assert.equal(seen[1].source, r, 'falls back to the other copy');
  near(a.s.atk, atk * 1.1, 'ATK stays', 0.01);
  const fresh = battle([['a', ALLY, 10, 6]]);
  assert.equal(fresh.unit('a').s.aspd, 100, 'nothing leaks into another battle');
  assert.deepEqual([...h.b.errors, ...fresh.b.errors], []);
});

test('a crowded 120s battle stays inside the script budget', () => {
  const h = battle(
    [
      ['r', ROBIN, 10, 5],
      ['e', ELITE, 10, 6],
      ...[9, 10, 11, 12].flatMap((row) => [
        [row + 'x', ALLY, row, 4],
        [row + 'y', ALLY, row, 7],
      ]),
    ],
    { timeLimit: 130 },
  );
  const walls = [5, 6, 7].map((col) => h.spawn(WALL, { pos: [11, col] }));
  for (let i = 0; i < 120; i++) {
    h.step(30);
    for (const wall of walls) for (let n = 0; n < 5; n++) hit(h, h.unit('9x'), wall, { isAttack: true, amount: 1 });
  }
  assert.ok(h.unit('r').skill.activations >= 2);
  assert.equal(h.unit('9x').s.aspd >= 115, true);
  assert.deepEqual(h.b.errors, []);
});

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
  const put = (id) => give(h.m, ps, id, 'board', legalTileFor(h.m, ps, id));
  const end = () => {
    const before = { ...ps.layers };
    const ev = { round: h.m.round, voyager: { uids: [] } };
    h.m.dispatch(ps, 'onPrepEnd', ev);
    const gain = {};
    for (const [id, n] of Object.entries(ps.layers)) if (n !== (before[id] ?? 0)) gain[id] = n - (before[id] ?? 0);
    return { gain, uids: ev.voyager.uids };
  };
  return { h, ps, put, end };
}

/** What Robin adds: the gains of a deadline minus the gains of the same deadline without her. */
const added = (now, idle) =>
  Object.fromEntries(
    Object.keys(now)
      .map((id) => [id, now[id] - (idle[id] ?? 0)])
      .filter(([, n]) => n !== 0),
  );

test('trait: the active bond with the most layers gains 2 or 4, from the board and the hand', (t) => {
  for (const [id, n] of [
    [ROBIN, 2],
    [ELITE, 4],
  ]) {
    const { h, ps, put, end } = prep(t, built);
    give(h.m, ps, id, 'hand');
    assert.deepEqual(end().gain, {}, 'no active bond');

    const other = prep(t, built);
    other.put(SPARXIE);
    assert.equal(other.ps.bonds[GIRLS].active, true);
    other.ps.layers[B('follow_up')] = 50;
    other.ps.recompute();
    assert.equal(!!other.ps.bonds[B('follow_up')]?.active, false);
    const idle = other.end().gain;
    // A full hand, so the overflow stays where it is.
    while (other.ps.hand.includes(null)) give(other.h.m, other.ps, ALLY, 'hand');
    give(other.h.m, other.ps, id, 'temp');
    assert.deepEqual(added(other.end().gain, idle), {}, 'the temporary bench does not trigger');
    other.ps.temp.fill(null);
    other.ps.hand[0] = null;
    give(other.h.m, other.ps, id, 'hand');
    assert.deepEqual(added(other.end().gain, idle), { [GIRLS]: n }, 'from the hand, inactive bonds ignored');

    ps.hand.fill(null);
    put(id);
    // The match itself adds the same layers to each bond of a deployed unit. Follow-Up is inactive with one member.
    const { gain } = end();
    assert.equal(gain[GIRLS] - gain[B('follow_up')], n, 'from the board');
  }
});

test('Galactic Voyager repeats the trait at three members, also from the hand', (t) => {
  const set = compose('trusted', ['hsr-aventurine', 'currency-roster-test'], 'act3autochess@V3_1');
  const { h, ps, put, end } = prep(t, set);
  const total = (gain) => Object.values(gain).reduce((sum, n) => sum + n, 0);
  // Two placeholders without a trait and Aventurine, who gives nothing while no funds were spent.
  put('chess_x_currency_roster_test_053_a');
  put('chess_x_currency_roster_test_055_a');
  put('chess_x_hsr_aventurine_one_a');
  ps.round.spent = 0;
  assert.equal(ps.bonds[VOYAGER].tier, 2);
  const idle = end().gain;
  give(h.m, ps, ROBIN, 'hand');
  const { uid } = ps.hand.find((p) => p?.id === ROBIN);
  const run = end();
  assert.equal(total(run.gain) - total(idle), 4, 'twice 2');
  assert.ok(run.uids.includes(uid));
});

test('Robin loads and casts in the SES sandbox', async (t) => {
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
    battleId: 'robin-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [
          ['r', ROBIN, 9, 8],
          ['e', ELITE, 9, 7],
        ].map((unit, i) => ({ ...chessUnit(unit), uid: i + 1 })),
        bonds: {},
      },
    ],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 40, interval: 1, routeIndex: 0 }],
  });
  const casts = new Set();
  for (let i = 0; i < 40; i++) {
    const { snap } = await host.step(30);
    for (const row of snap.units) if (row[7] & UF.SKILL) casts.add(row[0]);
  }
  assert.ok(casts.has(2), 'timed skills start in the sandbox');
});
