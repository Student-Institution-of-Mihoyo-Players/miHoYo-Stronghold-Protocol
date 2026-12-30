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
import { makeMatch, give } from '../match/harness.js';

import { officialModeId } from '../../shared/versions.js';
const HEALING = 'bond_x_currency_protocol_healing';
const chess = 'chess_x_hsr_natasha_one_';
after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-natasha-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  for (const id of ['currency-protocol', 'hsr-natasha']) {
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
    ids: ['currency-protocol', 'hsr-natasha'],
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

test('Natasha loads in the sandbox with both shop forms and English skill text', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  const en = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  for (const suffix of ['a', 'b']) {
    assert.equal(en.files.chess[chess + suffix].skill.name, 'Gift of Rebirth');
    assert.match(en.files.chess[chess + suffix].skill.desc, /all enemies within the skill range/);
    assert.equal(sandboxSet.data.chess[chess + suffix].assets.spine, 'char_x_hsr_natasha_one');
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
    battleId: 'natasha-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 16,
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

  // A walking enemy enters from column 8 (outside the range) before the first natural cast.
  for (let i = 0; i < 14; i++) await host.step(30);
  const events = host.battle.drainEvents();
  assert.ok(events.some((e) => e[0] === 'skill' && e[2] === 1));
  const candy = events.find((e) => e[0] === 'fx' && e[4]?.skill === 'plugin:hsr-natasha:candy');
  assert.ok(candy && candy[2] > 5 && candy[2] < 6 && candy[3] === 9);
  assert.ok(events.some((e) => e[0] === 'status' && e[2] === 'plugin:hsr-natasha:gift'));
  const enemy = host.battle.snapshot().units.find((u) => u[0] !== 1);
  assert.ok(enemy[3] < enemy[4]);
  assert.ok(host.battle.fieldMeta().units.some((u) => u.defId === chess + 'a'));

  // The second wave spawns outside the grid after SP fills, then walks into range.
  await host.start({ ...spec, battleId: 'natasha-wait', spawns: [{ ...spec.spawns[0], time: 11 }] });
  for (let i = 0; i < 12; i++) await host.step(30);
  assert.equal(host.battle.snapshot().units[0][5], 30);
  assert.ok(!host.battle.drainEvents().some((e) => e[0] === 'skill' || e[4]?.skill === 'plugin:hsr-natasha:candy'));
  for (let i = 0; i < 3; i++) await host.step(30);
  const delayed = host.battle.drainEvents();
  assert.equal(delayed.filter((e) => e[0] === 'skill' && e[2] === 1).length, 1);
  assert.ok(delayed.some((e) => e[4]?.skill === 'plugin:hsr-natasha:candy'));
  assert.ok(host.battle.snapshot().units[0][5] < 30);
});
test('battle end grants one or two layers per surviving pair to the leading active bond', (t) => {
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
    assert.equal(piece.bonds.length, 3);
    for (const [cmd, args] of [
      ['bond', { id: HEALING, layers: 8, count: 5 }],
      ['bond', { id: piece.bonds[1], layers: 3, count: 3 }],
    ])
      assert.equal(h.m.handle('p_0', { t: 'g.test', cmd, args }).ok, true);
    give(h.m, ps, piece.chessId, 'board', [9, 4]);
    give(
      h.m,
      ps,
      Object.keys(set.data.chess).find((id) => set.data.chess[id].position === 'MELEE'),
      'board',
      [10, 4],
    );
    give(
      h.m,
      ps,
      Object.keys(set.data.chess).find((id) => set.data.chess[id].position === 'MELEE'),
      'board',
      [10, 5],
    );
    const before = ps.layers[HEALING] ?? 0;
    const other = ps.layers[piece.bonds[1]] ?? 0;
    h.m.prepDeadline();
    assert.equal(ps.layers[HEALING], before);
    const unitsEnd = [...ps.board.values()]
      .filter((p) => p.kind === 'chess')
      .map(({ uid }, i) => ({ uid, alive: i === 0 }));
    unitsEnd.push({ uid: -1, alive: true });
    h.m.dispatch(ps, 'onBattleResult', { result: { unitsEnd } });
    assert.equal(ps.layers[HEALING], before);
    unitsEnd[1].alive = true;
    h.m.dispatch(ps, 'onBattleResult', { result: { unitsEnd } });
    assert.equal(ps.layers[HEALING], before + amount);
    assert.equal(ps.layers[piece.bonds[1]] ?? 0, other);
  }
});
async function natashaData(t) {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  const data = new DataSource(built.data);

  setGameData(built.data);
  t.after(() => setGameData(null));
  return data;
}

test('both forms aim only for injured healable allies in range and automatically heal themselves', async (t) => {
  const data = await natashaData(t);
  for (const form of ['a', 'b']) {
    const h = makeBattle({
      data,
      units: [
        { uid: 1, chessId: chess + form, row: 10, col: 5 },
        { uid: 2, chessId: chess + 'a', row: 10, col: 6 },
        { uid: 3, chessId: chess + 'a', row: 10, col: 10 },
      ],
      verbose: true,
      autoFinish: false,
    });
    h.step();
    const u = h.unit(1);
    const ally = h.unit(2);
    const aim = () =>
      h
        .eventsOf('fx')
        .filter((e) => e[4]?.id === u.id && e[4].aimRange != null)
        .map((e) => e[4].aimRange);
    u.atkCd = ally.atkCd = h.unit(3).atkCd = 5;
    h.unit(3).hp -= 100;
    ally.hp -= 100;
    h.b.addBuff(ally, { key: 'test-no-heal', duration: 0.4, flags: { noHeal: true } });
    h.run(0.2);
    assert.deepEqual(aim(), []);
    h.run(0.4);
    assert.deepEqual(aim(), [true]);
    ally.hp = ally.s.maxHp;
    h.step(2);
    assert.deepEqual(aim(), [true, false]);
    u.skill.sp = 30;
    u.hp -= 100;
    h.step(2);
    assert.equal(aim().at(-1), true);
    u.atkCd = 0;
    h.run(2);
    assert.equal(u.hp, u.s.maxHp);
    assert.equal(u.skill.sp, 30);
    assert.equal(aim().at(-1), false);
    assert.ok(h.eventsOf('atk').some((e) => e[1] === u.id && e[2] === u.id));
  }
});

test('candy and DoT affect all enemies in range only, stacking the next heal', async (t) => {
  const data = await natashaData(t);
  const arena = () =>
    makeBattle({
      data: new DataSource(
        { enemies: { dummy: enemyRec({ key: 'dummy', hp: 100000, res: 0, speed: 0, atk: 0 }) } },
        data,
      ),
      units: [{ uid: 1, chessId: chess + 'a', row: 10, col: 5 }],
      enemies: [
        [10, 6],
        [10, 9],
        [10, 7],
      ].map((pos) => ({ key: 'dummy', pos })),
      verbose: true,
      autoFinish: false,
    });
  for (const reason of ['dead', 'redeployed', 'hidden']) {
    const check = arena();
    check.step();
    const medic = check.unit(1);
    medic.skill.setSpTotal(30);
    check.run(0.2);
    assert.ok(check.eventsOf('skill').some((e) => e[1] === medic.id && e[2]));
    if (reason === 'dead') medic.alive = false;
    if (reason === 'redeployed') medic.deploySeq++;
    if (reason === 'hidden') check.b.enemies[0].hidden = true;
    check.run(1.6);
    assert.ok(!check.b.enemies[0].findBuff('plugin:hsr-natasha:gift'));
    const candy = check.eventsOf('fx').filter((e) => e[4]?.skill === 'plugin:hsr-natasha:candy');
    assert.deepEqual(
      candy.map((e) => e[2]),
      reason === 'hidden' ? [7] : [],
    );
    if (reason === 'hidden')
      assert.ok(check.b.enemies[2].findBuff('plugin:hsr-natasha:gift').tags.includes('plugin:hsr-natasha'));
  }
  const h = arena();
  h.step();
  const u = h.unit(1);
  assert.equal(u.profile.dmgType, 'heal');
  assert.equal(u.skill.spCost, 30);
  u.skill.sp = 30;
  h.run(0.5);
  const hp = () => h.b.enemies.map((e) => e.hp);
  assert.deepEqual(hp(), [100000, 100000, 100000]);
  h.run(1.4);
  assert.deepEqual(hp(), [100000, 100000, 100000], 'no direct hit or immediate DoT tick');
  assert.equal(h.eventsOf('skill').filter((e) => e[1] === u.id && e[2]).length, 1);
  const candy = h.eventsOf('fx').filter((e) => e[4]?.skill === 'plugin:hsr-natasha:candy');
  assert.deepEqual(candy.map((e) => e[2]).sort(), [6, 7]);
  h.run(2);
  assert.deepEqual(hp(), [99320, 100000, 99320]);
  u.hp -= 600;
  const start = u.hp;
  h.b.forceAttack(u, [u]);
  assert.equal(u.hp - start, 306);
  h.b.forceAttack(u, [u]);
  assert.equal(u.hp - start, 476);
  h.run(3);
  assert.deepEqual(hp(), [98300, 100000, 98300]);
  h.run(2.5);
  assert.equal(hp()[0], 98300);
  u.hp -= 600;
  h.b.forceAttack(u, [u]);
  const before = u.hp;
  h.b.applyDot(h.b.enemies[1], { key: 'outside', source: u, type: 'arts', ticks: 1, atkRatio: 1 });
  h.b.addBuff(u, { key: 'pause', duration: 2, flags: { disarm: true } });
  h.run(1.1);
  h.b.forceAttack(u, [u]);
  assert.equal(u.hp - before, 170);
});

test('the skill reaches five tiles beyond the attack range, where DoT does not strengthen the next heal', async (t) => {
  const data = await natashaData(t);
  for (const [pos, reached] of [
    [[9, 3], true],
    [[10, 3], true],
    [[11, 3], true],
    [[12, 4], true],
    [[12, 3], false],
    [[10, 2], false],
  ]) {
    const h = makeBattle({
      data: new DataSource(
        { enemies: { dummy: enemyRec({ key: 'dummy', hp: 100000, res: 0, speed: 0, atk: 0 }) } },
        data,
      ),
      units: [{ uid: 1, chessId: chess + 'a', row: 10, col: 5 }],
      enemies: [{ key: 'dummy', pos }],
      verbose: true,
      autoFinish: false,
    });
    h.step();
    const u = h.unit(1);
    const enemy = h.b.enemies[0];
    assert.equal(h.b.enemiesInKeys(u.rangeKeys, u, { canHitFly: true }).length, 0, String(pos));
    u.skill.setSpTotal(30);
    h.run(3.2);
    assert.equal(
      h.eventsOf('skill').some((e) => e[1] === u.id && e[2]),
      reached,
      String(pos),
    );
    assert.equal(enemy.hp < 100000, reached, String(pos));
    u.hp -= 600;
    const before = u.hp;
    h.b.forceAttack(u, [u]);
    assert.equal(u.hp - before, 170, 'no bonus from an enemy outside the attack range');
    assert.deepEqual(h.b.errors, []);
  }
});
