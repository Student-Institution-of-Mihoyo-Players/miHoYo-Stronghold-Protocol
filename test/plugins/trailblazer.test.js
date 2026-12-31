import { after, test } from 'node:test';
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

import { enemyRec, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const CHESS_PREFIX = 'chess_x_hsr_trailblazer_one_';
const GARRISON_ID = 'garrison_x_hsr_trailblazer_layers';
const BOND_EXPRESS = 'bond_x_currency_protocol_express_rail';

const ELATION = 'bond_x_currency_protocol_elation';
after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-trailblazer-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  for (const id of ['currency-protocol', 'hsr-trailblazer']) {
    const src = path.join(ROOT, 'plugins', id);
    const dst = path.join(pluginsDir, id);
    fs.mkdirSync(dst, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(src, 'plugin.json'), 'utf8'));
    delete manifest.assets;
    manifest.permissions = (manifest.permissions || []).filter((p) => p !== 'assets.add');
    const files = new Set([
      ...(manifest.data ?? []),
      ...(manifest.operators ?? []),
      ...Object.values(manifest.i18n ?? {}),
      ...Object.values(manifest.entry ?? {}),
    ]);
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(dst, rel)), { recursive: true });
      fs.copyFileSync(path.join(src, rel), path.join(dst, rel));
    }
    fs.writeFileSync(path.join(dst, 'plugin.json'), JSON.stringify(manifest, null, 2));
    assert.equal(fs.existsSync(path.join(dst, 'assets')), false);
    if (manifest.class === 'script') {
      const packed = packPlugin(dst);
      assert.ok(packed.wrote, JSON.stringify(packed.build));
      pins[id] = nodeSha256(fs.readFileSync(path.join(dst, 'plugin.lock.json')));
    }
  }
  if (scriptMode === 'trusted') {
    fs.writeFileSync(
      path.join(pluginsDir, 'config.json'),
      JSON.stringify({ trusted: pins, classes: { script: true } }),
    );
  }
  const registry = createPluginRegistry(
    {
      publicDir: path.join(ROOT, 'public'),
      dataDir: path.join(ROOT, 'data'),
      packsDir: path.join(dir, 'packs'),
      pluginsDir,
    },
    { scriptMode, scriptHost: '127.0.0.1' },
  );
  const built = buildContentSet({ registry, ids: ['currency-protocol', 'hsr-trailblazer'] });
  assert.deepEqual(built.problems, []);
  return built;
}

function makeFetch(built) {
  const served = contentSetFiles(built);
  return async (url) => {
    const body = url.startsWith('/cs/')
      ? served.get(url.split('/').slice(3).join('/'))?.body
      : fs.readFileSync(path.join(ROOT, url.split('?')[0].replace(/^\//, '')));
    return { ok: !!body, arrayBuffer: async () => new Uint8Array(body).buffer };
  };
}
test('Trailblazer composes media-free with shared bonds, translates i18n, and executes in SES sandbox Worker', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  assert.equal(sandboxSet.data.bonds[BOND_EXPRESS]?.name, '开拓银轨');

  const en = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body);
  assert.match(en.files.garrisons[GARRISON_ID].desc, /10 per round/);
  for (const suffix of ['a', 'b']) {
    const rec = sandboxSet.data.chess[CHESS_PREFIX + suffix];
    assert.equal(rec.tier, 3);
    assert.equal(rec.stats.blockCnt, 3);
    assert.equal(rec.profession, null);
    assert.ok(rec.basicCombat);
    assert.deepEqual(rec.bonds, [BOND_EXPRESS, ELATION]);
    assert.equal(en.files.chess[CHESS_PREFIX + suffix].name, 'Trailblazer');
  }
  const loaded = await loadContentSet(sandboxSet.cs, { fetch: makeFetch(sandboxSet), retryDelays: [] });
  assert.equal(loaded.canSim, true);
  assert.equal(loaded.scripts.length, 1);

  const host = new WorkerSimHost({
    loadTimeoutMs: WORKER_LOAD_MS,
    workerFactory: () => {
      const worker = new Worker(new URL('../helpers/simWorkerNode.mjs', import.meta.url));
      const port = { postMessage: (m) => worker.postMessage(m), terminate: () => worker.terminate() };
      worker.on('message', (data) => port.onmessage?.({ data }));
      worker.on('error', (e) => port.onerror?.(e));
      return port;
    },
  });
  t.after(() => host.stop());
  await host.load(sandboxSet.cs, {
    cs: sandboxSet.cs,
    data: Object.fromEntries(loaded.values),
    bounds: loaded.bounds,
    scripts: loaded.scripts,
    hashInput: sandboxSet.index,
  });

  const spec = {
    v: 1,
    seed: 7,
    kind: 'normal',
    fieldId: 'n:p1',
    battleId: 'trailblazer-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 12,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [{ kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 12, col: 3, dir: 'RIGHT' }],
        bonds: {},
      },
    ],
    routes: [{ start: [12, 10], end: [12, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1007_slime', count: 1, routeIndex: 0, pos: [12, 5] }],
    enemyOverrides: { enemy_1007_slime: { stats: { maxHp: 100000, def: 0, moveSpeed: 0, atk: 0 } } },
  };
  await host.start(spec);

  const { snap } = await host.step(30);
  const row = snap.units.find((u) => Math.abs(u[1] - 3) < 0.2 && Math.abs(u[2] - 12) < 0.2);
  assert.ok(row && Math.abs(row[5] - 6) < 1e-6);
  const enemy = snap.units.find((u) => u[4] === 100000);
  assert.equal(enemy[1], 5);
  const afterCast = await host.step(285);
  const hit = afterCast.snap.units.find((u) => u[0] === enemy[0]);
  assert.equal(hit[1], 8);
  assert.equal(enemy[3] - hit[3], 430);
  assert.ok(afterCast.snap.units.find((u) => u[0] === row[0])[5] < 1);
});
async function setupField(t) {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));

  const dummy = 'enemy_trailblazer';
  const data = new DataSource(
    { enemies: { [dummy]: enemyRec({ key: dummy, hp: 200000, def: 0, res: 0, speed: 0, atk: 0 }) } },
    new DataSource(built.data),
  );
  return function field(active = true, form = 'a') {
    const h = makeBattle({
      data,
      units: [{ uid: 'tb', chessId: CHESS_PREFIX + form, row: 10, col: 4, dir: 'RIGHT' }],
      timeLimit: 100,
      flags: { layerGainsEnabled: true },
      bonds: { [BOND_EXPRESS]: { active: true, layers: 0 }, [ELATION]: { active, layers: 0 } },
    });
    h.step();
    t.after(() => assert.deepEqual(h.b.errors, []));
    return h;
  };
}

test('Aha repeats every 30 seconds from first contact, even with repeated hits', async (t) => {
  const field = await setupField(t);
  const h = field();
  const moments = [];
  h.b.on('hsr:ahaMoment', ({ ownerId, duration }) => moments.push([h.b.time, ownerId, duration]));
  h.runUntil((b) => b.time >= 29);
  const enemy = h.spawn('enemy_trailblazer', { pos: [10, 5] });
  const hit = () => h.b.forceAttack(h.unit('tb'), [enemy]);
  hit();
  h.step(31); // Process the tick at exactly 30s.
  assert.deepEqual(moments, []);
  hit();
  h.run(29);
  assert.deepEqual(moments, [[59, 'p1', 14]]);
  hit();
  h.run(30);
  assert.deepEqual(moments, [
    [59, 'p1', 14],
    [89, 'p1', 14.01],
  ]);
});

test('Aha Instant converts Trailblazer direct skill wave but not skill-applied DoT', async (t) => {
  const field = await setupField(t);
  const h = field();
  const u = h.unit('tb');
  const target = h.spawn('enemy_trailblazer', { pos: [10, 5] });
  h.b.emit('hsr:ahaMoment', { ownerId: u.ownerId });
  const hits = [];
  h.b.on('damageApplied', ({ dmg, amount }) => hits.push({ tags: dmg.tags, amount }));
  u.skill.gainSp(15);
  h.step(2);
  const wave = hits.find((hit) => hit.tags.includes('trailblazer_wave'));
  assert.ok(wave?.tags.includes('elation'));
  assert.ok(wave.amount >= 800);
  assert.equal(hits.filter((hit) => hit.tags.includes('trailblazer_impact')).length, 0, 'the listener came later');
  h.b.applyDot(target, { source: u, key: 'test:skill-dot', amount: 0.01, type: 'true', ticks: 1 });
  h.step(32);
  const dot = hits.find((hit) => hit.tags.includes('dot'));
  assert.ok(dot);
  assert.ok(!dot.tags.includes('elation'));
  assert.ok(dot.amount < 1);
});

test('Aha never triggers without contact', async (t) => {
  const field = await setupField(t);
  const h = field();
  const moments = [];
  h.b.on('hsr:ahaMoment', () => moments.push(h.b.time));
  h.run(91);
  assert.ok(h.b.time >= 91);
  assert.deepEqual(moments, []);
});

test('Wave, impact, splash and active bond layers', async (t) => {
  const field = await setupField(t);
  const dummy = 'enemy_trailblazer';
  const h = field(false),
    u = h.unit('tb');
  const spawn = (col, row = 10) => h.spawn(dummy, { pos: [row, col] });
  const a = spawn(5),
    b = spawn(5),
    c = spawn(7),
    d = spawn(8),
    e = spawn(6, 11);
  h.b.forceAttack(u, [a]);
  assert.equal(a.hp, 200000 - u.s.atk / 2);
  assert.equal(b.hp, a.hp);
  assert.equal(c.hp, 200000);
  const waveHits = [];
  h.b.on('damageApplied', ({ target, dmg }) => {
    if (dmg.tags.includes('trailblazer_wave')) waveHits.push(target.id);
  });
  u.skill.gainSp(15);
  h.step(2);
  assert.deepEqual(h.b.errors, []);
  assert.ok(u.skill.cooldownUntil - h.b.time > 4.8);
  for (const target of [a, b, c]) assert.ok(Math.abs(target.x - (target === c ? 10 : 8)) < 1e-5, target.x);
  assert.equal(c.hp, 200000 - u.s.atk);
  assert.deepEqual(waveHits.sort(), [a.id, b.id, c.id].sort());
  assert.equal(e.hp, 200000);
  const close = spawn(5);
  h.step();
  h.b.emit('hsr:trainImpact', { ownerId: u.ownerId, enemy: close });
  assert.equal(close.hp, 200000 - 400, '50% of the Elation base, independent of ATK');
  assert.ok(Math.abs(close.x - 6) < 1e-5);
  const own = spawn(4);
  h.step();
  const [ownHp, farHp] = [own.hp, d.hp];
  h.b.emit('hsr:trainImpact', { ownerId: u.ownerId, enemy: d });
  assert.equal(own.hp, ownHp, 'one departure answers once');
  h.b.emit('hsr:trainDeparture', { ownerId: u.ownerId });
  h.b.emit('hsr:trainImpact', { ownerId: 'other', enemy: d });
  assert.equal(own.hp, ownHp);
  h.b.emit('hsr:trainImpact', { ownerId: u.ownerId, enemy: d });
  assert.equal(own.hp, ownHp - 400, 'the whole skill range is hit wherever the train struck');
  assert.ok(Math.abs(own.x - 5) < 1e-5);
  h.step();
  h.b.emit('hsr:ahaMoment', { ownerId: u.ownerId });
  assert.equal(own.hp, ownHp - 800, 'Aha Instant triggers it too');
  assert.equal(d.hp, farHp);
  h.b.emit('hsr:trainDeparture', { ownerId: 'other' });
  const bonds = h.b.getPlayer(u.ownerId).bonds;
  assert.equal(bonds[BOND_EXPRESS].layers, 2, 'one own departure and one Aha Instant');
  for (let i = 0; i < 12; i++) h.b.emit(i % 2 ? 'hsr:trainDeparture' : 'hsr:ahaMoment', { ownerId: u.ownerId });
  assert.equal(bonds[BOND_EXPRESS].layers, 10);
  const elite = field(true, 'b');
  for (let i = 0; i < 12; i++) elite.b.emit('hsr:ahaMoment', { ownerId: elite.unit('tb').ownerId });
  assert.equal(elite.b.getPlayer(elite.unit('tb').ownerId).bonds[ELATION].layers, 20);
  assert.equal(bonds[ELATION].layers, 0);
  const timed = field(),
    hero = timed.unit('tb');
  const enemy = timed.spawn(dummy, { pos: [10, 5] });
  timed.b.forceAttack(hero, [enemy]);
  timed.step(905);
  const hits = [];
  timed.b.on('damageApplied', ({ dmg }) => hits.push(dmg.tags));
  timed.b.forceAttack(hero, [enemy]);
  assert.ok(hits.some((tags) => tags.includes('elation')));
  const quiet = field();
  quiet.step(905);
  assert.equal(quiet.b.getPlayer('p1').bonds[ELATION].layers, 0, 'no train without a Space Anchor');
  assert.deepEqual(timed.b.errors, []);
  for (const id of [BOND_EXPRESS, ELATION])
    assert.equal(timed.b.getPlayer(hero.ownerId).bonds[id].layers, 1, 'only Aha grants layers without an anchor');
});
