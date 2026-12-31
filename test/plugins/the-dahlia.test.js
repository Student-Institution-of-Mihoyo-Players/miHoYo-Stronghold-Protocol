// The Dahlia, composed without media.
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

const BREAK = 'bond_x_currency_protocol_break';
const DREAM = 'bond_x_currency_protocol_dreamweave';
const DAHLIA = 'chess_x_hsr_the_dahlia_one_';
const GARRISON = 'garrison_x_hsr_the_dahlia_break_layers';
const WALL = 'enemy_dahlia_wall';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = ['currency-protocol', 'hsr-the-dahlia'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-the-dahlia-'));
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
  chessId: DAHLIA + form,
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

/** Hold her own attacks, so that a test controls every hit. */
const hold = (...units) => units.forEach((u) => (u.atkCd = 1e6));
const AURA = 'plugin:hsr-the-dahlia:break-aura';
const lost = (e) => e.toughnessMax - e.toughness;
const layers = (h, id, p = 'p1') => h.b.getPlayer(p).bonds[id].layers;
const breakIt = (h, source, e) => h.b.reduceToughness(source, e, 1e6);
const recover = (e) => {
  e.toughnessRecovering = false;
  e.toughness = e.toughnessMax;
};
const loss = (e, fn) => {
  const before = e.hp;
  fn();
  return before - e.hp;
};
const hit = (h, source, target, more = {}) =>
  loss(target, () => h.b.dealDamage({ source, target, amount: 100, type: 'phys', isAttack: true, ...more }));

function cast(u) {
  hold(u);
  u.skill.setSpTotal(15);
  assert.equal(u.skill.activate('test'), true);
}

test('both forms match the archive', () => {
  const cells = [44, 43, 34, 33, 24, 35, 45, 46, 55, 42, 53, 54, 64];
  const grid = cells.map((n) => `${Math.floor(n / 10) - 4},${(n % 10) - 4}`).sort();
  for (const [form, maxHp, atk, def, gid] of [
    ['a', 1300, 330, 95, GARRISON],
    ['b', 1650, 410, 120, `${GARRISON}_elite`],
  ]) {
    const rec = built.data.chess[DAHLIA + form];
    assert.deepEqual([rec.name, rec.tier, rec.position, rec.dmgType], ['大丽花', 3, 'RANGED', 'phys']);
    assert.deepEqual(rec.bonds, [BREAK, DREAM]);
    assert.deepEqual(rec.garrisonIds, [gid]);
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.aspd, s.blockCnt], [maxHp, atk, def, 1.7, 100, 1]);
    assert.deepEqual(rec.rangeGrid.map((c) => c.join()).sort(), grid);
    const { skill } = battle([['d', 10, 5, form]]).unit('d');
    assert.deepEqual([skill.spCost, skill.initSp, skill.duration], [15, 0, 16]);
  }
  assert.match(built.data.garrisons[GARRISON].desc, /\+1（每回合至多叠加8层）/);
  assert.match(built.data.garrisons[`${GARRISON}_elite`].desc, /\+2（每回合至多叠加16层）/);
});

test('every language covers both forms with the same numbers', () => {
  const load = (lang) => JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8')).files;
  // "1" also counts units in some languages, so only the other values must agree.
  const numbers = (s) => [...new Set(s.match(/\d+/g) ?? [])].filter((n) => n !== '1').sort();
  for (const [lang, name] of Object.entries({ en: 'The Dahlia', ja: 'ダリア', ko: '달리아', 'zh-TW': '大麗花' })) {
    const files = load(lang);
    for (const form of ['a', 'b']) {
      const own = files.chess[DAHLIA + form];
      const zh = built.data.chess[DAHLIA + form];
      assert.equal(own.name, name);
      assert.ok(own.skill.name);
      assert.deepEqual(numbers(own.skill.desc), ['20', '5', '50'], lang);
      assert.deepEqual(numbers(own.trait.desc), ['10', '100'], lang);
      if (form === 'b') assert.equal(own.traitBase.desc, own.trait.desc);
      const gid = zh.garrisonIds[0];
      assert.deepEqual(numbers(files.garrisons[gid].desc), numbers(built.data.garrisons[gid].desc), lang);
    }
  }
});

test('a basic attack deals 100% ATK and 10 Toughness Reduction once, however many hits it has', () => {
  const h = battle([['d', 10, 5]]);
  const d = h.unit('d');
  hold(d);
  const e = h.spawn(WALL, { pos: [10, 7] });
  h.b.forceAttack(d, [e]);
  h.run(1);
  near(1e6 - e.hp, 330, 'damage');
  near(lost(e), 10, 'reduction');
  d.profile.hits = 3;
  h.b.forceAttack(d, [e]);
  h.run(1);
  near(1e6 - e.hp, 330 * 4, 'three more hits');
  near(lost(e), 20, 'one more reduction');
  assert.deepEqual(h.b.errors, []);
});

test('the active Break bond scales her reduction and never adds its own on top', () => {
  const h = battle([['d', 10, 5]], { [BREAK]: bond(2) });
  const d = h.unit('d');
  hold(d);
  const e = h.spawn(WALL, { pos: [10, 7] });
  h.b.forceAttack(d, [e]);
  h.run(1);
  near(lost(e), 15, '10 x (1 + 50%)');
  assert.deepEqual(h.b.errors, []);
});

test('enemies take 10% more damage only while they are broken and in her range', () => {
  const h = battle([
    ['d', 10, 5],
    ['far', 12, 9],
  ]);
  const [d, far] = [h.unit('d'), h.unit('far')];
  hold(d, far);
  const e = h.spawn(WALL, { pos: [10, 6] });
  h.b.retreat(far); // only one Dahlia watches; the other is a plain damage source
  near(hit(h, d, e), 100, 'not broken');
  near(
    loss(e, () => breakIt(h, d, e)),
    4400,
    'the Break itself',
  );
  near(hit(h, d, e), 110, 'broken');
  near(hit(h, null, e, { credit: d, type: 'arts', tags: ['dot'], isAttack: false }), 110, 'DoT, any source');
  near(hit(h, d, e, { type: 'elemental' }), 110, 'elemental');
  near(hit(h, d, e, { type: 'true' }), 100, 'True DMG');
  near(hit(h, d, e, { type: 'true', fixedTrue: true }), 100, 'fixed True DMG');
  near(
    loss(e, () => h.b.reduceToughness(d, e, 10, { superBreak: 1 })),
    66,
    'Super Break',
  );
  const { x, y } = e;
  e.x = 1;
  h.step();
  near(hit(h, d, e), 100, 'left the range');
  Object.assign(e, { x, y });
  h.step();
  near(hit(h, d, e), 110, 'back in range');
  near(hit(h, e, d), hit(h, e, d), 'her own damage taken is untouched');
  assert.ok(h.runUntil(() => !e.toughnessRecovering, 6));
  near(hit(h, d, e), 100, 'recovered');
  breakIt(h, d, e);
  near(hit(h, d, e), 110, 'broken again');
  h.b.retreat(d);
  near(hit(h, null, e), 100, 'she left the field');
  assert.ok(h.b.redeploy(d, { free: true }));
  h.step();
  near(hit(h, null, e), 110, 'back on the field');
  assert.deepEqual(h.b.errors, []);
});

test('several copies give the 10% and the skill bonus once', () => {
  const h = battle([['one', 10, 5]], {}, [['two', 11, 5, 'b']]);
  const [one, two] = [h.unit('one'), h.unit('two')];
  hold(one, two);
  const e = h.spawn(WALL, { pos: [10, 6] });
  cast(one);
  cast(two);
  h.b.reduceToughness(one, e, 10);
  near(lost(e), 15, 'one bonus');
  assert.equal(one.buffs.filter((b) => b.key === AURA).length, 1);
  one.skill.end('test');
  h.b.reduceToughness(one, e, 10);
  near(lost(e), 30, 'the other copy still covers her');
  two.skill.end('test');
  h.b.reduceToughness(one, e, 10);
  near(lost(e), 40, 'nobody does');
  breakIt(h, one, e);
  near(hit(h, one, e), 110, 'one bonus');
  assert.deepEqual(h.b.errors, []);
});

test('the skill gives +50 Break Effect and +50% Break Efficiency to allies in range only', () => {
  const h = battle([
    ['d', 10, 5],
    ['near', 10, 7],
    ['far', 12, 8],
  ]);
  const [d, ally, far] = ['d', 'near', 'far'].map((uid) => h.unit(uid));
  hold(d, ally, far);
  // The other two are Dahlias too: keep them from casting.
  h.b.on('spGain', (c) => {
    if (c.unit !== d) c.amount = 0;
  });
  const e = h.spawn(WALL, { pos: [10, 1] });
  const reduce = (u) => {
    recover(e);
    h.b.reduceToughness(u, e, 10);
    return lost(e);
  };
  h.spawn(WALL, { pos: [10, 6] });
  cast(d);
  assert.deepEqual([d, ally, far].map(reduce), [15, 15, 10]);
  const dmg = (u) => {
    recover(e);
    return loss(e, () => breakIt(h, u, e));
  };
  near(dmg(ally), 6000, '4000 x 1.5');
  near(dmg(far), 4000, 'uncovered');
  assert.ok(!h.b.enemies.some((x) => x.findBuff(AURA)));

  // Leaving and entering her range, summons included.
  assert.ok(h.b.relocate(ally, 12, 9));
  assert.ok(h.b.relocate(far, 9, 6));
  h.run(0.3);
  assert.deepEqual([d, ally, far].map(reduce), [15, 10, 15]);
  const token = h.b.spawnToken(d, 'tok', 11, 6, { def: { name: 'x', stats: { maxHp: 10 } } });
  h.run(0.3);
  assert.equal(token.kind, 'token');
  assert.ok(token.findBuff(AURA));
  assert.ok(d.skill.active);
  assert.ok(h.runUntil(() => !d.skill.active, 17));
  assert.ok(!h.b.allyUnits.some((u) => u.findBuff(AURA)), 'gone with the skill');
  assert.equal(reduce(d), 10);

  // An early exit ends it as well.
  h.run(5.1);
  cast(d);
  assert.ok(d.findBuff(AURA));
  h.b.retreat(d);
  assert.ok(!h.b.allyUnits.some((u) => u.findBuff(AURA)));
  assert.deepEqual(h.b.errors, []);
});

test('the skill hits one enemy every 5s for 50% ATK as skill damage with 20 Toughness Reduction', () => {
  for (const [form, amount] of [
    ['a', 165],
    ['b', 205],
  ]) {
    const h = battle([['d', 10, 5, form]]);
    const d = h.unit('d');
    hold(d);
    const [e, other] = [h.spawn(WALL, { pos: [10, 6] }), h.spawn(WALL, { pos: [11, 5] })];
    d.mem.basicTargetId = other.id;
    const hits = [];
    const start = h.b.time;
    h.b.on('damageApplied', ({ source, target, amount: n, dmg }) => {
      if (source === d) hits.push([Math.round(h.b.time - start), target, n, dmg.isSkill, dmg.isAttack, dmg.type]);
    });
    cast(d);
    h.run(11);
    other.x = 1; // out of range: the last hit takes the enemy that is left
    assert.ok(h.runUntil(() => !d.skill.active, 6));
    near(h.b.time - start, 16, 'duration', 0.1);
    h.run(4.5);
    assert.deepEqual(
      hits.map(([at, target, n, isSkill, isAttack, type]) => [
        at,
        target === e ? 'e' : 'other',
        n,
        isSkill,
        !!isAttack,
        type,
      ]),
      [
        [5, 'other', amount, true, false, 'phys'],
        [10, 'other', amount, true, false, 'phys'],
        [15, 'e', amount, true, false, 'phys'],
      ],
    );
    near(lost(other), 60, 'two reductions with her own +50%');
    near(lost(e), 30, 'one reduction');
    assert.deepEqual(h.b.errors, []);
  }
});

test('she casts by herself, keeps attacking, waits 5s, and stops hitting when she leaves', () => {
  const h = battle([['d', 10, 5]]);
  const d = h.unit('d');
  d.skill.setSpTotal(15);
  h.run(1);
  assert.equal(d.skill.activations, 0, 'no enemy in range');
  const e = h.spawn(WALL, { pos: [10, 6] });
  assert.ok(h.runUntil(() => d.skill.active, 1));
  const attacks = d.stats.attacks;
  h.run(4);
  assert.ok(d.stats.attacks >= attacks + 2, 'basic attacks go on');
  assert.ok(h.runUntil(() => !d.skill.active, 13));
  d.skill.setSpTotal(15);
  h.run(4.8);
  assert.equal(d.skill.activations, 1);
  h.run(0.4);
  assert.equal(d.skill.activations, 2);
  h.b.retreat(d);
  const hp = e.hp;
  h.run(6);
  assert.equal(e.hp, hp);
  assert.ok(h.b.redeploy(d, { free: true }));
  hold(d);
  d.skill.setSpTotal(0);
  h.run(6);
  assert.equal(e.hp, hp, 'no hit is left over from the old cast');
  assert.deepEqual(h.b.errors, []);
});

test('each Break in range by anyone gives +1 / +2 layers to active bonds, up to 8 / 16 through a redeploy', () => {
  for (const [form, gain, cap] of [
    ['a', 1, 8],
    ['b', 2, 16],
  ]) {
    const h = battle([['d', 10, 5, form]], { [BREAK]: bond(1), [DREAM]: { ...bond(0), active: false } }, [
      ['far', 12, 9],
    ]);
    const [d, far] = [h.unit('d'), h.unit('far')];
    hold(d, far);
    const e = h.spawn(WALL, { pos: [10, 6] });
    const out = h.spawn(WALL, { pos: [10, 1] });
    breakIt(h, d, out);
    assert.equal(layers(h, BREAK), 0, 'out of range');
    h.b.reduceToughness(far, e, 1);
    assert.equal(layers(h, BREAK), 0, 'a reduction is no Break');
    breakIt(h, far, e);
    assert.equal(layers(h, BREAK), gain, 'broken by the partner');
    h.b.reduceToughness(far, e, 10);
    assert.equal(layers(h, BREAK), gain, 'already broken');
    for (let i = 0; i < 2; i++) {
      recover(e);
      breakIt(h, d, e);
    }
    assert.equal(layers(h, BREAK), gain * 3);
    h.b.retreat(d);
    recover(e);
    breakIt(h, far, e);
    assert.equal(layers(h, BREAK), gain * 3, 'nothing while she is away');
    assert.ok(h.b.redeploy(d, { free: true }));
    hold(d);
    h.step();
    for (let i = 0; i < 10; i++) {
      recover(e);
      breakIt(h, far, e);
    }
    assert.equal(layers(h, BREAK), cap, 'cap');
    assert.deepEqual([layers(h, DREAM), layers(h, BREAK, 'p2')], [0, 0], 'inactive bond and partner');
    assert.deepEqual(h.b.errors, []);
  }
});

test('copies count their own caps and both active bonds gain layers', () => {
  const h = battle(
    [
      ['one', 10, 5],
      ['two', 11, 5, 'b'],
    ],
    { [BREAK]: bond(1), [DREAM]: bond(1) },
  );
  const [one, two] = [h.unit('one'), h.unit('two')];
  hold(one, two);
  const e = h.spawn(WALL, { pos: [10, 6] });
  for (let i = 0; i < 10; i++) {
    recover(e);
    breakIt(h, one, e);
  }
  assert.deepEqual([layers(h, BREAK), layers(h, DREAM)], [24, 24]);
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
    battleId: 'dahlia-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [{ playerId: 'p1', seat: 0, units: [unitAt(1, 10, 4)], bonds: { [BREAK]: bond(1), [DREAM]: bond(1) } }],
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
