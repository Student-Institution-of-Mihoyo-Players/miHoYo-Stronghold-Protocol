// Lingsha and her summon Fuyuan, composed without media.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { rosterRewards } from '../helpers/currencyRoster.js';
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
import { officialModeId } from '../../shared/versions.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { give, legalTileFor, makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const A = 'chess_x_hsr_lingsha_one_a';
const E = 'chess_x_hsr_lingsha_one_b';
const TOKEN = 'token_x_hsr_lingsha_fuyuan';
const WALL = 'enemy_lingsha_wall';
const FLYER = 'enemy_lingsha_flyer';
const FRAIL = 'enemy_lingsha_frail';
const OWN = [B('break'), B('healing'), B('xianzhou_fleet')];
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, extraIds = [], version = undefined) {
  const ids = ['currency-protocol', 'hsr-lingsha', ...extraIds];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-lingsha-ci-'));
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
  const set = buildContentSet({ registry, ids, version });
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
  const still = { def: 0, res: 0, speed: 0, atk: 0 };
  data = new DataSource(
    {
      enemies: {
        [WALL]: enemyRec({ key: WALL, hp: 1e6, ...still }),
        [FLYER]: enemyRec({ key: FLYER, hp: 1e6, ...still, motion: 'FLY' }),
        [FRAIL]: enemyRec({ key: FRAIL, hp: 100, ...still }),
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

const lingsha = (uid, row, col, chessId = A) => ({ kind: 'chess', uid, chessId, row, col, dir: 'RIGHT' });
const fuyuan = (uid, ownerUid, row, col) => ({ kind: 'token', tokenId: TOKEN, uid, ownerUid, row, col, dir: 'RIGHT' });

function battle(units, opts = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [{ playerId: 'p1', seat: 0, units, bonds: {} }],
    autoFinish: false,
    ...opts,
  });
  h.step();
  return h;
}
const hold = (...units) => units.forEach((u) => (u.atkCd = 1e6));
const stacks = (u) => u.mem.traitStacks[0].count;
const token = (h, owner) => h.b.allyUnits.find((u) => u.defId === TOKEN && u.ownerUnit === owner && u.alive);
const hurt = (...units) => units.forEach((u) => (u.hp = 100));

test('records of both forms and Fuyuan follow the archive', () => {
  const cells = [45, 33, 43, 53, 54, 55, 35, 34, 36, 46, 56, 44];
  const grid = cells.map((n) => `${Math.floor(n / 10) - 4},${(n % 10) - 4}`).sort();
  for (const [id, hp, atk, def, hp2, atk2, def2] of [
    [A, 1350, 340, 120, 810, 204, 72],
    [E, 1720, 425, 150, 1032, 255, 90],
  ]) {
    const rec = built.data.chess[id];
    assert.deepEqual([rec.name, rec.tier, rec.position, rec.bonds], ['灵砂', 2, 'RANGED', OWN]);
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.aspd, s.blockCnt], [hp, atk, def, 2.5, 100, 1]);
    assert.deepEqual(rec.rangeGrid.map(String).sort(), grid);
    assert.deepEqual(rec.tokens, [TOKEN]);

    const h = battle([lingsha(1, 10, 5, id), fuyuan(2, 1, 10, 6)]);
    const u = h.unit(1);
    assert.deepEqual([u.skill.spCost, u.skill.initSp], [22, 12]);
    const t = token(h, u);
    assert.deepEqual([t.tileR, t.tileC], [10, 6]);
    assert.deepEqual([t.base.maxHp, t.base.atk, t.base.def, t.base.bat, t.base.blockCnt], [hp2, atk2, def2, 1.5, 2]);
    assert.deepEqual(h.b.errors, []);
  }
  const rec = built.data.tokens[TOKEN];
  assert.deepEqual([rec.kind, rec.ownerRange, rec.placeable, rec.rangeGrid], ['summon', true, true, [[0, 0]]]);
});

test('every language covers both forms, the trait and Fuyuan with the same numbers', () => {
  const load = (lang) => JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8')).files;
  const names = { en: 'Lingsha', ja: '霊砂', ko: '영사', 'zh-TW': '靈砂' };
  const numbers = (text) => [...new Set(text.match(/\d+/g) ?? [])].filter((n) => n !== '1').sort();
  for (const [lang, name] of Object.entries(names)) {
    const files = load(lang);
    for (const id of [A, E]) {
      const own = files.chess[id];
      const zh = built.data.chess[id];
      assert.equal(own.name, name);
      assert.deepEqual(numbers(own.skill.desc), ['100', '50'], lang);
      assert.deepEqual(numbers(own.trait.desc), numbers(zh.trait.desc), lang);
      assert.match(own.trait.stacks['mellow-drunk'], /\{count\}/);
      assert.deepEqual(numbers(files.garrisons[zh.garrisonIds[0]].desc), ['2'], lang);
      assert.match(files.tokens[TOKEN].variants[id].talents[0].desc, /10/);
    }
    assert.ok(files.tokens[TOKEN].name && files.tokens[TOKEN].desc);
  }
});

test('basic attacks heal one ally in range for 50% ATK and never splash', () => {
  for (const [id, amount] of [
    [A, 170],
    [E, 212.5],
  ]) {
    const h = battle([lingsha(1, 10, 5, id), lingsha(2, 10, 6), lingsha(3, 11, 6), lingsha(4, 10, 9)]);
    const [healer, first, second, far] = [1, 2, 3, 4].map((uid) => h.unit(uid));
    hold(first, second, far);
    first.hp = 100;
    second.hp = 200;
    far.hp = 50;
    healer.atkCd = 0;
    h.runUntil(() => first.hp > 100, 2);
    near(first.hp, 100 + amount, 'the lowest HP ratio in range');
    assert.deepEqual([second.hp, far.hp], [200, 50], 'neighbours and allies out of range get nothing');
  }
});

test('the tenth Toughness Reduction in range clears the stacks and heals everyone in range', () => {
  const h = battle([lingsha(1, 10, 5), lingsha(2, 10, 6), lingsha(3, 10, 9), lingsha(4, 12, 6, E)]);
  const [u, ally, far, elite] = [1, 2, 3, 4].map((uid) => h.unit(uid));
  hold(u, ally, far, elite);
  const inside = h.spawn(WALL, { pos: [11, 7] });
  const outside = h.spawn(WALL, { pos: [10, 1] });
  h.step();
  hurt(u, ally, far);
  h.b.reduceToughness(far, outside, 1);
  assert.equal(stacks(u), 0, 'an enemy out of range does not count');
  for (let i = 0; i < 9; i++) h.b.reduceToughness(far, inside, 1);
  assert.deepEqual([stacks(u), stacks(elite)], [9, 9], 'any source counts, each copy on its own');
  assert.deepEqual([u.hp, ally.hp, far.hp], [100, 100, 100], 'nine stacks are not enough');
  ally.mem.traitStacks[0].count = 0; // the ally is a Lingsha too: keep her own heal out of this
  h.b.reduceToughness(far, inside, 1);
  assert.equal(stacks(u), 0);
  assert.deepEqual([u.hp, ally.hp, far.hp], [270, 270, 100], '50% of 340 ATK in range only');
  assert.equal(u.mem.traitStacks[0].id, 'mellow-drunk');

  // A broken enemy prevents the reduction, so it gives nothing.
  h.b.reduceToughness(far, inside, 1e6);
  assert.ok(inside.toughnessRecovering);
  const held = stacks(u);
  h.b.reduceToughness(far, inside, 1);
  assert.equal(stacks(u), held);
  assert.deepEqual(h.b.errors, []);
});

test('the skill hits every enemy in range, reduces Toughness, heals once and feeds the Talent', () => {
  const h = battle([lingsha(1, 10, 5), lingsha(2, 10, 6)]);
  const [u, ally] = [h.unit(1), h.unit(2)];
  hold(u, ally);
  hurt(u, ally);
  u.skill.setSpTotal(22);
  h.run(1);
  assert.equal(u.skill.activations, 0, 'injured allies alone never trigger it');
  assert.ok(!u.skill.activate('test'), 'and it cannot start without an enemy in range');
  const wall = h.spawn(WALL, { pos: [9, 7] });
  const flyer = h.spawn(FLYER, { pos: [11, 5] });
  const frail = h.spawn(FRAIL, { pos: [10, 7] });
  const far = h.spawn(WALL, { pos: [10, 1] });
  h.runUntil(() => u.skill.activations > 0, 1);
  assert.equal(u.skill.activations, 1);
  for (const e of [wall, flyer]) {
    near(1e6 - e.hp, 340, '100% ATK');
    near(e.toughnessMax - e.toughness, 50, 'Toughness');
  }
  assert.equal(frail.alive, false);
  assert.deepEqual([far.hp, far.toughness], [1e6, far.toughnessMax]);
  assert.equal(stacks(u), 2, 'the defeated enemy has no Toughness left to reduce');
  assert.deepEqual([u.hp, ally.hp], [270, 270], 'one heal, stacks kept');
  u.skill.setSpTotal(22);
  h.run(3.8);
  assert.equal(u.skill.activations, 1, '4s cooldown');
  h.run(0.5);
  assert.equal(u.skill.activations, 2);
  assert.equal(stacks(u), 4);

  // Crossing the threshold inside a cast adds the Talent heal to the skill heal.
  u.mem.traitStacks[0].count = 9;
  hurt(u, ally);
  assert.ok(u.skill.activate('test', { free: true, extra: true }));
  assert.deepEqual([u.hp, ally.hp], [440, 440]);
  assert.equal(stacks(u), 1);
  assert.deepEqual(h.b.errors, []);
});

test('stacks restart after a retreat and a retreated Lingsha neither stacks nor heals', () => {
  const h = battle([lingsha(1, 10, 5), lingsha(2, 10, 9)]);
  const [u, other] = [h.unit(1), h.unit(2)];
  hold(u, other);
  const e = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  for (let i = 0; i < 6; i++) h.b.reduceToughness(other, e, 1);
  assert.equal(stacks(u), 6);
  h.b.retreat(u);
  h.b.reduceToughness(other, e, 1);
  assert.equal(stacks(u), 0);
  assert.ok(h.b.redeploy(u, { free: true }));
  hold(u);
  h.step();
  h.b.reduceToughness(other, e, 1);
  assert.equal(stacks(u), 1);
  assert.deepEqual(h.b.errors, []);
});

test('Fuyuan strikes its own tile only, blocks two and reduces 10 Toughness per hit', () => {
  const h = battle([lingsha(1, 10, 5), fuyuan(2, 1, 10, 6)]);
  const u = h.unit(1);
  const t = token(h, u);
  hold(u);
  const beside = h.spawn(WALL, { pos: [11, 6] });
  h.run(3);
  assert.equal(beside.hp, 1e6, 'the next tile is out of reach');
  const on = h.spawn(WALL, { pos: [10, 6] });
  h.runUntil(() => on.hp < 1e6, 3);
  near(1e6 - on.hp, 204, '100% of its own ATK');
  near(on.toughnessMax - on.toughness, 10, 'Toughness');
  assert.equal(stacks(u), 1, 'its reduction feeds the Talent');
  h.run(1.55);
  near(1e6 - on.hp, 408, 'one hit per 1.5s');
  near(on.toughnessMax - on.toughness, 20, 'once per hit');
  assert.deepEqual(h.b.errors, []);

  // Healed by her Talent like any ally, and it can be hit and defeated.
  t.hp = 100;
  u.mem.traitStacks[0].count = 9;
  h.b.reduceToughness(u, on, 1);
  near(t.hp, 270, 'healed');
  h.b.dealDamage({ source: on, target: t, type: 'true', amount: 1e6 });
  assert.equal(t.alive, false);
  h.run(5);
  assert.equal(token(h, u), undefined, 'it does not return by itself');
  u.skill.setSpTotal(22);
  h.step(2);
  assert.equal(u.skill.activations, 1);
  const back = token(h, u);
  assert.deepEqual([back.tileR, back.tileC, back.hp], [10, 6, 810], 'her skill brings it back to its tile');
  assert.ok(u.skill.activate('test', { free: true, extra: true }));
  assert.equal(token(h, u), back, 'a living Fuyuan stays');
  assert.deepEqual(h.b.errors, []);
});

test('two walking enemies are blocked on the tile of Fuyuan, a third passes', () => {
  const h = battle([lingsha(1, 12, 5), fuyuan(2, 1, 11, 6)]);
  const u = h.unit(1);
  hold(u, token(h, u));
  const blocked = [];
  h.b.on('blocked', ({ blocker, enemy }) => blocker.defId === TOKEN && blocked.push(enemy));
  for (let i = 0; i < 3; i++) h.spawn('enemy_1001_bigbo', { path: { start: [11, 8], end: [11, 0] }, pos: [11, 8] });
  h.run(8);
  assert.equal(new Set(blocked).size, 2);
});

test('Fuyuan leaves with its own Lingsha only and stays away after a redeploy', () => {
  for (const how of ['retreat', 'death']) {
    const h = battle([], {
      players: ['p1', 'p2'].map((playerId, i) => ({
        playerId,
        seat: i,
        units: [lingsha(1 + i * 10, 10, 5 + i * 3, i ? E : A), fuyuan(2 + i * 10, 1 + i * 10, 10, 6 + i * 3)],
        bonds: {},
      })),
    });
    const [u, v] = [h.unit(1), h.unit(11)];
    assert.ok(token(h, u) && token(h, v));
    if (how === 'retreat') h.b.retreat(u);
    else h.b.dealDamage({ source: h.spawn(WALL, { pos: [9, 1] }), target: u, type: 'true', amount: 1e6 });
    assert.equal(u.deployed && u.alive, false);
    h.step(2);
    assert.equal(token(h, u), undefined);
    assert.ok(token(h, v), "the other player's Fuyuan stays");
    assert.ok(h.b.redeploy(u, { free: true }));
    h.run(1);
    assert.equal(token(h, u), undefined);
    assert.deepEqual(h.b.errors, []);
  }
});

function match(t, set = built) {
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
  return h;
}

test('prep gives one Fuyuan that only fits ground tiles in her range', (t) => {
  const h = match(t);
  const ps = h.ps('p_0');
  ps.board.clear();
  ps.hand.fill(null);
  ps.temp.fill(null);
  ps.recompute();
  const move = (uid, row, col) => h.m.handle('p_0', { t: 'g.move', uid, to: { area: 'board', row, col } });
  const owner = give(h.m, ps, A);
  assert.deepEqual(move(owner.uid, 10, 5), { ok: true });
  const held = () => [...ps.hand, ...ps.temp].filter((p) => p?.id === TOKEN);
  assert.equal(held().length, 1);
  const [piece] = held();
  assert.equal(ps.summonRange(piece).has('10,7'), true);
  assert.equal(ps.summonRange(piece).has('10,8'), false);
  assert.equal(move(piece.uid, 10, 8).error, 'BAD_TILE');
  assert.deepEqual(move(piece.uid, 10, 6), { ok: true });
  assert.equal(held().length, 0);
});

/** Layers the prep end adds, without what the match itself adds when no equipment was gained. */
function gains(h, ps) {
  const run = (equips) => {
    if (equips) ps.round.gainedEquips = equips;
    else delete ps.round.gainedEquips;
    const start = { ...ps.layers };
    h.m.dispatch(ps, 'onPrepEnd', {});
    return Object.fromEntries(h.m.gd.bondIds.map((id) => [id, (ps.layers[id] ?? 0) - (start[id] ?? 0)]));
  };
  const idle = run(0);
  const got = run(3);
  return Object.fromEntries(h.m.gd.bondIds.map((id) => [id, got[id] - idle[id]]).filter(([, n]) => n));
}

test('gaining equipment adds two layers to her own or, for the elite, to all active bonds', (t) => {
  for (const form of [A, E]) {
    const h = match(t);
    const ps = h.ps('p_0');
    const extra = B('elation');
    const active = [B('break'), extra];
    for (const id of active)
      assert.equal(h.m.handle('p_0', { t: 'g.test', cmd: 'bond', args: { id, layers: 5, count: 5 } }).ok, true);
    const piece = give(h.m, ps, form, 'hand');
    assert.deepEqual(gains(h, ps), {}, 'nothing from the bench');
    ps.hand[ps.hand.indexOf(piece)] = null;
    give(h.m, ps, form, 'board', legalTileFor(h.m, ps, form));
    const on = h.m.gd.bondIds.filter((id) => ps.bonds[id]?.active);
    assert.ok(active.every((id) => on.includes(id)));
    assert.ok(!on.includes(B('healing')), 'her other bonds are not active');
    const want = form === A ? on.filter((id) => OWN.includes(id)) : on;
    assert.deepEqual(gains(h, ps), Object.fromEntries(want.map((id) => [id, 2])));
  }
});

test('a real equipment gain counts, and the next round starts without it', (t) => {
  const h = match(t);
  const ps = h.ps('p_0');
  assert.ok(!ps.round.gainedEquips);
  const equip = Object.values(built.data.items).find((i) => i.itemType === 'EQUIP' && !i.isGolden);
  assert.ok(ps.acquireItem(equip.id));
  assert.equal(ps.round.gainedEquips, 1);
  ps.startRound(2);
  assert.ok(!ps.round.gainedEquips);
});

test('Galactic Voyager repeats the prep-end trait at three members', (t) => {
  const set = compose(
    'trusted',
    ['currency-roster-test', ...rosterRewards, 'hsr-fugue', 'hsr-boothill'],
    'act3autochess@V3_1',
  );
  const h = match(t, set);
  const ps = h.ps('p_0');
  const voyager = B('stellar_travelers');
  const others = Object.values(set.data.chess).filter(
    (c) => c.bonds?.includes(voyager) && !c.isGolden && c.chessId !== A,
  );
  const put = (id) => give(h.m, ps, id, 'board', legalTileFor(h.m, ps, id));
  assert.equal(h.m.handle('p_0', { t: 'g.test', cmd: 'bond', args: { id: B('break'), layers: 5, count: 5 } }).ok, true);
  put(A);
  for (const c of others.slice(0, 3)) put(c.chessId);
  assert.equal(ps.bonds[voyager].tier, 2);
  const uid = [...ps.board.values()].find((p) => p.id === A).uid;
  const run = (equips) => {
    if (equips) ps.round.gainedEquips = equips;
    else delete ps.round.gainedEquips;
    const start = ps.layers[B('break')];
    const ev = { round: h.m.round, voyager: { uids: [] } };
    h.m.dispatch(ps, 'onPrepEnd', ev);
    return [ps.layers[B('break')] - start, ev.voyager.uids.includes(uid)];
  };
  const [idle, quiet] = run(0);
  assert.equal(quiet, false);
  const [all, announced] = run(1);
  assert.deepEqual([all - idle, announced], [4, true]);
});

test('Lingsha and Fuyuan fight in the SES sandbox', async (t) => {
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
    battleId: 'lingsha-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 40,
    players: [{ playerId: 'p1', seat: 0, units: [lingsha(1, 10, 4), fuyuan(2, 1, 9, 5)], bonds: {} }],
    routes: [{ start: [9, 9], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 4, interval: 1, routeIndex: 0 }],
  });
  let casts = 0;
  let most = 0;
  let units = [];
  for (let i = 0; i < 20; i++) {
    const { snap } = await host.step(30);
    if (snap.traitStacks?.[0]) most = Math.max(most, snap.traitStacks[0][2]);
    if (!units.length) units = host.battle.fieldMeta().units.map((u) => u.defId);
    casts += host.battle.drainEvents().filter((e) => e[0] === 'skill' && e[2] === 1).length;
  }
  assert.ok(units.includes(TOKEN));
  assert.ok(casts >= 1, 'the skill casts');
  assert.ok(most >= 1, 'Mellow Drunk stacks reach the snapshot');
});
