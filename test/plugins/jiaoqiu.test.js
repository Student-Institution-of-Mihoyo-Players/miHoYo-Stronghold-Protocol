// Jiaoqiu: attack speed aura, Ashen Roast and the prep-start trait, composed without media.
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
import { officialModeId } from '../../shared/versions.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { give, legalTileFor, makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const A = 'chess_x_hsr_jiaoqiu_one_a';
const E = 'chess_x_hsr_jiaoqiu_one_b';
const WALL = 'enemy_jiaoqiu_wall';
const FLYER = 'enemy_jiaoqiu_flyer';
const OWN = [B('area_attack'), B('damage_over_time'), B('xianzhou_fleet')];
const CINDER = 'plugin:hsr-jiaoqiu:cinder';
const DOT = 'plugin:hsr-jiaoqiu:dot';
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, extraIds = [], version = undefined) {
  const ids = ['currency-protocol', 'hsr-jiaoqiu', ...extraIds];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-jiaoqiu-ci-'));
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

const jiaoqiu = (uid, row, col, chessId = A) => ({ kind: 'chess', uid, chessId, row, col, dir: 'RIGHT' });
const bond = (count, layers = 0) => ({ active: true, tier: count >= 5 ? 3 : count - 1, count, layers });
const aoe = (count = 2) => ({ [B('area_attack')]: bond(count) });

function battle(units, { bonds = {}, ...opts } = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [{ playerId: 'p1', seat: 0, units, bonds }],
    autoFinish: false,
    ...opts,
  });
  h.step();
  return h;
}
const hold = (...units) => units.forEach((u) => (u.atkCd = 1e9));
const cast = (u) => assert.ok(u.skill.activate('test', { free: true, extra: true }));
const count = (e, key) => e.buffs.filter((b) => b.key === key).length;
const debuff = (h, source, target, key = 'test:debuff') =>
  h.b.addBuff(target, { key, source, duration: 1, mods: { defPct: -0.1 }, tags: ['debuff'] });

test('manifest and records match the archive in both forms', () => {
  for (const [id, hp, atk, def, trait] of [
    [A, 1400, 280, 130, [2, 6]],
    [E, 1780, 350, 160, [4, 12]],
  ]) {
    const rec = built.data.chess[id];
    assert.deepEqual([rec.name, rec.tier, rec.position, rec.attackKind], ['椒丘', 3, 'RANGED', 'ranged']);
    assert.deepEqual([rec.stats.maxHp, rec.stats.atk, rec.stats.def], [hp, atk, def]);
    assert.deepEqual([rec.stats.bat, rec.stats.blockCnt, rec.dmgType], [1.8, 1, 'arts']);
    assert.deepEqual([...rec.bonds].sort(), [...OWN].sort());
    const tiles = rec.rangeGrid.map((c) => c.join()).sort();
    assert.deepEqual(tiles, [-1, 0, 1].flatMap((r) => [0, 1, 2, 3].map((c) => `${r},${c}`)).sort());
    assert.deepEqual([rec.skill.spCost, rec.skill.initSp], [22, 2]);
    const garrison = built.data.garrisons[rec.garrisonIds[0]];
    assert.equal(garrison.eventType, 'SERVER_PREP_START');
    assert.deepEqual([garrison.bb.layer, garrison.bb.max], trait);
  }
});

test('every language covers both forms and the trait with the same numbers', () => {
  const names = { en: 'Jiaoqiu', ja: '椒丘', ko: '초구', 'zh-TW': '椒丘' };
  const numbers = (text) => [...new Set(text.match(/\d+/g) ?? [])].filter((n) => n !== '1').sort();
  for (const [lang, name] of Object.entries(names)) {
    const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
    for (const id of [A, E]) {
      const own = files.chess[id];
      const zh = built.data.chess[id];
      assert.equal(own.name, name);
      assert.deepEqual(numbers(own.skill.desc), numbers(zh.skill.desc), lang);
      assert.deepEqual(numbers(own.trait.desc), numbers(zh.trait.desc), lang);
      const g = zh.garrisonIds[0];
      assert.deepEqual(numbers(files.garrisons[g].desc), numbers(built.data.garrisons[g].desc), lang);
    }
  }
});

test('the basic attack hits one enemy for 100% ATK, flyers first', () => {
  for (const [id, atk] of [
    [A, 280],
    [E, 350],
  ]) {
    const h = battle([jiaoqiu(1, 10, 5, id)]);
    const wall = h.spawn(WALL, { pos: [10, 6] });
    const flyer = h.spawn(FLYER, { pos: [10, 7] });
    h.runUntil(() => flyer.hp < 1e6, 3);
    near(1e6 - flyer.hp, atk, '100% ATK');
    assert.equal(wall.hp, 1e6);
  }
});

test('the skill applies Ashen Roast and ten DoT ticks of 50% ATK to everyone in range', () => {
  for (const [id, atk] of [
    [A, 280],
    [E, 350],
  ]) {
    const h = battle([jiaoqiu(1, 10, 5, id)]);
    const u = h.unit(1);
    hold(u);
    u.skill.setSpTotal(22);
    h.run(1);
    assert.equal(u.skill.activations, 0, 'it waits for an enemy');
    const wall = h.spawn(WALL, { pos: [9, 8] });
    const flyer = h.spawn(FLYER, { pos: [11, 5] });
    const far = h.spawn(WALL, { pos: [10, 1] });
    h.runUntil(() => u.skill.activations > 0, 1);
    for (const e of [wall, flyer]) assert.deepEqual([count(e, CINDER), count(e, DOT)], [1, 1]);
    assert.deepEqual([far.buffs.length, wall.hp], [0, 1e6], 'no direct damage');
    u.skill.setSpTotal(22);
    h.run(9.5);
    assert.equal(u.skill.activations, 1, '10s cooldown');
    near(1e6 - wall.hp, 9 * atk * 0.5, 'one tick a second');
    assert.equal(count(wall, CINDER), 1);
    u.skill.setSpTotal(0);
    h.run(0.8);
    for (const e of [wall, flyer]) {
      near(1e6 - e.hp, 10 * atk * 0.5, 'ten ticks');
      assert.deepEqual([count(e, CINDER), count(e, DOT)], [0, 0]);
    }
    u.skill.setSpTotal(22);
    h.run(0.5);
    assert.equal(u.skill.activations, 2, 'ready again after the cooldown');
    assert.deepEqual(h.b.errors, []);
  }
});

test('only enemies in range with a DoT attack 20% slower', () => {
  const h = battle([jiaoqiu(1, 10, 5), jiaoqiu(2, 11, 5, E)]);
  const [u, v] = [h.unit(1), h.unit(2)];
  hold(u, v);
  const inside = h.spawn(WALL, { pos: [10, 7] });
  const clean = h.spawn(WALL, { pos: [10, 6] });
  const outside = h.spawn(WALL, { pos: [10, 1] });
  const dot = (e, ticks) => h.b.applyDot(e, { key: 'test:dot', source: v, amount: 1, ticks });
  const speeds = () => [inside, clean, outside].map((e) => e.s.aspd);
  h.step();
  assert.deepEqual(speeds(), [100, 100, 100]);
  dot(inside, 3);
  dot(outside, 3);
  h.run(0.6);
  assert.deepEqual(speeds(), [80, 100, 100], 'a DoT from anyone counts and copies do not stack');
  // The holder leaves: the other copy keeps it up. Without either it ends.
  h.b.retreat(u);
  h.run(0.6);
  assert.equal(inside.s.aspd, 80);
  h.b.retreat(v);
  h.run(0.6);
  assert.equal(inside.s.aspd, 100);
  assert.ok(h.b.redeploy(u, { free: true }));
  hold(u);
  h.run(0.6);
  assert.equal(inside.s.aspd, 80);
  h.run(4);
  assert.equal(inside.s.aspd, 100, 'the DoT ended');
  dot(clean, 30);
  h.run(0.6);
  assert.equal(clean.s.aspd, 80);
  clean.x = 1;
  h.run(0.6);
  assert.equal(clean.s.aspd, 100, 'out of range');
  assert.deepEqual(h.b.errors, []);
});

test('two copies stay inside the script budget through a five-minute battle', () => {
  const h = battle([jiaoqiu(1, 10, 5), jiaoqiu(2, 11, 5)], { bonds: aoe(5), timeLimit: 400 });
  for (const col of [6, 7, 8]) h.spawn(WALL, { pos: [10, col], mods: { hpMul: 1e6 } });
  h.run(300);
  assert.ok(h.unit(1).skill.activations > 5);
  assert.deepEqual(h.b.errors, []);
});

test('a friendly unit that applies a debuff to an enemy with Ashen Roast is healed for 20% of his ATK', () => {
  for (const id of [A, E]) {
    const h = battle([jiaoqiu(1, 10, 5, id), jiaoqiu(2, 12, 1)], { bonds: aoe() });
    const [u, ally] = [h.unit(1), h.unit(2)];
    hold(u, ally);
    const enemy = h.spawn(WALL, { pos: [10, 7] });
    const other = h.spawn(WALL, { pos: [9, 1] });
    h.step();
    u.hp = ally.hp = 100;
    debuff(h, ally, enemy);
    assert.equal(ally.hp, 100, 'no Ashen Roast yet');
    cast(u);
    h.step(3);
    assert.equal(u.hp, 100, 'neither his cast nor his talent heals him');
    const heal = u.s.atk * 0.2;
    debuff(h, ally, enemy);
    near(ally.hp, 100 + heal, '20% of his ATK, wherever the applier stands');
    h.b.applyStatus(enemy, 'stun', { source: ally, duration: 1 });
    near(ally.hp, 100 + 2 * heal, 'statuses count');
    h.b.applyDot(enemy, { key: 'test:dot', source: ally, amount: 1, ticks: 1 });
    near(ally.hp, 100 + 3 * heal, 'DoT counts');
    debuff(h, ally, other);
    debuff(h, null, enemy);
    debuff(h, other, enemy);
    h.b.addBuff(enemy, { key: 'test:buff', source: ally, tags: ['notDebuff'] });
    near(ally.hp, 100 + 3 * heal, 'unmarked enemies, no applier, enemies and buffs do not');
    assert.equal(u.hp, 100);
    debuff(h, u, enemy);
    near(u.hp, 100 + heal, 'his own later debuffs do');
    cast(u);
    near(u.hp, 100 + heal, 'a repeat cast on a marked enemy does not');
    assert.equal(count(enemy, CINDER), 1);

    const healed = ally.hp;
    h.b.retreat(u);
    debuff(h, ally, enemy);
    near(ally.hp, healed, 'nothing while he is away');
    assert.ok(h.b.redeploy(u, { free: true }));
    h.b.kill(ally);
    const events = [];
    h.b.on('heal', (e) => events.push(e));
    debuff(h, ally, enemy);
    assert.deepEqual(events, [], 'a fallen applier gets nothing');
    assert.deepEqual(h.b.errors, []);
  }
});

test('two players with a copy each: one heal per debuff, paid by the higher ATK', () => {
  const h = battle([], {
    players: ['p1', 'p2'].map((playerId, i) => ({
      playerId,
      seat: i,
      units: [jiaoqiu(1 + i, 10 + i, 5, i ? E : A)],
      bonds: aoe(),
    })),
  });
  const [u, v] = [h.unit(1), h.unit(2)];
  hold(u, v);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  u.hp = v.hp = 100;
  cast(u);
  assert.deepEqual([u.hp, v.hp], [100, 100]);
  cast(v);
  near(v.hp, 100 + 2 * 0.2 * u.s.atk, 'his DoT and his Ashen Roast on an enemy marked by the other copy');
  assert.equal(u.hp, 100);
  assert.equal(count(enemy, CINDER), 2);
  debuff(h, u, enemy);
  const paid = 0.2 * v.s.atk;
  near(u.hp, 100 + paid, 'the elite pays');
  h.b.retreat(v);
  debuff(h, u, enemy);
  near(u.hp, 100 + paid + 0.2 * u.s.atk, 'then the copy still on the field');
  assert.deepEqual(h.b.errors, []);
});

test('AoE ATK spreads his debuffs and lengthens them at five members', () => {
  const h = battle([jiaoqiu(1, 10, 5), jiaoqiu(2, 12, 1)], { bonds: aoe(5) });
  const [u, ally] = [h.unit(1), h.unit(2)];
  hold(u, ally);
  const from = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  cast(u);
  const cinder = from.findBuff(CINDER);
  assert.equal(cinder.duration, 12.5);
  const to = h.spawn(WALL, { pos: [10, 8] });
  h.run(2);
  const chance = h.b.rng.chance.bind(h.b.rng);
  const pick = h.b.rng.pick.bind(h.b.rng);
  let key = CINDER;
  h.b.rng.chance = (p) => p === 0.2 || chance(p);
  h.b.rng.pick = (list) => (Array.isArray(list[0]) ? list.find(([k]) => k === key) : pick(list));
  const hit = () => h.b.dealDamage({ source: u, target: from, type: 'arts', amount: 1, isAttack: true });
  u.hp = 100;
  hit();
  assert.equal(count(to, CINDER), 1);
  near(to.findBuff(CINDER).timeLeft, from.findBuff(CINDER).timeLeft, 'the remaining time');
  assert.equal(u.hp, 100, 'the first Ashen Roast on an enemy heals nobody');
  key = DOT;
  hit();
  assert.equal(count(to, DOT), 1);
  near(u.hp, 100 + 0.2 * u.s.atk, 'a spread DoT heals its original applier');
  h.run(0.6);
  assert.equal(to.s.aspd, 80);
  assert.deepEqual(h.b.errors, []);
});

test('Damage over Time triggers the fresh DoT at once and adds two seconds at five members', () => {
  const h = battle([jiaoqiu(1, 10, 5)], { bonds: { [B('damage_over_time')]: bond(5) } });
  const u = h.unit(1);
  hold(u);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  cast(u);
  near(1e6 - enemy.hp, 140 * 1.02, 'one trigger, with the bond exposure');
  h.run(10.5);
  assert.deepEqual([count(enemy, CINDER), count(enemy, DOT)], [0, 1]);
  h.run(2);
  assert.equal(count(enemy, DOT), 0);
  near(1e6 - enemy.hp, 13 * 140 * 1.02, 'twelve ticks and the trigger');
  assert.deepEqual(h.b.errors, []);
});

test('the heal also works without the AoE ATK bond', () => {
  const h = battle([jiaoqiu(1, 10, 5), jiaoqiu(2, 12, 1)]);
  const [u, ally] = [h.unit(1), h.unit(2)];
  hold(u, ally);
  const enemy = h.spawn(WALL, { pos: [10, 7] });
  h.step();
  cast(u);
  ally.hp = 100;
  debuff(h, ally, enemy);
  near(ally.hp, 156, '20% of 280');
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

test('prep start adds layers per equipped operator on the board, with a cap per round', (t) => {
  for (const [form, per, cap] of [
    [A, 2, 6],
    [E, 4, 12],
  ]) {
    const h = match(t);
    const ps = h.ps('p_0');
    ps.board.clear();
    ps.hand.fill(null);
    ps.recompute();
    const active = [B('area_attack'), B('elation')];
    for (const id of active)
      assert.equal(h.m.handle('p_0', { t: 'g.test', cmd: 'bond', args: { id, layers: 5, count: 5 } }).ok, true);
    const equip = Object.values(built.data.items).find((i) => i.itemType === 'EQUIP' && !i.isGolden).itemId;
    const wear = (piece) => piece.items.push(ps.newPiece('item', equip));
    const start = () => {
      const before = { ...ps.layers };
      h.m.dispatch(ps, 'onPrepStart', { round: h.m.round });
      return Object.fromEntries(
        [...OWN, B('elation')].map((id) => [id, (ps.layers[id] ?? 0) - (before[id] ?? 0)]).filter(([, n]) => n),
      );
    };
    const other = Object.values(built.data.chess).find(
      (c) => !c.isGolden && c.visible && c.charId !== built.data.chess[A].charId,
    );

    const bench = give(h.m, ps, form, 'hand');
    wear(bench);
    assert.deepEqual(start(), {}, 'nothing from the bench');
    ps.hand[ps.hand.indexOf(bench)] = null;
    const me = give(h.m, ps, form, 'board', legalTileFor(h.m, ps, form));
    const benched = give(h.m, ps, other.chessId, 'hand');
    wear(benched);
    assert.deepEqual(start(), {}, 'nobody on the board has equipment');
    wear(me);
    wear(me);
    assert.deepEqual(start(), { [B('area_attack')]: per }, 'counts operators, own active bonds only');
    const second = give(h.m, ps, other.chessId, 'board', legalTileFor(h.m, ps, other.chessId));
    wear(second);
    assert.deepEqual(start(), { [B('area_attack')]: 2 * per });
    assert.deepEqual(start(), {}, `the cap of ${cap} is reached`);
    h.m.round++;
    for (let i = 0; i < 2; i++) wear(give(h.m, ps, other.chessId, 'board', legalTileFor(h.m, ps, other.chessId)));
    assert.deepEqual(start(), { [B('area_attack')]: cap }, 'four operators stop at the cap in a new round');
  }
});

test('Jiaoqiu fights in the SES sandbox', async (t) => {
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
    battleId: 'jiaoqiu-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 40,
    players: [{ playerId: 'p1', seat: 0, units: [jiaoqiu(1, 10, 4)], bonds: {} }],
    routes: [{ start: [9, 9], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 12, interval: 3, routeIndex: 0 }],
  });
  let casts = 0;
  let dots = 0;
  for (let i = 0; i < 40; i++) {
    await host.step(30);
    for (const e of host.battle.drainEvents()) {
      if (e[0] === 'skill' && e[2] === 1) casts++;
      if (e[0] === 'status' && e[2] === CINDER && e[3] === 1) dots++;
    }
  }
  assert.ok(casts >= 1, 'the skill casts');
  assert.ok(dots >= 1, 'Ashen Roast reaches the replay');
});
