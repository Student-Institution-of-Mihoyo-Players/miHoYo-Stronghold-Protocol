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

function copyMediaFree(t, scriptMode = 'trusted', extra = []) {
  const ids = ['currency-protocol', 'hsr-guinaifen', ...extra];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-guinaifen-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  for (const id of ids) {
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
    ids,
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

  await host.step(300);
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
test('basic attacks shred DEF and charged casts deal one hit with independent Arts ticks', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  const data = new DataSource(built.data);

  setGameData(built.data);
  t.after(() => setGameData(null));

  const arena = (bonds = {}, form = 'a') => {
    const h = makeBattle({
      data: new DataSource(
        { enemies: { dummy: enemyRec({ key: 'dummy', hp: 100000, def: 100, res: 0, speed: 0, atk: 0 }) } },
        data,
      ),
      bonds,
      units: [{ uid: 1, chessId: chess + form, row: 10, col: 5 }],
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
  const burn = 'plugin:hsr-guinaifen:firecracker:p1';
  const dots = (a) => a.hooks.damaged.filter((c) => c.dmg.tags?.includes('firecracker'));
  assert.deepEqual(
    [u.profile.splashRadius, u.profile.splashScale, u.s.atk, u.skill.spCost, u.skill.maxCharges, u.skill.kind],
    [1, 0.5, 265, 8, 3, 'charges'],
  );
  assert.ok(u.skill.sp < 0.04);
  h.run(0.6);
  assert.deepEqual(
    h.b.enemies.map((e) => e.hp),
    [99835, 99967.5, 100000],
  );
  assert.deepEqual(
    h.b.enemies.map((e) => e.s.def),
    [80, 80, 100],
  );
  assert.ok(h.b.enemies.every((e) => !e.findBuff(burn)));
  u.skill.setSpTotal(8);
  h.step();
  assert.deepEqual(
    h.b.enemies.map((e) => e.hp),
    [99650, 99967.5, 100000],
  );
  assert.deepEqual(
    h.b.enemies.map((e) => !!e.findBuff(burn)),
    [true, false, false],
  );
  const start = h.b.time;
  assert.equal(u.skill.charges, 0);
  assert.equal(u.skill.active, false);
  assert.equal(dots(h).length, 0);
  h.b.addBuff(u, { key: 'test:pause', duration: 5, flags: { disarm: true } });
  h.run(0.9);
  assert.equal(dots(h).length, 0);
  h.run(0.2);
  assert.equal(dots(h)[0].amount, 265);
  h.b.addBuff(u, { key: 'test:atk', duration: 2, mods: { atkFlat: 100 } });
  h.run(1);
  assert.equal(dots(h)[1].amount, 365);
  assert.ok(!h.b.enemies[0].findBuff(burn));
  assert.ok(h.b.time - start >= 2);
  const elite = arena({}, 'b');
  const op = elite.unit(1);
  assert.ok(op.rangeKeySet.has(10 * 21 + 5) && u.rangeKeySet.has(10 * 21 + 5));
  assert.equal(op.skill.maxCharges, 3);
  elite.run(7.8);
  assert.equal(dots(elite).length, 0);
  assert.ok(!elite.b.enemies[0].findBuff(burn));
  elite.run(0.5);
  assert.ok(elite.b.enemies[0].findBuff(burn));
  assert.equal(dots(elite).length, 0);
  const inherited = arena();
  const shooter = inherited.unit(1);
  const [first, other] = inherited.b.enemies;
  assert.equal(shooter.mem.basicTargetId, first.id);
  inherited.b.addBuff(other, { key: 'test:taunt', duration: 5, mods: { taunt: 10 } });
  shooter.skill.setSpTotal(8);
  inherited.step();
  assert.ok(first.findBuff(burn));
  assert.ok(!other.findBuff(burn));
  const repeated = arena();
  const sk = repeated.unit(1).skill;
  sk.setSpTotal(40);
  assert.equal(sk.charges, 3);
  const casts = [];
  repeated.b.on('skillStart', () => casts.push(repeated.b.time));
  repeated.run(1.9);
  assert.equal(sk.charges, 2);
  repeated.run(0.2);
  assert.equal(sk.charges, 1);
  repeated.run(4.2);
  assert.equal(sk.charges, 0);
  assert.equal(casts.length, 3);
  for (let i = 1; i < 3; i++) assert.ok(Math.abs(casts[i] - casts[i - 1] - 2) < 0.04);
  assert.equal(dots(repeated).length, 6);
  const team = arena({ bond_x_currency_protocol_damage_over_time: { active: true, count: 5, tier: 3, layers: 0 } });
  team.unit(1).skill.setSpTotal(16);
  team.step();
  const [main, splash, outside] = team.b.enemies;
  assert.deepEqual(
    [main, splash, outside].map((e) => e.s.dmgTakenMul),
    [1.02, 1, 1],
  );
  assert.equal(dots(team).length, 1);
  assert.ok(Math.abs(dots(team)[0].amount - 265 * 1.02) < 1e-7);
  team.run(2.2);
  assert.equal(main.buffs.filter((b) => b.key === burn).length, 2);
  assert.equal(main.s.dmgTakenMul, 1.04);
  assert.equal(dots(team).length, 5);
  team.run(2);
  assert.equal(main.s.dmgTakenMul, 1.02);
  team.run(2);
  assert.equal(main.s.dmgTakenMul, 1);
  assert.equal(dots(team).length, 11);
  assert.ok(dots(team).every((c) => c.dmg.type === 'arts'));
});

test('AoE ATK spreads Welt weightlessness and independently ticks Black Swan, Guinaifen, Hysilens and Natasha DoTs', async (t) => {
  const built = copyMediaFree(t, 'trusted', ['hsr-welt', 'hsr-black-swan', 'hsr-natasha', 'hsr-hysilens']);
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));
  const data = new DataSource(
    { enemies: { dummy: enemyRec({ key: 'dummy', hp: 100000, res: 0, speed: 0, atk: 0 }) } },
    new DataSource(built.data),
  );
  const welt = 'chess_x_hsr_welt_caster_a';
  const arena = (caster) => {
    const h = makeBattle({
      data,
      autoFinish: false,
      bonds: { bond_x_currency_protocol_area_attack: { active: true, tier: 3, count: 5, layers: 0 } },
      units: [
        { uid: 1, chessId: caster, row: 10, col: 5, dir: 'RIGHT' },
        ...(caster === welt ? [] : [{ uid: 2, chessId: welt, row: 10, col: 2, dir: 'RIGHT' }]),
      ],
      enemies: [{ key: 'dummy', pos: [10, 7] }],
    });
    h.step();
    const b = h.b,
      unit = h.unit(1),
      member = h.unit(caster === welt ? 1 : 2);
    const chance = b.rng.chance.bind(b.rng);
    b.rng.chance = (p) => p === 0.2 || chance(p);
    const hit = (target) => b.dealDamage({ source: member, target, amount: 20, type: 'arts', isAttack: true });
    return { h, b, unit, hit, first: b.enemies[0] };
  };
  {
    const { h, b, unit, hit } = arena(welt);
    const edge = h.spawn('dummy', { pos: [10, 8] });
    unit.skill.gainSp(20, 'talent');
    const key = 'welt:gravityWell';
    assert.ok(h.runUntil(() => edge.findBuff(key), 2));
    const outside = h.spawn('dummy', { pos: [10, 8] });
    assert.ok(!outside.findBuff(key));
    hit(edge);
    const copy = outside.findBuff(key);
    assert.equal(copy?.mods.massFlat, -1);
    assert.equal(copy.timeLeft, edge.findBuff(key).timeLeft);
    assert.equal(b.snapshot().blackHoles.length, 1);
    assert.deepEqual(b.errors, []);
  }
  const hysilens = 'chess_x_hsr_hysilens_one_a';
  for (const [caster, key, count] of [
    [hysilens, 'plugin:hsr-hysilens:maelstrom:p1', 2],
    ['chess_x_hsr_natasha_one_a', 'plugin:hsr-natasha:gift', 6],
    ['chess_x_hsr_black_swan_one_a', 'plugin:hsr-black-swan:arcana', 6],
    [chess + 'a', 'plugin:hsr-guinaifen:firecracker:p1', 2],
  ]) {
    const { h, b, unit, hit, first } = arena(caster);
    unit.skill.setSpTotal(unit.skill.spCost);
    if (caster === hysilens) {
      assert.ok(h.runUntil(() => unit.skill.active, 2));
      for (let i = 0; i < 24 && !first.findBuff(key); i++)
        b.dealDamage({ source: first, target: unit, type: 'phys', amount: 310, canDodge: false });
    }
    assert.ok(
      h.runUntil(() => first.findBuff(key), 2),
      key,
    );
    b.addBuff(unit, { key: 'test:pause', flags: { disarm: true }, duration: 10 });
    h.run(1.1);
    const second = h.spawn('dummy', { pos: [10, 8] });
    const original = first.findBuff(key);
    // Isolate the skill effect from any basic attack already in flight.
    for (const buff of first.buffs.slice()) if (buff.source === unit && buff !== original) b.removeBuff(first, buff);
    hit(first);
    const copy = second.findBuff(key);
    assert.ok(copy, key);
    assert.equal(copy.source, unit);
    assert.ok(Math.abs(copy.timeLeft - original.timeLeft) <= b.dt + 1e-8);
    const ticks = [];
    b.on('damageApplied', ({ credit, target, dmg, hpRemoved }) => {
      if (dmg.tags.includes('dot')) ticks.push([target.id, credit?.id, b.time, hpRemoved]);
    });
    h.run(count + 0.4);
    const paid = (target) => ticks.filter((row) => row[0] === target.id).map((row) => row.slice(1));
    assert.equal(paid(first).length, count - 1);
    assert.deepEqual(paid(second), paid(first));
    assert.ok(paid(second).every(([id]) => id === unit.id));
    assert.ok(!first.findBuff(key) && !second.findBuff(key));
    assert.deepEqual(b.errors, []);
  }
});
