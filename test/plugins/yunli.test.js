// Yunli: parry, record, fatal guard, forward sweep, equipment trait. Composed without media.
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
import { makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const N = 'chess_x_hsr_yunli_one_a';
const E = 'chess_x_hsr_yunli_one_b';
const MYDEI = 'chess_x_hsr_mydei_one_a';
const GAIN = 'garrison_x_hsr_yunli_equipment';
const BLOCK = 'garrison_x_hsr_yunli_block';
const IDS = ['currency-protocol', 'hsr-yunli', 'hsr-mydei'];
const WALL = 'enemy_yunli_wall';
const FLYER = 'enemy_yunli_flyer';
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

/** Fill the bar; the next hit starts the parry. */
function parry(h, y) {
  y.skill.gainSp(99, 'talent');
  assert.equal(y.skill.active, false, 'a full bar waits for a hit');
  hurt(h, y, 1);
  assert.equal(y.skill.active, true);
}

/** [target, type, amount] of everything she deals. */
function hitsOf(h, y) {
  const seen = [];
  h.b.on('damageApplied', (c) => c.source === y && seen.push([c.target, c.dmg.type, c.hpRemoved, !!c.dmg.isSkill]));
  return seen;
}

test('both forms compose with the archive numbers, bonds, traits and every language', () => {
  for (const [id, hp, atk, def, count] of [
    [N, 2800, 350, 400, 1],
    [E, 3550, 440, 500, 2],
  ]) {
    const rec = built.data.chess[id];
    assert.deepEqual(
      [rec.tier, rec.position, rec.dmgType, rec.attackKind, rec.rangeGrid],
      [2, 'MELEE', 'phys', 'melee', [[0, 0]]],
    );
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.blockCnt, s.tauntLevel], [hp, atk, def, 1.1, 2, 1]);
    assert.deepEqual(rec.bonds, [B('guard'), B('xianzhou_fleet')]);
    assert.equal(rec.garrisonIds.length, 2);
    assert.equal(built.data.garrisons[rec.garrisonIds[0]].bb.count, count);
    assert.equal(rec.garrisonIds[1], BLOCK);
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
      const own = files.chess[id];
      assert.ok(own.name && own.skill.name && own.skill.desc && own.trait.desc, `${lang} ${id}`);
      for (const gid of rec.garrisonIds) assert.ok(files.garrisons[gid].desc, `${lang} ${gid}`);
      assert.match(files.garrisons[rec.garrisonIds[0]].desc, new RegExp(String(count)));
    }
  }
});

test('her taunt level is higher than that of a normal character', () => {
  const h = battle([place('y', 4), place('m', 5, { chessId: MYDEI })]);
  assert.ok(h.unit('y').s.taunt > h.unit('m').s.taunt);
});

test('the parry stops attacks, grants 30% Sanctuary and answers with 100% ATK plus half the damage taken', () => {
  const h = battle([place('y', 4)]);
  const y = h.unit('y');
  near(y.skill.spTotal, 10, 'initial SP');
  const [own, front, far, beyond, side, back] = [
    [10, 4],
    [10, 5],
    [10, 7],
    [10, 8],
    [11, 5],
    [10, 3],
  ].map((pos) => h.spawn(WALL, { pos }));
  const flyer = h.spawn(FLYER, { pos: [10, 6] });
  h.step();
  hurt(h, y, 10);
  near(y.skill.spTotal, 11, 'one SP per hit');
  parry(h, y);
  near(y.s.physTakenMul, 0.7, 'Sanctuary');
  near(y.s.artsTakenMul, 0.7, 'Sanctuary');
  const hits = hitsOf(h, y);
  hurt(h, y, 1000);
  const taken = y.stats.taken - 11;
  assert.ok(taken > 0);
  hurt(h, y, 300, { type: 'true' });
  h.run(4.5);
  assert.equal(y.skill.active, true);
  near(y.s.physTakenMul, 0.7, 'Sanctuary is held');
  assert.equal(hits.length, 0, 'no attacks while parrying');
  h.runUntil(() => !y.skill.active, 1);
  for (const target of [own, front, far]) {
    // Basic attacks resume in the same tick, after the sweep.
    const got = hits.filter((x) => x[0] === target);
    assert.deepEqual(
      got.slice(0, 2).map((x) => [x[1], x[3]]),
      [
        ['phys', true],
        ['true', false],
      ],
    );
    near(got[0][2], 350, 'sweep', 0.01);
    near(got[1][2], taken / 2, 'recorded damage', 0.01);
    assert.ok(target.s.flags.stun);
  }
  for (const target of [beyond, side, back, flyer]) assert.ok(!hits.some((x) => x[0] === target));
  assert.deepEqual([y.tileR, y.tileC], [10, 4], 'she stays');
  h.run(0.5);
  near(y.s.physTakenMul, 1, 'Sanctuary ends');
  assert.ok(front.s.flags.stun);
  h.run(0.6);
  assert.ok(!front.s.flags.stun, 'one second of Stun');
  // 5s cooldown, then a fresh record.
  y.skill.gainSp(99, 'talent');
  hurt(h, y, 1);
  assert.equal(y.skill.active, false, 'cooldown');
  h.run(4.5);
  hurt(h, y, 1);
  assert.equal(y.skill.active, true);
  hits.length = 0;
  h.run(5.1);
  assert.ok(!hits.some((x) => x[1] === 'true'), 'the record was cleared');
  assert.deepEqual(h.b.errors, []);
});

test('the sword follows the deployed facing', () => {
  const h = battle([place('y', 6, { dir: 'LEFT' })]);
  const y = h.unit('y');
  const left = h.spawn(WALL, { pos: [10, 3] });
  const right = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  parry(h, y);
  const hits = hitsOf(h, y);
  y.skill.stop();
  assert.ok(hits.some((x) => x[0] === left));
  assert.ok(!hits.some((x) => x[0] === right));
});

test('true damage of the sweep ignores vulnerability', () => {
  const h = battle([place('y', 4)]);
  const y = h.unit('y');
  const foe = h.spawn(WALL, { pos: [10, 6] });
  h.step();
  parry(h, y);
  const before = y.stats.taken;
  hurt(h, y, 800);
  const record = (y.stats.taken - before) / 2;
  h.b.addBuff(foe, { key: 'test:vuln', mods: { dmgTakenMul: 2 } });
  const hits = hitsOf(h, y);
  y.skill.stop();
  near(hits[0][2], 700, 'attack damage is amplified', 0.01);
  near(hits[1][2], record, 'true damage is not', 0.01);
});

test('fatal damage is prevented once per parry, even true damage, and triggers the sweep', () => {
  for (const type of ['phys', 'true']) {
    const h = battle([place('y', 4)]);
    const y = h.unit('y');
    const foe = h.spawn(WALL, { pos: [10, 5] });
    h.step();
    parry(h, y);
    hurt(h, y, 1000);
    const hp = y.hp;
    const record = (y.s.maxHp - 1 - hp) / 2;
    const hits = hitsOf(h, y);
    hurt(h, y, 1e5, { type });
    assert.equal(y.alive, true);
    assert.equal(y.skill.active, false, 'the skill ends early');
    near(y.hp, hp, 'the hit takes nothing');
    assert.deepEqual(
      hits.map((x) => x[0]),
      [foe, foe],
    );
    near(hits[1][2], record, 'only earlier damage is recorded', 0.01);
    hurt(h, y, 1e5);
    h.run(0.9);
    hurt(h, y, 1e5);
    near(y.hp, hp, 'invincible for a second');
    h.run(0.2);
    hurt(h, y, 1e5);
    assert.equal(y.alive, false, 'no guard outside the skill');
    assert.equal(hits.length, 2);
    assert.deepEqual(h.b.errors, []);
  }
});

test('retreating never sweeps and a redeploy starts with an empty record', () => {
  const h = battle([place('y', 4)]);
  const y = h.unit('y');
  h.spawn(WALL, { pos: [10, 5] });
  h.step();
  parry(h, y);
  hurt(h, y, 1000);
  const hits = hitsOf(h, y);
  h.b.retreat(y);
  h.run(1);
  assert.equal(hits.length, 0);
  assert.ok(h.b.redeploy(y));
  parry(h, y);
  y.skill.stop();
  assert.deepEqual(
    hits.map((x) => x[1]),
    ['phys'],
  );
  assert.deepEqual(h.b.errors, []);
});

test('two players keep separate records', () => {
  const h = battle([], {
    players: ['p1', 'p2'].map((playerId, seat) => ({
      playerId,
      seat,
      units: [{ ...place(`y${seat}`, 4), row: 10 + seat }],
      bonds: {},
    })),
  });
  const [a, b] = [h.unit('y0'), h.unit('y1')];
  h.spawn(WALL, { pos: [b.tileR, b.tileC] });
  h.step();
  parry(h, a);
  parry(h, b);
  hurt(h, a, 1000);
  const hits = hitsOf(h, b);
  b.skill.stop();
  assert.deepEqual(
    hits.map((x) => x[1]),
    ['phys'],
  );
  assert.equal(a.skill.active, true);
});

test('each held item adds one Block, also after a redeploy', () => {
  const items = Object.values(built.data.items)
    .filter((i) => i.itemType === 'EQUIP' && i.tier === 1 && !i.isGolden)
    .map((i) => i.itemId ?? i.id ?? i.chessId)
    .slice(0, 2);
  assert.equal(items.filter(Boolean).length, 2);
  for (const chessId of [N, E])
    for (const n of [0, 1, 2]) {
      const h = battle([place('y', 4, { chessId, items: items.slice(0, n) })]);
      const y = h.unit('y');
      const added = () => y.buffs.find((x) => x.key === 'plugin:hsr-yunli:equipment-block')?.mods.blockCnt ?? 0;
      assert.equal(added(), n);
      assert.ok(y.s.blockCnt >= 2 + n);
      h.b.retreat(y);
      h.b.redeploy(y);
      assert.equal(added(), n);
    }
});

test('acquiring her grants one or two basic items and Mydei repeats it', (t) => {
  const run = (chessId, mydei) => {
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
    if (mydei) assert.ok(ps.acquireChess(MYDEI, { fromPool: false }));
    const granted = [];
    const acquire = ps.acquireItem;
    ps.acquireItem = function (id, ...rest) {
      granted.push(id);
      return acquire.call(this, id, ...rest);
    };
    assert.ok(ps.acquireChess(chessId, { fromPool: false }));
    for (const id of granted) {
      const rec = h.m.gd.item(id);
      assert.deepEqual([rec.itemType, rec.tier, rec.isGolden], ['EQUIP', 1, false]);
    }
    assert.deepEqual(h.logs.error, []);
    return granted.length;
  };
  assert.equal(built.data.garrisons[GAIN].eventType, 'SERVER_GAIN');
  assert.equal(run(N, false), 1);
  assert.equal(run(E, false), 2);
  assert.equal(run(N, true), 2);
  assert.equal(run(E, true), 4);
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
    battleId: 'yunli-sandbox',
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
  assert.ok(casts >= 1, 'hits start the parry in the sandbox');
});
