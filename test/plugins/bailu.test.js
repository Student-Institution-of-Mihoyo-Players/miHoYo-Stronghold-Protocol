// Bailu, composed with the shared bonds and without media.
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
const chess = (form = 'a') => `chess_x_hsr_bailu_one_${form}`;
const IDS = ['currency-protocol', 'hsr-bailu'];
const MARK = 'plugin:hsr-bailu:invigoration';
const QUINTET = B('high_cloud_quintet');
const WALL = 'enemy_bailu_wall';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = IDS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-bailu-'));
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

const player = (playerId, seat, units, bonds = {}) => ({
  playerId,
  seat,
  bonds,
  units: units.map(([uid, row, col, form = 'a']) => ({
    kind: 'chess',
    uid,
    chessId: chess(form),
    row,
    col,
    dir: 'RIGHT',
  })),
});

/** `units`: [uid, row, col, form]. Only the units named in `active` act; the others are patients. */
function battle(units, { bonds, active = ['b'], players } = {}) {
  const h = makeBattle({ data, stage: flatStage(), players: players ?? [player('p1', 0, units, bonds)] });
  h.step();
  for (const u of h.b.allyUnits) {
    if (active.includes(u.uid)) continue;
    u.skill.setSpTotal(0);
    h.b.addBuff(u, { key: 'test-idle', flags: { disarm: true, noSp: true } });
  }
  return h;
}
/** Bailu 'b' without automatic actions. */
function quiet(units, opts) {
  return battle(units, { ...opts, active: [] });
}
const hit = (h, target, amount, extra) =>
  h.b.dealDamage({ source: null, target, type: 'phys', calculation: 'resolved', amount, ...extra });
const marked = (u) => u.findBuff(MARK)?.source ?? null;

test('both forms carry the archive values, bonds, traits and complete translations', () => {
  const files = contentSetFiles(built);
  const text = (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')).files;
  const range = '-1,-1 -1,0 -1,1 -1,2 0,-1 0,0 0,1 0,2 1,-1 1,0 1,1 1,2';
  for (const [form, hp, atk, def, layers] of [
    ['a', 1150, 260, 80, 3],
    ['b', 1449, 328, 101, 2],
  ]) {
    const rec = built.data.chess[chess(form)];
    assert.deepEqual(
      [rec.tier, rec.position, rec.stats.maxHp, rec.stats.atk, rec.stats.def, rec.stats.bat, rec.stats.blockCnt],
      [2, 'RANGED', hp, atk, def, 2, 1],
    );
    assert.deepEqual(rec.bonds, ['healing', 'combo', 'high_cloud_quintet'].map(B));
    assert.equal(rec.rangeGrid.map(String).sort().join(' '), range.split(' ').sort().join(' '));
    assert.equal(rec.garrisonIds.length, 1);
    const gid = rec.garrisonIds[0];
    assert.match(built.data.garrisons[gid].desc, new RegExp(`每叠加${layers}层，该角色生命值\\+1%`));
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      const own = text(lang);
      const c = own.chess[chess(form)];
      assert.ok(c.name && c.skill.name, lang);
      for (const n of ['150%', '15%', '2']) assert.ok(c.skill.desc.includes(n), `${lang} ${n}`);
      for (const n of ['50%', '10%']) assert.ok(c.trait.desc.includes(n), lang);
      assert.ok(own.garrisons[gid].desc.includes(String(layers)), lang);
    }
  }
});

test('the basic heals the lowest HP percentage in range for 50% ATK and marks it', () => {
  for (const form of ['a', 'b']) {
    const h = battle([
      ['b', 10, 4, form],
      ['x', 10, 5],
      ['y', 10, 6],
      ['far', 10, 8],
    ]);
    const [b, x, y, far] = ['b', 'x', 'y', 'far'].map((id) => h.unit(id));
    b.skill.setSpTotal(0);
    h.run(2.5);
    assert.equal(marked(x), null, 'nobody is healed or marked at full HP');
    x.hp -= 300;
    y.hp -= 500;
    far.hp -= 900;
    const start = y.hp;
    h.runUntil(() => y.hp > start, 3);
    near(y.hp - start, b.s.atk * 0.5, `heal ${form}`);
    assert.equal(marked(y), b);
    assert.equal(marked(x), null);
    assert.equal(marked(far), null);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Invigoration cuts one hit by 10%, then heals the holder for 50% ATK', () => {
  const h = quiet([
    ['b', 10, 4],
    ['x', 10, 5],
  ]);
  const [b, x] = [h.unit('b'), h.unit('x')];
  x.hp = 600;
  h.b.forceAttack(b, [x]);
  h.b.forceAttack(b, [x]);
  near(x.hp, 860, 'two heals');
  assert.equal(x.buffs.filter((buff) => buff.key === MARK).length, 1, 'no stacking');

  h.b.dealHPLose({ source: null, target: x, amount: 50 });
  near(x.hp, 810, 'HP loss is not reduced');
  assert.equal(marked(x), b, 'HP loss keeps the mark');

  h.b.addBuff(x, { key: 'test-shield', shield: 500 });
  hit(h, x, 100);
  assert.equal(marked(x), b, 'a fully shielded hit keeps the mark');
  h.b.removeBuff(x, 'test-shield');

  hit(h, x, 200);
  near(x.hp, 810 - 180 + 130, 'reduced hit and heal');
  assert.equal(marked(x), null);
  hit(h, x, 200);
  near(x.hp, 760 - 200, 'the next hit is neither reduced nor healed');

  h.b.forceAttack(b, [x]);
  x.hp = 600;
  hit(h, x, 200, { type: 'true' });
  near(x.hp, 600 - 200 + 130, 'True damage is not reduced but still triggers the heal');
  assert.equal(marked(x), null, 'True damage consumes the mark');

  // Every other HP damage type is covered, and the reduction multiplies with others.
  for (const type of ['phys', 'arts', 'elemental']) {
    x.hp = 600;
    hit(h, x, 200, { type, calculation: 'resolved' });
    const plain = 600 - x.hp;
    h.b.forceAttack(b, [x]);
    x.hp = 600;
    hit(h, x, 200, { type, calculation: 'resolved' });
    near(x.hp, 600 - plain * 0.9 + 130, type);
  }
  h.b.forceAttack(b, [x]);
  h.b.addBuff(x, { key: 'test-reduction', mods: { dmgTakenMul: 0.5 } });
  x.hp = 600;
  hit(h, x, 200);
  near(x.hp, 600 - 90 + 130, 'multiplicative');
  assert.deepEqual(h.b.errors, []);
});

test('a lethal hit still kills the holder', () => {
  const h = quiet([
    ['b', 10, 4],
    ['x', 10, 5],
  ]);
  const x = h.unit('x');
  x.hp = 500;
  h.b.forceAttack(h.unit('b'), [x]);
  hit(h, x, 1e5);
  assert.equal(x.alive, false);
  assert.equal(x.hp, 0);
});

test('the skill heals 150%, 127.5% and 108.375% ATK, lowest first, and marks each ally', () => {
  for (const form of ['a', 'b']) {
    const h = quiet([
      ['b', 10, 4, form],
      ['x', 10, 5],
      ['y', 9, 5],
      ['z', 11, 5],
      ['full', 11, 6],
      ['far', 10, 8],
    ]);
    const u = (id) => h.unit(id);
    const heals = [];
    h.b.on('heal', ({ source, target, amount }) => source === u('b') && heals.push([target.uid, amount]));
    u('x').hp = 700;
    u('y').hp = 100;
    u('z').hp = 400;
    u('far').hp = 10;
    assert.equal(u('b').skill.activate('test', { extra: true }), true);
    assert.deepEqual(
      heals.map((e) => e[0]),
      ['y', 'z', 'x'],
    );
    [1.5, 1.275, 1.08375].forEach((scale, i) => near(heals[i][1], u('b').s.atk * scale, `bounce ${i}`));
    for (const id of ['x', 'y', 'z']) assert.equal(marked(u(id)), u('b'), id);
    for (const id of ['b', 'full', 'far']) assert.equal(marked(u(id)), null, id);
    assert.deepEqual(h.b.errors, []);
  }
});

test('bounces reach full-HP allies but never repeat a target', () => {
  const h = quiet([
    ['b', 10, 4],
    ['x', 10, 5],
  ]);
  const [b, x] = [h.unit('b'), h.unit('x')];
  x.hp = 100;
  b.skill.activate('test', { extra: true });
  near(x.hp, 490, 'one heal only');
  assert.equal(marked(b), b, 'the bounce marks Bailu herself at full HP');
});

test('the skill costs 15 SP, starts at 5, waits for an injured ally and cools down for 5s', () => {
  const h = makeBattle({ data, stage: flatStage(), players: [player('p1', 0, [['b', 10, 4], ['x', 10, 5]])] }); // prettier-ignore
  h.step();
  const [b, x] = [h.unit('b'), h.unit('x')];
  near(b.skill.sp, 5, 'initial SP', 0.1);
  assert.equal(b.skill.spCost, 15);
  h.b.addBuff(x, { key: 'test-idle', flags: { disarm: true, silence: true } });
  h.b.addBuff(b, { key: 'test-disarm', flags: { disarm: true } });
  h.run(12);
  assert.equal(h.hooksOf('skillStart').length, 0, 'no cast while everyone is at full HP');
  x.hp = 100;
  h.step(2);
  near(x.hp, 490, 'cast without a basic attack');
  near(b.skill.cooldownUntil - h.b.time, 5, 'cooldown', 0.1);
  assert.ok(b.skill.sp < 1);
  x.hp = 100;
  b.skill.setSpTotal(15);
  h.run(4.5);
  near(x.hp, 100, 'still cooling down');
  h.run(1);
  near(x.hp, 490, 'recast');
  assert.deepEqual(h.b.errors, []);
});

test('Max HP follows the live High-Cloud Quintet layers and keeps the HP percentage', () => {
  for (const [form, base, normal] of [
    ['a', 1150, 3],
    ['b', 1449, 2],
  ]) {
    const bonds = { [QUINTET]: { active: false, tier: 0, count: 1, layers: 11 } };
    const h = quiet([['b', 10, 4, form]], { bonds });
    const b = h.unit('b');
    near(b.s.maxHp, base * (1 + 0.01 * Math.floor(11 / normal)), form, 0.01);
    near(b.hp, b.s.maxHp, 'full at the start', 0.01);
    b.hp = b.s.maxHp / 2;
    h.b.getPlayer('p1').bonds[QUINTET].layers = 60;
    h.run(0.5);
    near(b.s.maxHp, base * (1 + 0.01 * (60 / normal)), `${form} live`, 0.01);
    near(b.hpRatio, 0.5, 'HP percentage');
    h.b.getPlayer('p1').bonds[QUINTET].layers = 0;
    h.run(0.5);
    near(b.s.maxHp, base, 'removed', 0.01);
    assert.deepEqual(h.b.errors, []);
  }
});

test('marks vanish with Bailu and work again after a redeployment', () => {
  for (const leave of ['kill', 'retreat']) {
    const bonds = { [QUINTET]: { active: true, tier: 1, count: 2, layers: 30 } };
    const h = quiet(
      [
        ['b', 10, 4],
        ['x', 10, 5],
      ],
      { bonds },
    );
    const [b, x] = [h.unit('b'), h.unit('x')];
    x.hp = 500;
    h.b.forceAttack(b, [x]);
    assert.equal(marked(x), b);
    if (leave === 'kill') hit(h, b, 1e6);
    else h.b.retreat(b);
    assert.equal(marked(x), null, leave);
    const hp = x.hp;
    hit(h, x, 100);
    near(x.hp, hp - 100, 'no reduction or heal');
    assert.ok(h.b.redeploy(b, { free: true }), 'redeployed');
    h.step();
    near(b.s.maxHp, 1265, 'trait after redeployment', 0.01);
    h.b.forceAttack(b, [x]);
    const again = x.hp;
    hit(h, x, 100);
    near(x.hp, again - 90 + 130, 'talent after redeployment');
    assert.deepEqual(h.b.errors, []);
  }
});

test("two players' copies share one mark slot and the latest source heals", () => {
  const h = quiet(null, {
    players: [
      player('p1', 0, [
        ['b', 10, 4],
        ['x', 10, 5],
      ]),
      player('p2', 1, [['c', 9, 4, 'b']], { [QUINTET]: { active: true, tier: 1, count: 2, layers: 20 } }),
    ],
  });
  const [b, x, c] = ['b', 'x', 'c'].map((id) => h.unit(id));
  near(b.s.maxHp, 1150, "the other player's layers do not count", 0.01);
  near(c.s.maxHp, 1449 * 1.1, 'own layers', 0.01);
  x.hp = 300;
  h.b.forceAttack(b, [x]);
  h.b.forceAttack(c, [x]);
  assert.equal(marked(x), c);
  h.b.retreat(b);
  assert.equal(marked(x), c, 'only her own marks leave with her');
  const hp = x.hp;
  hit(h, x, 100);
  near(x.hp, hp - 90 + c.s.atk * 0.5, 'one reduction, one heal');
  assert.deepEqual(h.b.errors, []);
});

test('Combo repeats and the Five Knights Synergy cast run as extra casts', () => {
  const units = [
    ['b', 10, 4],
    ['x', 10, 5],
  ];
  const combo = quiet(units, { bonds: { [B('combo')]: { active: true, tier: 1, count: 2, layers: 80 } } });
  const b = combo.unit('b');
  b.skill.setSpTotal(15);
  combo.unit('x').hp = 1;
  combo.step(2);
  const reasons = combo.hooksOf('skillStart').map((e) => e.reason);
  assert.equal(reasons.length >= 2 && reasons[1], 'combo', 'a 100% Combo Rate repeats the cast');
  assert.ok(b.skill.spTotal < 1, 'one payment');
  assert.deepEqual(combo.b.errors, []);

  const h = quiet(units, { bonds: { [QUINTET]: { active: true, tier: 1, count: 2, layers: 0 } } });
  const [u, x] = [h.unit('b'), h.unit('x')];
  const synergy = () => h.hooksOf('skillStart').filter((e) => e.reason === 'highCloudQuintet').length;
  for (let i = 0; i < 10; i++) u.skill.activate('test', { extra: true });
  h.run(1);
  assert.equal(synergy(), 0, 'banked while everyone is at full HP');
  x.hp = 100;
  const ready = u.skill.cooldownUntil;
  h.step(3);
  assert.ok(synergy() >= 1);
  assert.ok(x.hp >= 490 - 1e-6);
  assert.equal(u.skill.cooldownUntil, ready);
  assert.deepEqual(h.b.errors, []);
});

test('the kit loads and heals in the SES sandbox worker', async (t) => {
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
    battleId: 'bailu-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [
      player(
        'p1',
        0,
        [
          [1, 9, 5],
          [2, 9, 4],
          [3, 10, 4],
        ],
        { [QUINTET]: { active: true, tier: 1, count: 2, layers: 30 } },
      ),
    ],
    routes: [{ start: [9, 8], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1046_agent', count: 4, interval: 1, routeIndex: 0 }],
  });
  const events = [];
  let first;
  for (let i = 0; i < 25; i++) {
    const { snap } = await host.step(30);
    first ??= snap;
    events.push(...host.battle.drainEvents());
  }
  near(first.units[0][4], 1265, 'Max HP with 30 layers', 1);
  assert.ok(events.some((e) => e[0] === 'heal'));
  assert.ok(events.some((e) => e[0] === 'skill' && e[2] === 1));
  for (const on of [1, 0]) assert.ok(events.some((e) => e[0] === 'status' && e[2] === MARK && e[3] === on));
});
