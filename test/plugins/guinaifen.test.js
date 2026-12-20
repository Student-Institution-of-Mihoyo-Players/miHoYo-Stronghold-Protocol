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
import { makeMatch } from '../match/harness.js';

import { officialModeId } from '../../shared/versions.js';
import { FLEET } from '../../shared/starskiff.js';
const chess = 'chess_x_hsr_guinaifen_one_';
after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-guinaifen-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  for (const id of ['currency-protocol', 'hsr-guinaifen']) {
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
  const built = buildContentSet({
    registry,
    version: 'act3autochess@V3_1',
    ids: ['currency-protocol', 'hsr-guinaifen'],
  });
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

test('Guinaifen loads in the sandbox with both shop forms and English skill text', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  const en = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  for (const suffix of ['a', 'b']) assert.equal(en.files.chess[chess + suffix].skill.name, 'A Show for the House');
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
  t.mock.method(globalThis, 'fetch', async (url) => {
    const file = new URL(url);
    assert.ok(file.pathname.endsWith('/battle/operatorTraits.js'));
    return new Response(fs.readFileSync(file));
  });
  await host.load(sandboxSet.cs, {
    cs: sandboxSet.cs,
    data: Object.fromEntries(loaded.values),
    bounds: loaded.bounds,
    scripts: loaded.scripts,
    hashInput: sandboxSet.index,
  });
  const spec = {
    v: 1,
    seed: 1,
    kind: 'normal',
    fieldId: 'n:p1',
    battleId: 'guinaifen-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 8,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [{ kind: 'chess', uid: 1, chessId: chess + 'a', row: 9, col: 5 }],
        bonds: {},
      },
    ],
    routes: [{ start: [9, 8], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 }],
  };
  await host.start(spec);

  await host.step(120);
  assert.ok(host.battle.fieldMeta().units.some((u) => u.defId === chess + 'a'));
});
test('prep end grants one or two layers only to active native bonds', (t) => {
  const set = copyMediaFree(t);
  for (const [form, amount] of [
    ['a', 1],
    ['b', 2],
  ]) {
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
    const piece = set.data.chess[chess + form];
    assert.deepEqual(piece.bonds, [FLEET, 'bond_x_currency_protocol_damage_over_time']);
    for (const [cmd, args] of [
      ['chess', { id: piece.chessId }],
      ['bond', { id: FLEET, layers: 0, count: 3 }],
    ])
      assert.equal(h.m.handle('p_0', { t: 'g.test', cmd, args }).ok, true);
    const before = ps.layers[FLEET] ?? 0;
    const other = ps.layers[piece.bonds[1]] ?? 0;
    h.m.prepDeadline();
    assert.equal(ps.layers[FLEET], before + amount);
    assert.equal(ps.layers[piece.bonds[1]] ?? 0, other);
  }
});
test('all hits shred DEF, only main hits apply independently timed two-tick burns', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  const data = new DataSource(built.data);

  setGameData(built.data);
  t.after(() => setGameData(null));

  const arena = (bonds = {}) => {
    const h = makeBattle({
      data: new DataSource(
        { enemies: { dummy: enemyRec({ key: 'dummy', hp: 100000, def: 100, res: 0, speed: 0, atk: 0 }) } },
        data,
      ),
      bonds,
      units: [{ uid: 1, chessId: chess + 'a', row: 10, col: 5 }],
      enemies: [
        [10, 7],
        [10, 7],
        [10, 9],
      ].map((pos) => ({ key: 'dummy', pos })),
      captureNoisy: true,
      verbose: true,
    });
    h.step();
    return h;
  };
  const h = arena(),
    u = h.unit(1);
  assert.deepEqual(
    [u.profile.splashRadius, u.profile.splashScale, u.s.atk, u.skill.spCost, u.skill.duration, u.skill.kind],
    [1, 0.5, 230, 32, 10, 'duration'],
  );
  assert.ok(Math.abs(u.skill.sp - 16) < 0.04);
  const burn = 'plugin:hsr-guinaifen:firecracker:p1';
  const hp = () => h.b.enemies.map((e) => e.hp);
  u.skill.sp = 32;
  h.run(0.6);
  assert.ok(u.skill.active);
  assert.deepEqual(
    h.b.enemies.map((e) => !!e.findBuff(burn)),
    [true, false, false],
  );
  assert.deepEqual(hp(), [99870, 99985, 100000]);
  assert.deepEqual(
    h.b.enemies.map((e) => e.s.def),
    [80, 80, 100],
  );
  h.b.addBuff(u, { key: 'test:pause', duration: 5, flags: { disarm: true } });
  h.run(0.45);
  assert.deepEqual(hp(), [99870, 99985, 100000]);
  h.run(0.65);
  assert.deepEqual(hp(), [99640, 99985, 100000]);
  h.b.addBuff(u, { key: 'test:atk', duration: 2, mods: { atkFlat: 100 } });
  h.run(1);
  assert.deepEqual(hp(), [99310, 99985, 100000]);
  assert.ok(h.b.enemies.every((e) => !e.findBuff(burn)));
  h.run(1);
  assert.ok(h.b.enemies.every((e) => e.s.def === 100));
  const basic = arena();
  basic.run(0.6);
  assert.equal(basic.b.enemies[0].s.def, 80);
  assert.ok(!basic.b.enemies[0].findBuff(burn));
  const repeated = arena();
  const victim = repeated.b.enemies[0];
  const impacts = [],
    ticks = [];
  repeated.b.on('damaged', ({ target, dmg }) => {
    if (target !== victim) return;
    if (dmg.tags?.includes('firecracker')) ticks.push(repeated.b.time);
    else impacts.push(repeated.b.time);
  });
  repeated.unit(1).skill.sp = 32;
  repeated.run(1.9);
  assert.equal(victim.s.def, 80);
  assert.equal(victim.buffs.filter((b) => b.key === burn).length, 2);
  repeated.b.addBuff(repeated.unit(1), { key: 'test:pause', duration: 5, flags: { disarm: true } });
  const before = victim.hp;
  repeated.run(2);
  assert.equal(impacts.length, 2);
  const expected = impacts.flatMap((t) => [t + 1, t + 2]).sort((a, b) => a - b);
  assert.equal(ticks.length, 4);
  ticks.forEach((t, i) => assert.ok(Math.abs(t - expected[i]) < 1e-7, `tick at ${t}, expected ${expected[i]}`));
  assert.equal(victim.hp, before - 690);
  assert.ok(!victim.findBuff(burn));

  // Casting on unmarked enemies adds no DoT. Only the primary hit creates one type.
  const team = arena({ bond_x_currency_protocol_damage_over_time: { active: true, count: 5, tier: 3, layers: 0 } });
  const gui = team.unit(1);
  gui.skill.sp = 32;
  team.run(0.6);
  team.b.addBuff(gui, { key: 'test:pause', duration: 6, flags: { disarm: true } });
  const [main, splash, outside] = team.b.enemies;
  assert.deepEqual(
    [main, splash, outside].map((e) => e.s.dmgTakenMul),
    [1.04, 1, 1],
  );
  assert.equal(splash.s.def, 80);
  // A second cast detonates the existing Arts DoT without consuming a natural tick.
  team.b.emit('skillStart', { unit: gui, skill: gui.skill });
  const burst = team.hooks.damaged.filter((c) => c.dmg.tags?.includes('firecracker'));
  assert.equal(burst.length, 1);
  assert.equal(burst[0].dmg.type, 'arts');
  assert.ok(Math.abs(burst[0].amount - 230 * 0.5 * 1.04) < 1e-7);
  team.run(3);
  assert.ok(main.findBuff(burn));
  team.run(1);
  assert.ok(!main.findBuff(burn));

  assert.equal(main.s.dmgTakenMul, 1);
  const hits = team.hooks.damaged.filter((c) => c.dmg.tags?.includes('firecracker'));
  assert.equal(hits.length, 5);
  assert.ok(hits.every((c) => c.dmg.type === 'arts'));
});
