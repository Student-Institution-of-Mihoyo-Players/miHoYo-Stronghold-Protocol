// Jingliu: neighbour drain, Max HP skill, Cold into Freeze, extra casts, layer trait. Composed without media.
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
const N = 'chess_x_hsr_jingliu_one_a';
const E = 'chess_x_hsr_jingliu_one_b';
const COMBO = B('combo');
const QUINTET = B('high_cloud_quintet');
const TRAIT = 'garrison_x_hsr_jingliu_quintet_hp';
const HP_KEY = 'plugin:hsr-jingliu:quintet-hp';
const BLADE = 'chess_x_hsr_blade_one_a';
const AGLAEA = 'chess_x_hsr_aglaea_one_a';
const IDS = ['currency-protocol', 'hsr-jingliu', 'hsr-blade', 'hsr-aglaea'];
const WALL = 'enemy_jingliu_wall';
const FLYER = 'enemy_jingliu_flyer';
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

function battle(units, bonds = {}, opts = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [{ playerId: 'p1', seat: 0, units, bonds }],
    timeLimit: 300,
    ...opts,
  });
  h.step();
  return h;
}

const hurt = (h, target, amount, extra = {}) =>
  h.b.dealDamage({ source: null, target, type: 'phys', amount, calculation: 'resolved', ...extra });

const layered = (layers, extra = {}) => ({ [QUINTET]: { active: false, tier: 0, count: 1, layers, ...extra } });
const fill = (u) => u.skill.gainSp(99, 'talent');

/** HP removed by her skill hits, per target. */
function skillHits(h, j) {
  const seen = [];
  h.b.on('damageApplied', (c) => c.source === j && c.dmg.isSkill && seen.push([c.target, c.dmg.type, c.hpRemoved]));
  return seen;
}

test('both forms compose with the archive numbers, bonds, traits and every language', () => {
  for (const [id, hp, atk, def, trait, n] of [
    [N, 2300, 440, 230, TRAIT, 3],
    [E, 2898, 554, 290, `${TRAIT}_elite`, 2],
  ]) {
    const rec = built.data.chess[id];
    assert.deepEqual([rec.tier, rec.position, rec.dmgType, rec.attackKind], [3, 'MELEE', 'phys', 'melee']);
    assert.deepEqual(
      [...rec.rangeGrid].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
      [
        [-1, 1],
        [-1, 2],
        [0, 0],
        [0, 1],
        [0, 2],
        [1, 1],
        [1, 2],
      ],
    );
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.blockCnt], [hp, atk, def, 1.4, 3]);
    assert.deepEqual(rec.bonds, [COMBO, QUINTET]);
    assert.deepEqual(rec.garrisonIds, [trait]);
    assert.equal(built.data.garrisons[trait].eventType, 'IN_BATTLE');
    assert.match(built.data.garrisons[trait].desc, new RegExp(`叠加${n}层`));
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
      const own = files.chess[id];
      assert.ok(own.name && own.skill.name && own.skill.desc && own.trait.desc, `${lang} ${id}`);
      assert.match(files.garrisons[trait].desc, new RegExp(String(n)));
    }
  }
});

test('below full HP she drains 1% current HP per second from the four adjacent characters only', () => {
  const h = battle([
    place('j', 4),
    place('right', 5, { chessId: AGLAEA }),
    place('left', 3, { chessId: BLADE }),
    place('up', 4, { row: 11, chessId: BLADE }),
    place('down', 4, { row: 9, chessId: BLADE }),
    place('diagonal', 5, { row: 11, chessId: BLADE }),
  ]);
  const j = h.unit('j');
  const near4 = ['right', 'left', 'up', 'down'].map((id) => h.unit(id));
  const diagonal = h.unit('diagonal');
  const losses = [];
  h.b.on('hpChanged', (c) => c.kind === 'hpLoss' && losses.push([c.target, -c.delta, c.source]));
  h.run(2.5);
  assert.equal(losses.length, 0, 'full HP drains nothing');
  hurt(h, j, 1000);
  hurt(h, near4[1], 1200);
  const hpBefore = j.hp;
  const expected = near4.map((u) => u.hp * 0.01);
  const sp = near4.map((u) => u.skill.spTotal);
  h.runUntil(() => losses.length > 0, 1.1);
  assert.deepEqual(new Set(losses.map((x) => x[0])), new Set(near4));
  for (const [i, u] of near4.entries()) near(losses.find((x) => x[0] === u)[1], expected[i], `neighbour ${i}`, 1e-3);
  near(
    j.hp - hpBefore,
    expected.reduce((a, b) => a + b),
    'healed by the total',
    1e-3,
  );
  assert.equal(near4[1].skill.spTotal, sp[1], 'an HP loss is no hit');
  assert.equal(diagonal.hp, diagonal.s.maxHp);
  const n = losses.length;
  h.run(3);
  assert.equal(losses.length, n + 12, 'once per second each');
  j.hp = j.s.maxHp;
  const full = losses.length;
  h.run(2);
  assert.equal(losses.length, full, 'stops at full HP');
  assert.deepEqual(h.b.errors, []);
});

test('the drain ignores shields, never kills and stops while she is off the field', () => {
  const h = battle([place('j', 4), place('b', 5, { chessId: BLADE })]);
  const [j, b] = [h.unit('j'), h.unit('b')];
  hurt(h, j, 2000);
  h.b.addBuff(b, { key: 'test:shield', shield: 5000 });
  b.hp = 1;
  h.run(3.2);
  assert.equal(b.alive, true);
  assert.ok(b.hp < 1 && b.hp > 0.96);
  h.b.retreat(j);
  const hp = b.hp;
  h.run(2);
  assert.equal(b.hp, hp);
  assert.ok(h.b.redeploy(j));
  h.b.dealHPLose({ source: null, target: j, amount: j.s.maxHp / 2 });
  h.run(1.1);
  assert.ok(b.hp < hp, 'one timer continues after a redeploy');
  near(b.hp, hp * 0.99, 'a single drain', hp * 1e-3);
  h.b.kill(j, null);
  const last = b.hp;
  h.run(2);
  assert.equal(b.hp, last);
  assert.deepEqual(h.b.errors, []);
});

test('summons are not drained', () => {
  const h = battle([place('j', 4)]);
  const j = h.unit('j');
  const token = Object.keys(built.data.tokens).find((id) => id.includes('hsr_aglaea'));
  const t = h.b.spawnToken(j, token, 10, 5, {});
  assert.ok(t?.deployed);
  hurt(h, j, 1500);
  const [hp, own] = [t.hp, j.hp];
  h.run(2.1);
  assert.equal(t.hp, hp);
  assert.equal(j.hp, own);
});

test('the skill deals 50% of her Max HP in range, whatever her ATK, and chills for 3s', () => {
  for (const [chessId, damage] of [
    [N, 1150],
    [E, 1449],
  ]) {
    const h = battle([place('j', 4, { chessId })]);
    const j = h.unit('j');
    h.b.addBuff(j, { key: 'test:atk', mods: { atkPct: 1 } });
    near(j.skill.spTotal, 4, 'initial SP');
    const inside = [
      [10, 4],
      [10, 5],
      [10, 6],
      [9, 5],
      [11, 6],
    ].map((pos) => h.spawn(WALL, { pos }));
    const outside = [
      [10, 7],
      [9, 4],
      [10, 3],
    ].map((pos) => h.spawn(WALL, { pos }));
    const flyer = h.spawn(FLYER, { pos: [10, 5] });
    h.step();
    const sp = j.skill.spTotal;
    hurt(h, j, 100);
    near(j.skill.spTotal, sp + 1, 'one SP per hit');
    const hits = skillHits(h, j);
    fill(j);
    h.runUntil(() => hits.length > 0, 1);
    assert.deepEqual(new Set(hits.map((x) => x[0])), new Set(inside));
    for (const [, type, amount] of hits) {
      assert.equal(type, 'phys');
      near(amount, damage, 'half of her Max HP', 0.01);
    }
    for (const e of [...outside, flyer]) assert.ok(!e.findBuff('cold'));
    for (const e of inside) assert.ok(e.findBuff('cold'));
    h.run(2.8);
    assert.ok(inside[1].findBuff('cold'));
    h.run(0.4);
    assert.ok(!inside[1].findBuff('cold'));
    // 6s cooldown.
    hits.length = 0;
    fill(j);
    h.run(2.5);
    assert.equal(hits.length, 0);
    h.run(0.6);
    assert.equal(hits.length, inside.length);
    assert.deepEqual(h.b.errors, []);
  }
});

test('a full bar waits for a ground enemy', () => {
  const h = battle([place('j', 4)]);
  const j = h.unit('j');
  h.spawn(FLYER, { pos: [10, 5] });
  fill(j);
  h.run(1);
  assert.equal(j.skill.activations, 0);
  h.spawn(WALL, { pos: [10, 6] });
  h.run(0.2);
  assert.equal(j.skill.activations, 1);
});

test('a second cast within the Cold freezes', () => {
  const h = battle([place('j', 4)]);
  const j = h.unit('j');
  const foe = h.spawn(WALL, { pos: [10, 5] });
  h.step();
  assert.ok(j.skill.activate('test', { extra: true }));
  assert.ok(foe.findBuff('cold') && !foe.s.flags.freeze);
  h.run(1);
  assert.ok(j.skill.activate('test', { extra: true }));
  assert.ok(foe.s.flags.freeze && !foe.findBuff('cold'));
  h.run(2.8);
  assert.ok(foe.s.flags.freeze);
  h.run(0.4);
  assert.ok(!foe.s.flags.freeze);
});

test('Combo repeats her cast at once: the repeat freezes and is free', () => {
  // 80 layers make the first roll certain.
  const h = battle([place('j', 4)], { [COMBO]: { active: true, tier: 1, count: 2, layers: 80 } });
  const j = h.unit('j');
  const foe = h.spawn(WALL, { pos: [10, 5] });
  const casts = [];
  h.b.on('skillStart', (c) => c.unit === j && casts.push(c.reason));
  const spent = [];
  h.b.on('spLoss', (c) => c.unit === j && spent.push(c.amount));
  fill(j);
  h.runUntil(() => casts.length > 1, 1);
  assert.equal(casts[1], 'combo');
  assert.deepEqual(spent, [24]);
  assert.ok(foe.s.flags.freeze);
  assert.deepEqual(h.b.errors, []);
});

test('the tenth High-Cloud Quintet cast gives an extra one, kept until an enemy is in range', () => {
  const h = battle([place('j', 4)], layered(0, { active: true, tier: 1, count: 2 }));
  const j = h.unit('j');
  const foe = h.spawn(WALL, { pos: [10, 5] });
  h.step();
  const casts = [];
  h.b.on('skillStart', (c) => c.unit === j && casts.push(c.reason));
  for (let i = 0; i < 9; i++) assert.ok(j.skill.activate('test', { extra: true }));
  h.step();
  assert.ok(j.skill.activate('test', { extra: true }));
  h.b.kill(foe, null);
  h.run(1);
  assert.equal(casts.length, 10, 'waits');
  const hits = skillHits(h, j);
  h.spawn(WALL, { pos: [10, 5] });
  h.run(0.3);
  assert.deepEqual(casts.slice(10), ['highCloudQuintet']);
  near(hits[0][2], 1150 * 1.2, 'with the 20% bond bonus', 0.01);
  h.run(2);
  assert.equal(casts.length, 11);
  assert.deepEqual(h.b.errors, []);
});

test('the trait gives 1% Max HP per 3 or 2 full layers, live, without an active bond', () => {
  for (const [chessId, base, step] of [
    [N, 2300, 3],
    [E, 2898, 2],
  ]) {
    for (const layers of [0, step - 1, step, 10]) {
      const j = battle([place('j', 4, { chessId })], layered(layers)).unit('j');
      near(j.s.maxHp, base * (1 + 0.01 * Math.floor(layers / step)), `${chessId} ${layers}`, 1e-6);
      near(j.hp, j.s.maxHp, 'starts full', 1e-6);
    }
    const h = battle([place('j', 4, { chessId })], layered(step - 1));
    const j = h.unit('j');
    h.b.dealHPLose({ source: null, target: j, amount: base / 2 });
    h.b.addLayers('p1', QUINTET, 1, 'test');
    h.run(0.3);
    near(j.s.maxHp, base * 1.01, 'layers gained in battle');
    near(j.hp, j.s.maxHp / 2, 'the HP ratio is kept', 0.01);
    h.b.addLayers('p1', QUINTET, 30 * step, 'test');
    h.run(0.3);
    near(j.s.maxHp, base * 1.31, 'no cap');
    const foe = h.spawn(WALL, { pos: [10, 5] });
    h.step();
    const hits = skillHits(h, j);
    assert.ok(j.skill.activate('test', { extra: true }));
    near(hits.find((x) => x[0] === foe)[2], (base * 1.31) / 2, 'the skill uses the raised Max HP', 0.01);
    h.b.retreat(j);
    h.b.redeploy(j);
    near(j.s.maxHp, base * 1.31, 'after a redeploy');
    assert.equal(j.buffs.filter((x) => x.key === HP_KEY).length, 1);
    assert.deepEqual(h.b.errors, []);
  }
});

test('two players use their own layers', () => {
  const h = battle(
    [],
    {},
    {
      players: ['p1', 'p2'].map((playerId, seat) => ({
        playerId,
        seat,
        units: [{ ...place(`j${seat}`, 4), row: 10 + seat }],
        bonds: layered(seat ? 0 : 30),
      })),
    },
  );
  near(h.unit('j0').s.maxHp, 2530, 'p1');
  near(h.unit('j1').s.maxHp, 2300, 'p2');
  h.b.addLayers('p2', QUINTET, 3, 'test');
  h.run(0.3);
  near(h.unit('j0').s.maxHp, 2530, 'p1');
  near(h.unit('j1').s.maxHp, 2323, 'p2');
});

test('two copies stay inside the script budget through a five-minute battle', () => {
  const h = battle([place('a', 4), place('b', 5)], layered(9), { timeLimit: 400, autoFinish: false });
  h.spawn(WALL, { pos: [10, 6], mods: { hpMul: 1e6 } });
  for (let i = 0; i < 100; i++) {
    for (const id of ['a', 'b']) hurt(h, h.unit(id), 60);
    h.run(3);
  }
  assert.ok(h.unit('b').skill.activations >= 2, String(h.unit('b').skill.activations));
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
    battleId: 'jingliu-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [
      { playerId: 'p1', seat: 0, units: [{ ...place(1, 8), row: 9 }, place(2, 8, { chessId: BLADE })], bonds: {} },
    ],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1229_darmy', count: 3, interval: 0.5, routeIndex: 0 }],
  });
  let casts = 0;
  let drained = false;
  for (let i = 0; i < 60; i++) {
    const { snap } = await host.step(30);
    // Nobody attacks Blade, who stands beside the route.
    drained ||= snap.units.some((u) => u[0] === 2 && u[3] < u[4]);
    casts += host.battle.drainEvents().filter((e) => e[0] === 'skill' && e[2] === 1).length;
  }
  assert.ok(casts >= 1, 'she casts in the sandbox');
  assert.ok(drained, 'and drains her neighbour');
});
