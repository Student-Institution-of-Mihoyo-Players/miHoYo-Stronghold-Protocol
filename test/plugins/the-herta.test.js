// The Herta, composed without media.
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
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const AREA = 'bond_x_currency_protocol_area_attack';
const STARS = 'bond_x_currency_protocol_stellar_travelers';
const HERTA = 'chess_x_hsr_the_herta_one_';
const GARRISON = 'garrison_x_hsr_the_herta_cast_layers';
const WALL = 'enemy_herta_wall';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = ['currency-protocol', 'hsr-the-herta'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-the-herta-'));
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
    { enemies: { [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }) } },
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
  chessId: HERTA + form,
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

const stacks = (unit, enemy) => enemy.findBuff(`plugin:hsr-the-herta:interpretation:${unit.id}`)?.data.stacks ?? 0;
const hit = (h, source, target, more = {}) =>
  h.b.dealDamage({ source, target, amount: 100, type: 'arts', isAttack: true, ...more });
/** Hold her own attacks, so that a test controls every hit. */
const hold = (...units) => units.forEach((u) => (u.atkCd = 1e6));
const setSp = (unit, n) => unit.skill.setSpTotal(n);

/** Start the skill with a full bar, without a strike yet. */
function cast(u) {
  hold(u);
  setSp(u, 42);
  assert.equal(u.skill.activate('test'), true);
}

test('both forms match the archive', () => {
  const grid = [-1, 0, 1].flatMap((r) => [0, 1, 2, 3, 4].map((c) => `${r},${c}`)).sort();
  for (const [form, maxHp, atk, def, gid] of [
    ['a', 1150, 400, 95, GARRISON],
    ['b', 1450, 500, 115, `${GARRISON}_elite`],
  ]) {
    const rec = built.data.chess[HERTA + form];
    assert.equal(rec.name, '大黑塔');
    assert.equal(rec.tier, 2);
    assert.equal(rec.position, 'RANGED');
    assert.equal(rec.dmgType, 'arts');
    assert.deepEqual(rec.bonds, [AREA, STARS]);
    assert.deepEqual(rec.garrisonIds, [gid]);
    assert.deepEqual(rec.basicCombat, { splashRadius: 1, splashScale: 0.5 });
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.blockCnt], [maxHp, atk, def, 2.2, 1]);
    assert.deepEqual(rec.rangeGrid.map((c) => c.join()).sort(), grid);
    assert.ok(built.data.garrisons[gid].desc);
  }
  assert.match(built.data.garrisons[GARRISON].desc, /\+2（每回合至多4层）/);
  assert.match(built.data.garrisons[`${GARRISON}_elite`].desc, /\+4（每回合至多8层）/);
});

test('every language covers both forms with the same numbers', () => {
  const load = (lang) => JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8')).files;
  // "1" also counts units in some languages, so only the other values must agree.
  const numbers = (s) => [...new Set(s.match(/\d+(\.\d+)?/g) ?? [])].filter((n) => n !== '1').sort();
  const names = { en: 'The Herta', ja: 'マダム・ヘルタ', ko: '더 헤르타', 'zh-TW': '大黑塔' };
  const en = load('en');
  for (const [lang, name] of Object.entries(names)) {
    const files = load(lang);
    for (const form of ['a', 'b']) {
      const own = files.chess[HERTA + form];
      assert.equal(own.name, name);
      assert.ok(own.skill.name);
      for (const key of ['skill', 'trait', ...(form === 'b' ? ['traitBase'] : [])])
        assert.deepEqual(numbers(own[key].desc), numbers(en.chess[HERTA + form][key].desc), `${lang} ${key}`);
    }
    for (const id of [GARRISON, `${GARRISON}_elite`])
      assert.deepEqual(numbers(files.garrisons[id].desc), numbers(en.garrisons[id].desc), `${lang} ${id}`);
  }
});

test('her basic attack deals 100% ATK and 50% splash within 1 tile, with 2 stacks and 1 SP per hit', () => {
  const h = battle([['t', 10, 3]]);
  const t = h.unit('t');
  const main = h.spawn(WALL, { pos: [10, 5] });
  const side = h.spawn(WALL, { pos: [11, 5] });
  const far = h.spawn(WALL, { pos: [10, 7] });
  hold(t);
  setSp(t, 10);
  const seen = new Map();
  let talentSp = 0;
  h.b.on('spGain', (c) => (talentSp += c.unit === t && c.reason === 'talent' ? c.amount : 0));
  h.b.on('damageApplied', ({ source, target, amount }) => source === t && seen.set(target, amount));
  h.b.forceAttack(t, [main]);
  assert.ok(h.runUntil(() => seen.size === 2, 1));
  near(seen.get(main), 400, 'main');
  near(seen.get(side), 200, 'splash');
  assert.deepEqual(
    [main, side, far].map((e) => stacks(t, e)),
    [2, 2, 0],
  );
  assert.equal(talentSp, 2, '1 SP per hit');
  assert.deepEqual(h.b.errors, []);
});

test('the talent counts attack damage of allies in her range, and nothing else', () => {
  const h = battle([
    ['t', 10, 3],
    ['ally', 12, 3],
  ]);
  const [t, ally] = [h.unit('t'), h.unit('ally')];
  hold(t, ally);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  const outside = h.spawn(WALL, { pos: [10, 8] });
  const sp = (fn) => {
    setSp(t, 10);
    fn();
    return t.skill.spTotal - 10;
  };
  near(
    sp(() => hit(h, ally, enemy)),
    0.5,
    'ally basic',
  );
  assert.equal(stacks(t, enemy), 1);
  near(
    sp(() => hit(h, ally, enemy, { isAttack: false, isSkill: true, type: 'phys' })),
    0.5,
    'ally skill',
  );
  assert.equal(stacks(t, enemy), 2);
  near(
    sp(() => hit(h, t, enemy)),
    1,
    'her own hit',
  );
  assert.equal(stacks(t, enemy), 4);
  for (const [label, more] of [
    ['true', { type: 'true' }],
    ['dot', { isAttack: false, tags: ['dot'] }],
    ['skill dot', { isSkill: true, tags: ['periodic'], attackType: 'BUFF' }],
    ['extra', { isAttack: false }],
  ])
    near(
      sp(() => hit(h, ally, enemy, more)),
      0,
      label,
    );
  assert.equal(stacks(t, enemy), 4);
  near(
    sp(() => hit(h, ally, outside)),
    0,
    'out of range',
  );
  assert.equal(stacks(t, outside), 0);
  assert.ok(!enemy.findBuff('cold'), 'no Cold outside the skill');
  assert.deepEqual(h.b.errors, []);
});

test('the skill strikes 4 times at up to 5 enemies, +2% per stack, applies Cold and resets the stacks', () => {
  const h = battle([['t', 10, 3]]);
  const t = h.unit('t');
  const enemies = [
    [9, 4],
    [10, 4],
    [11, 4],
    [9, 5],
    [10, 5],
    [11, 5],
  ].map((pos) => h.spawn(WALL, { pos }));
  assert.deepEqual([t.skill.spCost, t.skill.spec.endCooldown], [42, 12]);
  hold(t);
  for (let i = 0; i < 5; i++) hit(h, t, enemies[0]);
  assert.equal(stacks(t, enemies[0]), 10);
  cast(t);
  t.atkCd = 0;
  let volley = [];
  h.b.on('damageApplied', ({ source, target, amount }) => source === t && volley.push([target, amount]));
  const volleys = [];
  const starts = [];
  let coldAfterFirst = null;
  for (let i = 0; i < 400 && t.skill.active; i++) {
    h.step();
    if (!volley.length) continue;
    volleys.push(new Map(volley));
    assert.equal(volley.length, 5, 'five targets, no splash');
    starts.push(h.b.time);
    coldAfterFirst ??= volley.map(([e]) => e.findBuff('cold')?.timeLeft);
    volley = [];
  }
  assert.equal(volleys.length, 4);
  near(starts[1] - starts[0], 2.2, 'attack interval', 0.05);
  for (const left of coldAfterFirst) near(left, 4, 'Cold for 4s', 0.05);
  near(volleys[0].get(enemies[0]), 400 * 1.2, '10 stacks');
  let struck = 1;
  for (let i = 1; i < 4; i++) {
    const again = volleys[i].get(enemies[0]);
    if (again != null) near(again, 400 * (1.2 + 0.04 * struck++), `strike ${i + 1}`);
  }
  assert.ok(struck > 1, 'the marked enemy is struck again');
  assert.ok([...volleys[0]].filter(([e]) => e !== enemies[0]).every(([, n]) => Math.abs(n - 400) < 1e-6));
  assert.equal(t.skill.active, false);
  for (const e of enemies) assert.equal(stacks(t, e), 0, 'reset');
  near(t.skill.cooldownUntil - h.b.time, 12, 'cooldown', 0.1);
  assert.deepEqual(h.b.errors, []);
});

test('she gains no SP during her skill but still applies stacks, and the second Cold freezes', () => {
  const h = battle([['t', 10, 3]]);
  const t = h.unit('t');
  const e = h.spawn(WALL, { pos: [10, 4] });
  cast(t);
  h.b.forceAttack(t, [e]);
  assert.equal(stacks(t, e), 2);
  assert.equal(t.skill.spTotal, 0);
  assert.ok(e.findBuff('cold') && !e.findBuff('freeze'));
  h.b.forceAttack(t, [e]);
  assert.ok(e.findBuff('freeze'));
  assert.deepEqual(h.b.errors, []);
});

test('casts add layers to her own active bonds up to the cap, also after a redeployment', () => {
  for (const [form, gain, cap] of [
    ['a', 2, 4],
    ['b', 4, 8],
  ]) {
    const h = battle([['t', 10, 3, form]], { [STARS]: bond(1), [AREA]: { ...bond(0), active: false } });
    const t = h.unit('t');
    const layers = () => h.b.getPlayer('p1').bonds[STARS].layers;
    const base = layers();
    const once = () => {
      cast(t);
      t.skill.end('test');
      t.skill.cooldownUntil = 0;
      return layers() - base;
    };
    assert.equal(once(), gain);
    h.b.retreat(t);
    h.step(2);
    h.b.redeploy(t, { free: true });
    h.step(2);
    assert.equal(t.deployed, true, 'back on the field');
    assert.equal(once(), cap);
    assert.equal(once(), cap, 'capped');
    assert.equal(h.b.getPlayer('p1').bonds[AREA].layers, 0, 'inactive bond');
    assert.deepEqual(h.b.errors, []);
  }
});

test('leaving the field ends a running skill with its reset and stops the talent', () => {
  const h = battle([
    ['t', 10, 3],
    ['ally', 10, 2],
  ]);
  const [t, ally] = [h.unit('t'), h.unit('ally')];
  hold(t, ally);
  const e = h.spawn(WALL, { pos: [10, 5] });
  hit(h, ally, e);
  cast(t);
  assert.equal(stacks(t, e), 1);
  h.b.retreat(t);
  assert.equal(stacks(t, e), 0);
  hit(h, ally, e);
  assert.equal(stacks(t, e), 0);
  assert.equal(stacks(ally, e), 4);
  assert.deepEqual(h.b.errors, []);
});

test('copies of two players keep their own stacks, SP and layers', () => {
  const h = battle([['one', 10, 3]], { [STARS]: bond(1) }, [['two', 11, 3, 'b']]);
  const [one, two] = [h.unit('one'), h.unit('two')];
  hold(one, two);
  const e = h.spawn(WALL, { pos: [10, 5] });
  setSp(one, 0);
  setSp(two, 0);
  hit(h, one, e);
  assert.deepEqual([stacks(one, e), stacks(two, e)], [2, 1]);
  assert.deepEqual([one.skill.spTotal, two.skill.spTotal], [1, 0.5]);
  const layers = (p) => h.b.getPlayer(p).bonds[STARS].layers;
  const before = [layers('p1'), layers('p2')];
  cast(one);
  one.skill.end('test');
  assert.deepEqual([stacks(one, e), stacks(two, e)], [0, 1]);
  assert.deepEqual([layers('p1') - before[0], layers('p2') - before[1]], [2, 0]);
  assert.deepEqual(h.b.errors, []);
});

test('the AoE ATK bond spreads the stacks as a neutral mark', () => {
  const h = battle([['t', 10, 3]], { [AREA]: bond(3) });
  const t = h.unit('t');
  hold(t);
  const chance = h.b.rng.chance.bind(h.b.rng);
  let spreading = false;
  h.b.rng.chance = (p) => (p === 0.2 ? spreading : chance(p));
  const from = h.spawn(WALL, { pos: [10, 5] });
  const to = h.spawn(WALL, { pos: [10, 6] });
  for (let i = 0; i < 3; i++) hit(h, t, from);
  assert.deepEqual([stacks(t, from), stacks(t, to)], [6, 0]);
  const payouts = [];
  h.b.on('damageApplied', ({ target, dmg, amount }) => {
    if (dmg.tags?.includes('hsr:areaAttack')) payouts.push([target, amount]);
  });
  spreading = true;
  hit(h, t, from);
  spreading = false;
  const copied = stacks(t, to);
  // Her talent answers the hit first, so the copy already holds the new count.
  assert.equal(copied, 8);
  assert.equal(stacks(t, from), 8);
  assert.deepEqual(payouts, [[to, 300]], 'no debuff bonus for a neutral mark');
  // The recipient keeps the higher count, and both count on their own afterwards.
  for (let i = 0; i < 3; i++) hit(h, t, to);
  assert.equal(stacks(t, to), copied + 6);
  assert.equal(stacks(t, from), 8);
  spreading = true;
  hit(h, t, from);
  assert.equal(stacks(t, to), copied + 6);
  cast(t);
  t.skill.end('test');
  assert.deepEqual([stacks(t, from), stacks(t, to)], [0, 0], 'the reset covers copies');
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
    battleId: 'herta-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [{ playerId: 'p1', seat: 0, units: [unitAt(1, 10, 4)], bonds: { [AREA]: bond(3), [STARS]: bond(1) } }],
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
