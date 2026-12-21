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

const chess = 'chess_x_hsr_hysilens_one_';
after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-hysilens-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  for (const id of ['currency-protocol', 'hsr-hysilens']) {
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
    ids: ['currency-protocol', 'hsr-hysilens'],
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

test('Hysilens loads in the sandbox with both shop forms and English skill text', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  const en = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  for (const suffix of ['a', 'b']) assert.equal(en.files.chess[chess + suffix].skill.name, 'Maelstrom Rhapsody');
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
    battleId: 'hysilens-sandbox',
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
test('acquisition grants one or two Alliance Coins', (t) => {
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
    assert.deepEqual(piece.bonds, [
      'bond_x_currency_protocol_chimera_garden',
      'bond_x_currency_protocol_damage_over_time',
    ]);
    // Two normal coins automatically merge into a golden one worth two Funds.
    const coins = () =>
      [...ps.hand, ...ps.temp].reduce(
        (sum, p) => sum + (p?.id === 'chess_item_1_03_e_b' ? 2 : p?.id === 'chess_item_1_03_e_a' ? 1 : 0),
        0,
      );
    const before = coins();
    assert.equal(h.m.handle('p_0', { t: 'g.test', cmd: 'chess', args: { id: piece.chessId } }).ok, true);
    assert.equal(coins(), before + amount);
  }
});
test('Hysilens reduces incoming damage once and rolls independent DoTs only during her Skill', async (t) => {
  const built = copyMediaFree(t);
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));
  for (const [suffix, atk] of [
    ['a', 280],
    ['b', 448],
  ]) {
    const duel = makeBattle({
      data: new DataSource(
        { enemies: { dummy: enemyRec({ key: 'dummy', hp: 100000, def: 0, res: 0, speed: 0, atk: 0 }) } },
        new DataSource(built.data),
      ),
      units: [{ uid: 1, chessId: chess + suffix, row: 10, col: 5 }],
      enemies: [{ key: 'dummy', pos: [10, 7] }],
      verbose: true,
    });
    duel.step();
    const op = duel.unit(1);
    assert.equal(op.profile.canHitFly, false);
    assert.ok(op.rangeKeySet.has(10 * 21 + 5));
    duel.run(1);
    assert.equal(100000 - duel.b.enemies[0].hp, atk);
    duel.b.enemies[0].motion = 'FLY';
    op.skill.setSpTotal(22);
    duel.run(2);
    assert.equal(op.skill.active, false);
    assert.equal(100000 - duel.b.enemies[0].hp, atk);
  }
  const h = makeBattle({
    data: new DataSource(
      { enemies: { dummy: enemyRec({ key: 'dummy', hp: 100000, def: 300, res: 20, speed: 0, atk: 0 }) } },
      new DataSource(built.data),
    ),
    units: [{ uid: 1, chessId: chess + 'a', row: 10, col: 5 }],
    enemies: [{ key: 'dummy', pos: [10, 7] }],
    captureNoisy: true,
    verbose: true,
  });
  h.step();
  const u = h.unit(1),
    e = h.b.enemies[0];
  const hit = () => h.b.dealDamage({ source: e, target: u, type: 'phys', amount: 310, canDodge: false });
  const dots = () => e.buffs.filter((b) => b.tags.includes('plugin:hsr-hysilens:maelstrom'));
  assert.equal(u.s.blockCnt, 2);
  assert.equal(hit(), 100);
  assert.equal(dots().length, 0);
  u.skill.sp = 22;
  h.run(0.2);
  assert.ok(u.skill.active);
  const roll = (value) => {
    const original = h.b.rng;
    try {
      h.b.rng = () => value;
      return hit();
    } finally {
      h.b.rng = original;
    }
  };
  const rng = h.b.rng;
  h.b.rng = () => 0;
  try {
    h.b.dealHPLose({ source: e, target: u, amount: 1 });
  } finally {
    h.b.rng = rng;
  }
  assert.equal(dots().length, 0);
  assert.equal(roll(0.5), 100);
  assert.equal(dots().length, 0);
  assert.equal(roll(0.49), 100);
  const start = h.b.time;
  const times = [];
  h.b.on('damaged', ({ dmg }) => {
    if (dmg.tags?.includes('plugin:hsr-hysilens:maelstrom')) times.push(h.b.time - start);
  });
  h.run(0.5);
  assert.equal(roll(0), 90);
  assert.equal(dots().length, 2);
  assert.equal(roll(0.8), 90);
  h.run(2.1);
  const pulses = h.hooks.damaged.filter((c) => c.dmg.tags?.includes('plugin:hsr-hysilens:maelstrom'));
  assert.ok(pulses.every((c) => c.dmg.type === 'arts'));
  assert.deepEqual(
    pulses.map((c) => c.amount),
    [112, 112, 112, 112],
  );
  assert.equal(dots().length, 0);
  assert.deepEqual(
    times.map((t) => Math.round(t * 100)),
    [100, 150, 200, 250],
  );
  assert.equal(roll(0.9), 100);
  h.run(8);
  assert.ok(!u.skill.active);
  assert.equal(roll(0), 100);
  assert.equal(dots().length, 0);
});
