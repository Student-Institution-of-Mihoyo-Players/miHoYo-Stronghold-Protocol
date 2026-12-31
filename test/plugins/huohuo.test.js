// Huohuo, composed with the shared bonds and without media.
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
import { compactResult } from '../../server/sim/spec.js';
import { DataSource } from '../../server/sim/simdata.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { resetExtensions } from '../../server/sim/content/extensions.js';
import { loadScripts } from '../../shared/plugins/scriptLoad.js';
import { installOfficialBounds } from '../../shared/plugins/officialBounds.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { chessRec, enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { validateClientResult } from '../../server/match/fields.js';
import { GameData } from '../../server/match/gamedata.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const chess = (form = 'a') => `chess_x_hsr_huohuo_one_${form}`;
const IDS = ['currency-protocol', 'hsr-huohuo'];
const HEAL = B('healing');
const ENERGY = B('energy');
const GIANTS = B('little_giants');
const WALL = 'enemy_huohuo_wall';
const DUMMY = 'chess_huohuo_dummy_a';
const SUMMON = 'token_huohuo_summon';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = IDS;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-huohuo-'));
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
    {
      enemies: { [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }) },
      chess: {
        [DUMMY]: chessRec({
          id: DUMMY,
          bonds: [HEAL, ENERGY],
          stats: { maxHp: 2000, def: 0, atk: 100 },
          skill: { spCost: 30 },
        }),
      },
      tokens: {
        [SUMMON]: {
          tokenId: SUMMON,
          name: SUMMON,
          stats: { maxHp: 1000, atk: 0, def: 0, res: 0, bat: 1, blockCnt: 1 },
          position: 'MELEE',
        },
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

/** `units`: [uid, row, col, form, dir]. Only 'b' and 'c' are Huohuo, the others are plain operators with her bonds. */
const player = (playerId, seat, units, bonds = {}) => ({
  playerId,
  seat,
  bonds,
  units: units.map(([uid, row, col, form = 'a', dir = 'RIGHT']) => ({
    kind: 'chess',
    uid,
    chessId: ['b', 'c', 1, 2, 3].includes(uid) ? chess(form) : DUMMY,
    row,
    col,
    dir,
  })),
});

/** Nobody acts on their own; `rest: false` keeps the automatic actions. */
function battle(units, { bonds, players, rest = true } = {}) {
  const h = makeBattle({ data, stage: flatStage(), players: players ?? [player('p1', 0, units, bonds)] });
  h.step();
  if (rest)
    for (const u of h.b.allyUnits) {
      u.skill.setSpTotal(0);
      h.b.addBuff(u, { key: 'test-idle', debuff: false, flags: { disarm: true, noSp: true } });
    }
  return h;
}
const hit = (h, target, amount, extra) =>
  h.b.dealDamage({ source: null, target, type: 'phys', calculation: 'resolved', amount, ...extra });
const cast = (unit) => unit.skill.activate('test', { extra: true });
/** Runs `fn` and returns the heals Huohuo gave: [uid, amount]. */
function healsOf(h, unit, fn) {
  const out = [];
  const on = ({ source, target, amount }) => source === unit && out.push([target.uid, Math.round(amount * 1e6) / 1e6]);
  h.b.on('heal', on);
  fn();
  h.b.off('heal', on);
  return out;
}
const active = (layers = 0) => ({ active: true, tier: 1, count: 2, layers });

test('both forms carry the archive values, bonds, traits and complete translations', () => {
  const files = contentSetFiles(built);
  const text = (lang) => JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')).files;
  const range = '-1,0 -1,1 -1,2 -1,3 0,0 0,1 0,2 0,3 1,0 1,1 1,2 1,3';
  for (const [form, hp, atk, def, gain] of [
    ['a', 1380, 290, 120, 1],
    ['b', 1740, 355, 150, 2],
  ]) {
    const rec = built.data.chess[chess(form)];
    assert.deepEqual(
      [rec.tier, rec.position, rec.stats.maxHp, rec.stats.atk, rec.stats.def, rec.stats.bat, rec.stats.blockCnt],
      [4, 'RANGED', hp, atk, def, 1.8, 1],
    );
    assert.deepEqual(rec.bonds, [ENERGY, HEAL, GIANTS]);
    assert.equal(rec.rangeGrid.map(String).sort().join(' '), range.split(' ').sort().join(' '));
    assert.equal(rec.garrisonIds.length, 1);
    const gid = rec.garrisonIds[0];
    assert.ok(built.data.garrisons[gid].desc.includes(`层数+${gain}。`));
    assert.equal(built.data.garrisons[gid].bb.bond_add_count, gain);
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      const own = text(lang);
      const c = own.chess[chess(form)];
      assert.ok(c.name && c.skill.name, lang);
      for (const n of ['100%', '20%', '40%', '10']) assert.ok(c.skill.desc.includes(n), `${lang} ${n}`);
      assert.ok(c.trait.desc.includes('50%'), lang);
      assert.ok(own.garrisons[gid].desc.includes(`+${gain}`), lang);
    }
  }
});

test('the basic heals the lowest HP percentage for 50% ATK and splashes half of it within 1 tile', () => {
  for (const form of ['a', 'b']) {
    const h = battle([['b', 10, 4, form], ['x', 10, 5], ['y', 10, 7], ['z', 11, 7], ['out', 10, 8]]); // prettier-ignore
    const [b, x, y, z, out] = ['b', 'x', 'y', 'z', 'out'].map((id) => h.unit(id));
    x.hp -= 200;
    y.hp -= 400;
    z.hp -= 300;
    out.hp -= 600;
    const heals = healsOf(h, b, () => h.b.forceAttack(b));
    // The splash is centred on the target, so it may reach a tile outside her range.
    assert.deepEqual(heals, [
      ['y', b.s.atk * 0.5],
      ['z', b.s.atk * 0.25],
      ['out', b.s.atk * 0.25],
    ]);
    assert.deepEqual(h.b.errors, []);
  }
});

test('a skill start in range heals the caster, then the lowest HP percentage, for 50% ATK each', () => {
  for (const form of ['a', 'b']) {
    const h = battle([['b', 10, 4, form], ['x', 10, 5], ['y', 10, 6], ['far', 10, 8]]); // prettier-ignore
    const [b, x, y, far] = ['b', 'x', 'y', 'far'].map((id) => h.unit(id));
    const half = b.s.atk * 0.5;
    assert.deepEqual(
      healsOf(h, b, () => cast(x)),
      [['x', half]],
      'nobody is injured',
    );
    x.skill.stop();
    x.hp = 1000;
    y.hp = 900;
    far.hp = 100;
    assert.deepEqual(healsOf(h, b, () => cast(x)), [['x', half], ['y', half]]); // prettier-ignore
    near(x.hp, 1000 + half, 'caster');
    near(y.hp, 900 + half, 'weakest');
    x.skill.stop();
    x.hp = 500;
    assert.deepEqual(healsOf(h, b, () => cast(x)), [['x', half], ['x', half]], 'both on one operator'); // prettier-ignore
    x.skill.stop();
    // The choice comes after the first heal.
    x.hp = 1000;
    y.hp = 1000 + half / 2;
    assert.deepEqual(healsOf(h, b, () => cast(x)), [['x', half], ['y', half]]); // prettier-ignore
    assert.deepEqual(
      healsOf(h, b, () => cast(far)),
      [],
      'a caster out of range',
    );
    // A paid cast counts like an extra one.
    x.skill.stop();
    h.b.removeBuff(x, 'test-idle');
    x.skill.setSpTotal(30);
    const paid = healsOf(h, b, () => assert.equal(x.skill.activate('test'), true));
    assert.equal(paid.length, 2);
    assert.deepEqual(h.b.errors, []);
  }
});

test('a summon can be the weakest unit but its skills do not count', () => {
  const h = battle([['b', 10, 4], ['x', 10, 5]]); // prettier-ignore
  const [b, x] = ['b', 'x'].map((id) => h.unit(id));
  const token = h.b.spawnToken(x, SUMMON, 10, 6);
  assert.ok(token);
  token.hp = 100;
  assert.equal(healsOf(h, b, () => cast(x)).length, 2);
  near(token.hp, 100 + b.s.atk * 0.5, 'summon');
  assert.deepEqual(
    healsOf(h, b, () => h.b.emit('skillStart', { unit: token, skill: null })),
    [],
  );
  const atk = token.s.atk;
  const heals = healsOf(h, b, () => cast(b));
  // Only the talent heal of her own cast reaches it.
  assert.equal(heals.filter(([uid]) => uid === token.uid).length, 1);
  assert.equal(token.s.atk, atk);
  assert.equal(token.findBuff('plugin:hsr-huohuo:atk') ?? null, null);
  assert.deepEqual(h.b.errors, []);
});

test('the skill heals 100% ATK, gives 20% of the SP cost and ATK +40% for 10s to other operators in range', () => {
  for (const form of ['a', 'b']) {
    const h = battle([['b', 10, 4, form], ['x', 10, 5], ['y', 10, 6], ['far', 10, 8]]); // prettier-ignore
    const [b, x, y, far] = ['b', 'x', 'y', 'far'].map((id) => h.unit(id));
    for (const u of [b, x, y, far]) {
      h.b.removeBuff(u, 'test-idle');
      h.b.addBuff(u, { key: 'test-calm', debuff: false, flags: { disarm: true, silence: true } });
      u.skill.setSpTotal(0);
    }
    const blocked = [];
    h.b.on('spBlocked', ({ unit, amount }) => blocked.push([unit.uid, amount]));
    cast(y); // a timed skill turns the energy away
    x.hp = 500;
    y.hp = 1000;
    b.hp = 1000;
    const { atk } = b.s;
    assert.deepEqual(
      healsOf(h, b, () => cast(b)),
      [['x', atk], ['y', atk], ['b', atk / 2], ['x', atk / 2]], // prettier-ignore
      'the skill, then the talent for her own cast',
    );
    near(x.skill.spTotal, 6, '20% of 30');
    near(y.skill.spTotal, 0, 'lost');
    assert.deepEqual(blocked, [['y', 6]]);
    near(far.skill.spTotal, 0, 'out of range');
    near(b.skill.spTotal, 0, 'not herself');
    near(x.s.atk, 140, 'ATK');
    near(y.s.atk, 140, 'ATK');
    near(b.s.atk, atk, 'not herself');
    near(far.s.atk, 100, 'out of range');
    h.run(5);
    cast(b);
    near(x.s.atk, 140, 'refreshed, not stacked');
    h.run(9.8);
    near(x.s.atk, 140, 'still there');
    h.run(0.4);
    near(x.s.atk, 100, 'over');
    assert.deepEqual(h.b.errors, []);
  }
});

test('the skill costs 46 SP, starts at 26, waits for another operator in range and has a 10s cooldown', () => {
  const h = battle([['b', 10, 4], ['far', 10, 9]], { rest: false }); // prettier-ignore
  const [b, far] = ['b', 'far'].map((id) => h.unit(id));
  h.b.addBuff(far, { key: 'test-silence', debuff: false, flags: { silence: true } });
  near(b.skill.sp, 26, 'initial SP', 0.1);
  assert.equal(b.skill.spCost, 46);
  h.run(25);
  assert.equal(b.skill.activations, 0, 'nobody in range');
  near(b.skill.sp, 46, 'kept');
  h.b.relocate(far, 10, 6);
  h.step(2);
  assert.equal(b.skill.activations, 1, 'an uninjured operator is enough');
  near(b.skill.cooldownUntil - h.b.time, 10, 'cooldown', 0.3);
  near(b.skill.sp, 0, 'paid', 0.2);
  assert.deepEqual(h.b.errors, []);
});

test('the talent pauses while she is gone and works again after a redeployment', () => {
  for (const leave of ['kill', 'retreat']) {
    const h = battle([['b', 10, 4], ['x', 10, 5]]); // prettier-ignore
    const [b, x] = ['b', 'x'].map((id) => h.unit(id));
    if (leave === 'kill') hit(h, b, 1e6);
    else h.b.retreat(b);
    assert.deepEqual(
      healsOf(h, b, () => cast(x)),
      [],
    );
    x.skill.stop();
    assert.ok(h.b.redeploy(b, { free: true }));
    assert.deepEqual(
      healsOf(h, b, () => cast(x)),
      [['x', 145]],
      'once',
    );
    assert.deepEqual(h.b.errors, []);
  }
});

test('at the end each survivor adds 1 or 2 layers to its own active bonds, in the result itself', () => {
  for (const [form, gain] of [
    ['a', 1],
    ['b', 2],
  ]) {
    const bonds = { [HEAL]: active(10), [ENERGY]: active(0), [GIANTS]: { ...active(3), active: false } };
    const h = battle([['b', 10, 4, form], ['x', 10, 5], ['y', 12, 9], ['dead', 10, 7], ['gone', 10, 8]], { bonds }); // prettier-ignore
    const [b, dead, gone] = ['b', 'dead', 'gone'].map((id) => h.unit(id));
    hit(h, dead, 1e6);
    h.b.retreat(gone);
    const sources = new Set();
    h.b.on('layerGain', ({ source }) => sources.add(source));
    assert.deepEqual(h.b._perPlayer.p1.layerGains, {}, 'nothing before the end');
    h.b.forceEnd('timeout');
    const mine = h.b.result().perPlayer.p1;
    // Herself, x and y (out of her range): three survivors.
    assert.deepEqual(mine.layerGains, { [HEAL]: 3 * gain, [ENERGY]: 3 * gain });
    assert.deepEqual(mine.layerSources[HEAL], { [`chess:${chess(form)}`]: 3 * gain });
    assert.deepEqual([...sources], [b]);
    assert.equal(h.b.getPlayer('p1').bonds[HEAL].layers, 10 + 3 * gain);
    assert.equal(compactResult(h.b.result()).perPlayer.p1.layerGains[HEAL], 3 * gain, 'the reported result');
    assert.deepEqual(h.b.errors, []);
  }
});

test('the trait also ends a cleared battle, works when she fell, and is off in joint defence', () => {
  const units = [['b', 10, 4], ['x', 10, 5]]; // prettier-ignore
  const bonds = { [HEAL]: active() };
  const run = (opts, act = () => {}) => {
    const h = makeBattle({ data, stage: flatStage(), players: [player('p1', 0, units, bonds)], ...opts });
    h.step();
    act(h);
    return h;
  };
  let h = run({ enemies: [{ key: WALL, time: 0, route: 0 }] }, (own) => own.run(0.5));
  hit(h, h.enemies()[0], 1e9);
  h.runToEnd(5);
  assert.equal(h.b.result().reason, 'cleared');
  assert.equal(h.b.result().perPlayer.p1.layerGains[HEAL], 2);

  h = run({});
  hit(h, h.unit('b'), 1e6);
  h.b.forceEnd('timeout');
  assert.equal(h.b.result().perPlayer.p1.layerGains[HEAL], 1, 'only the survivor');

  h = run({ flags: { layerGainsEnabled: false } });
  h.b.forceEnd('timeout');
  assert.deepEqual(h.b.result().perPlayer.p1.layerGains, {});
});

test('the server accepts the layers of a full board in a client report', () => {
  const gd = new GameData(built.data, 'mode_multi_funny');
  const spec = (chessId) => ({
    kind: 'normal',
    round: 1,
    timeLimit: 60,
    spawns: [],
    flags: { layerGainsEnabled: true },
    players: [{ playerId: 'p1', units: [{ uid: 1, kind: 'chess', chessId, row: 10, col: 4 }], bonds: { [HEAL]: active() } }], // prettier-ignore
  });
  const mine = { killed: 0, total: 0, leaked: [], perfect: true, layerGains: { [HEAL]: 90 }, coins: 0, unitsEnd: [], unitStats: [] }; // prettier-ignore
  const report = { reason: 'cleared', time: 10, perPlayer: { p1: mine } };
  for (const form of ['a', 'b']) {
    const checked = validateClientResult(spec(chess(form)), report, { gd });
    assert.equal(checked.ok, true, checked.reason);
  }
});

test("two players' copies feed their own team, share the ATK bonus and each heal", () => {
  const h = battle(null, {
    players: [
      player('p1', 0, [['b', 10, 4], ['x', 10, 5]], { [HEAL]: active() }), // prettier-ignore
      player('p2', 1, [['c', 10, 6, 'b', 'LEFT']], { [HEAL]: active() }),
    ],
  });
  const [b, x, c] = ['b', 'x', 'c'].map((id) => h.unit(id));
  x.hp = 100;
  const both = [];
  h.b.on('heal', ({ source, target }) => target === x && both.push(source.uid));
  cast(x);
  assert.deepEqual(both.sort(), ['b', 'b', 'c', 'c']);
  cast(b);
  cast(c);
  near(x.s.atk, 140, 'one bonus');
  h.b.forceEnd('timeout');
  const { p1, p2 } = h.b.result().perPlayer;
  assert.deepEqual([p1.layerGains[HEAL], p2.layerGains[HEAL]], [2, 2], '2 survivors × 1, 1 survivor × 2');
  assert.deepEqual(h.b.errors, []);
});

test('two copies of one player trigger the trait separately', () => {
  const h = battle([['b', 10, 4], ['c', 10, 6, 'b']], { bonds: { [HEAL]: active() } }); // prettier-ignore
  h.b.forceEnd('timeout');
  assert.equal(h.b.result().perPlayer.p1.layerGains[HEAL], 2 * 1 + 2 * 2);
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
    battleId: 'huohuo-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 35,
    players: [
      player(
        'p1',
        0,
        [
          [1, 9, 5],
          [2, 9, 4, 'a', 'UP'],
          [3, 10, 4],
        ],
        { [HEAL]: { active: true, tier: 1, count: 2, layers: 0 } },
      ),
    ],
    routes: [{ start: [9, 8], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1046_agent', count: 4, interval: 1, routeIndex: 0 }],
  });
  const events = [];
  for (let i = 0; i < 40 && !host.compactResult(); i++) {
    await host.step(30);
    events.push(...host.battle.drainEvents());
  }
  assert.ok(events.some((e) => e[0] === 'heal'));
  assert.ok(events.some((e) => e[0] === 'skill' && e[2] === 1));
  const own = host.compactResult()?.perPlayer.p1;
  assert.ok(own, 'finished');
  const alive = own.unitsEnd.filter((u) => u.alive).length;
  assert.ok(alive > 0);
  assert.equal(own.layerGains[HEAL], 3 * alive, 'three normal copies, one layer for each survivor');
});
