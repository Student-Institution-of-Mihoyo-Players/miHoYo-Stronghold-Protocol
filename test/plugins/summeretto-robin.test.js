// Robin • Summeretto, composed without media: Ambience, the roaming Clear Sky Musicians, her skill and her refresh trait.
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
import { COLS } from '../../server/sim/constants.js';
import { UF } from '../../shared/constants.js';
import { officialModeId } from '../../shared/versions.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { give, legalTileFor, makeMatch } from '../match/harness.js';

const IDS = ['currency-protocol', 'hsr-summeretto-robin'];
const CHESS = 'chess_x_hsr_summeretto_robin_one_';
const TOKEN = 'token_x_hsr_summeretto_robin_musician';
const B = (name) => `bond_x_currency_protocol_${name}`;
const WALL = 'enemy_robin_wall';
const WALKER = 'enemy_robin_walker';
const HITTER = 'enemy_robin_hitter';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-summeretto-robin-'));
  temp.push(dir);
  const pluginsDir = path.join(dir, 'plugins');
  const pins = {};
  for (const id of IDS) {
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
  const set = buildContentSet({ registry, ids: IDS });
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
      enemies: {
        [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 1000, res: 0, speed: 0, atk: 0 }),
        [WALKER]: enemyRec({ key: WALKER, hp: 1e6, def: 0, res: 0, speed: 0.4, atk: 0 }),
        [HITTER]: enemyRec({ key: HITTER, hp: 1e6, def: 0, res: 0, speed: 0, atk: 90 }),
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

const at = (uid, row, col, form = 'a') => ({
  kind: 'chess',
  uid,
  chessId: CHESS + form,
  row,
  col,
  dir: 'RIGHT',
});

function battle(units, opts = {}) {
  const players = opts.players ?? [{ playerId: 'p1', seat: 0, units, bonds: opts.bonds ?? {} }];
  const h = makeBattle({ data, stage: flatStage(), ...opts, players });
  h.step();
  return h;
}

const ambience = (u) => u.mem.traitStacks[0].count;
const band = (h, owner) => h.b.allyUnits.filter((u) => u.defId === TOKEN && u.alive && u.ownerUnit === owner);
/** Let `unit` make `n` counted basic attacks, one each new second. */
function strum(h, unit, n) {
  for (let i = 0; i < n; i++) {
    h.b.emit('attack', { attacker: unit, targets: [], isSkill: false });
    h.b.emit('attack', { attacker: unit, targets: [], isSkill: false });
    h.step(31);
  }
}
/** Gather `n` layers at once through separate seconds of the same unit, without passing time. */
function gather(h, robin, n) {
  const { seconds } = robin.mem.summerettoRobin;
  for (let i = 0; i < n; i++) {
    seconds.clear();
    h.b.emit('attack', { attacker: robin, targets: [], isSkill: false });
  }
}

test('both forms, the musicians and every language are complete', () => {
  const expected = { a: [1150, 320, 95, 345, 48, 48, 2], b: [1480, 395, 120, 444, 59, 60, 4] };
  const token = built.data.tokens[TOKEN];
  const texts = Object.fromEntries(
    ['en', 'ja', 'ko', 'zh-TW'].map((lang) => [
      lang,
      JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8')).files,
    ]),
  );
  const numbers = (text) =>
    [...new Set(text.replace(/【.*?】/g, '').match(/\d+(\.\d+)?/g) ?? [])].filter((n) => n !== '1').sort();
  for (const form of ['a', 'b']) {
    const rec = built.data.chess[CHESS + form];
    const [maxHp, atk, def, tHp, tAtk, tDef, layers] = expected[form];
    assert.deepEqual([rec.stats.maxHp, rec.stats.atk, rec.stats.def], [maxHp, atk, def]);
    assert.deepEqual([rec.stats.bat, rec.stats.blockCnt, rec.tier, rec.position], [1.7, 1, 2, 'RANGED']);
    assert.deepEqual(rec.bonds, ['energy', 'summon', 'ten_thousand_stars'].map(B));
    assert.equal(rec.rangeGrid.length, 16);
    assert.deepEqual([rec.skill.spCost, rec.skill.initSp, rec.skill.duration], [20, 4, 9]);
    const stats = token.variants[CHESS + form].stats ?? token.stats;
    assert.deepEqual(
      [stats.maxHp, stats.atk, stats.def, stats.bat, stats.blockCnt],
      [tHp, tAtk, tDef, 1.8, 1],
      'musician',
    );
    const [gid] = rec.garrisonIds;
    assert.equal(built.data.garrisons[gid].bb.layer, layers);
    for (const [lang, files] of Object.entries(texts)) {
      const own = files.chess[CHESS + form];
      assert.ok(own.name && own.skill.name && own.trait.stacks.ambience.includes('{count}'), lang);
      assert.deepEqual(numbers(own.skill.desc), numbers(rec.skill.desc), `${lang} skill`);
      assert.deepEqual(numbers(own.trait.desc), numbers(rec.trait.desc), `${lang} talent`);
      assert.deepEqual(numbers(files.garrisons[gid].desc), numbers(built.data.garrisons[gid].desc), `${lang} trait`);
      assert.ok(files.tokens[TOKEN].name && files.tokens[TOKEN].variants[CHESS + form].talents[0].desc, lang);
    }
  }
});

test('basic attacks give 1 layer, casts 2, at most 2 a second from each unit in range', () => {
  const h = battle([at('r', 10, 5), at('close', 10, 6), at('far', 12, 9)]);
  const [r, close, far] = ['r', 'close', 'far'].map((id) => h.unit(id));
  const act = (attacker, isSkill = false) => h.b.emit('attack', { attacker, targets: [], isSkill });
  act(close);
  assert.equal(ambience(r), 1);
  act(close);
  act(close);
  assert.equal(ambience(r), 2, 'the third attack in one second');
  act(r);
  assert.equal(ambience(r), 3, 'she counts herself');
  h.b.emit('skillStart', { unit: r, skill: r.skill });
  assert.equal(ambience(r), 4, 'a cast fills what is left of the second');
  act(far);
  assert.equal(ambience(r), 4, 'out of range');
  h.step(31);
  act(close, true);
  assert.equal(ambience(r), 4, 'the attack of an instant skill is the cast');
  h.b.emit('skillStart', { unit: close, skill: close.skill });
  assert.equal(ambience(r), 6);
  // Real attacks arrive through the engine too.
  h.spawn(WALL, { pos: [10, 7] });
  h.step(60);
  assert.ok(ambience(r) > 6);
  assert.deepEqual(h.b.errors, []);
});

test('every 30 layers gained restore 3 SP and deploy one of up to 3 musicians on her tile', () => {
  for (const [form, hp, atk, def] of [
    ['a', 345, 48, 48],
    ['b', 444, 59, 60],
  ]) {
    const h = battle([at('r', 10, 5, form)]);
    const r = h.unit('r');
    gather(h, r, 29);
    assert.equal(band(h, r).length, 0);
    r.skill.setSpTotal(0);
    gather(h, r, 1);
    near(r.skill.sp, 3, 'SP');
    const [m] = band(h, r);
    assert.deepEqual([m.tileR, m.tileC], [10, 5]);
    assert.deepEqual([m.s.maxHp, m.s.atk, m.s.def, m.s.blockCnt, m.s.interval], [hp, atk, def, 1, 1.8]);
    assert.equal(m.isFlying, true);
    assert.equal(h.b.unitAt(10, 5), r, 'she keeps her tile');
    gather(h, r, 30);
    gather(h, r, 30);
    assert.equal(band(h, r).length, 3);
    r.skill.setSpTotal(0);
    gather(h, r, 30);
    assert.equal(band(h, r).length, 3, 'never a fourth');
    near(r.skill.sp, 3, 'SP without a musician');
    h.b.kill(band(h, r)[0]);
    assert.equal(band(h, r).length, 2);
    gather(h, r, 30);
    assert.equal(band(h, r).length, 3, 'a defeated one is replaced');
    assert.deepEqual(h.b.errors, []);
  }
});

test('the allowance is per second of battle time', () => {
  const h = battle([at('r', 10, 5)]);
  const r = h.unit('r');
  strum(h, r, 15);
  assert.equal(ambience(r), 30);
  assert.equal(band(h, r).length, 1);
});

test('musicians roam inside her range at 0.3 tiles per second, the same way every time', () => {
  const run = () => {
    const h = battle([at('r', 10, 5)]);
    const r = h.unit('r');
    gather(h, r, 90);
    const range = new Set(r.rangeKeys);
    const visited = new Set();
    const trace = [];
    let last = band(h, r).map((m) => [m.x, m.y]);
    let flown = 0;
    for (let s = 0; s < 600; s++) {
      h.step(3);
      const now = band(h, r).map((m) => [m.x, m.y]);
      band(h, r).forEach((m, i) => {
        assert.ok(range.has(m.tileR * COLS + m.tileC), `tile ${m.tileR},${m.tileC}`);
        assert.deepEqual([m.tileR, m.tileC], [Math.round(m.y), Math.round(m.x)]);
        assert.deepEqual([...m.rangeKeys], [m.tileR * COLS + m.tileC], 'attacks its own tile');
        visited.add(`${m.tileR},${m.tileC}`);
        const moved = Math.hypot(now[i][0] - last[i][0], now[i][1] - last[i][1]);
        assert.ok(moved <= 0.03 + 1e-6, `moved ${moved}`);
        flown += moved;
      });
      last = now;
      trace.push(...now.flat());
    }
    assert.ok(flown > 0.27 * 60 * 3 && flown <= 0.3 * 60 * 3 + 1e-6, `flew ${flown} tiles in 60 s`);
    assert.ok(visited.size >= 8, `visited ${visited.size}`);
    assert.deepEqual(h.b.errors, []);
    return trace;
  };
  assert.deepEqual(run(), run());
});

test('a musician flies to an enemy, blocks one and damages it; others look for the next enemy', () => {
  const h = battle([at('r', 10, 4)]);
  const r = h.unit('r');
  r.skill.gainSp = () => 0;
  gather(h, r, 60);
  const first = h.spawn(HITTER, { pos: [10, 6] });
  const second = h.spawn(WALL, { pos: [12, 5] });
  const hits = [];
  h.b.on('damageApplied', ({ source, target, hpRemoved }) => {
    if (source?.defId === TOKEN && target === first) hits.push(hpRemoved);
  });
  h.runUntil(() => first.blockedBy && second.blockedBy, 15);
  assert.deepEqual([first.blockedBy.defId, second.blockedBy.defId], [TOKEN, TOKEN]);
  assert.notEqual(first.blockedBy, second.blockedBy);
  const blocker = first.blockedBy;
  assert.equal(blocker.blocking.length, 1);
  const place = [blocker.x, blocker.y];
  hits.length = 0;
  h.step(61);
  assert.deepEqual([blocker.x, blocker.y], place, 'it holds its place');
  assert.ok(hits.length >= 1);
  near(hits[0], blocker.s.atk, '100% ATK Arts damage', 0.01);
  assert.ok(blocker.hp < blocker.s.maxHp || !blocker.alive, 'the enemy hits back');
  h.runUntil(() => !blocker.alive, 20);
  assert.equal(blocker.alive, false, 'it can be defeated');
  assert.deepEqual(h.b.errors, []);
});

test('a walking enemy is stopped by the musician it meets, and only one', () => {
  const h = battle([at('r', 10, 5)]);
  const r = h.unit('r');
  gather(h, r, 30);
  h.step(60);
  const [m] = band(h, r);
  const enemies = [h.spawn(WALKER, { pos: [m.y, m.x] }), h.spawn(WALKER, { pos: [m.y, m.x] })];
  h.step(3);
  const held = enemies.filter((e) => e.blockedBy === m);
  assert.equal(held.length, 1);
  assert.deepEqual(h.b.errors, []);
});

test('the skill feeds allies in range, lowers DEF by the live Ambience and halves it at the end', () => {
  const h = battle([at('r', 10, 5), at('close', 10, 6), at('far', 12, 9)]);
  const [r, close, far] = ['r', 'close', 'far'].map((id) => h.unit(id));
  const inside = h.spawn(WALL, { pos: [9, 6] });
  const outside = h.spawn(WALL, { pos: [9, 9] });
  // Only the skill gives SP here.
  for (const u of [close, far]) h.b.addBuff(u, { key: 'test:still', mods: { spRecoveryFlat: -u.base.spRecovery } });
  h.b.addBuff(close, { key: 'test:quiet', flags: { disarm: true } });
  h.b.addBuff(far, { key: 'test:quiet', flags: { disarm: true } });
  gather(h, r, 25);
  const def = (e) => e.s.def;
  for (const u of [close, far]) u.skill.setSpTotal(0);
  const layers = () => ambience(r);
  r.skill.gainSp(99, 'talent');
  h.step(1);
  assert.equal(r.skill.active, true);
  near(def(inside), 1000 * (1 - layers() * 0.001), 'DEF at the start');
  assert.ok(layers() >= 26, 'her own cast counts');
  assert.equal(def(outside), 1000);
  const before = layers();
  gather(h, r, 10);
  for (const m of band(h, r)) h.b.addBuff(m, { key: 'test:quiet', flags: { disarm: true } });
  h.step(4);
  assert.equal(layers(), before + 10);
  near(def(inside), 1000 * (1 - layers() * 0.001), 'live DEF');
  h.b.addBuff(inside, { key: 'test:def', mods: { defPct: -0.2 } });
  near(def(inside), 1000 * (0.8 - layers() * 0.001), 'adds to other percentages');
  h.b.removeBuff(inside, 'test:def');
  const spent = r.stats.attacks;
  h.step(30 * 8);
  assert.equal(r.skill.active, true);
  assert.equal(r.stats.attacks, spent, 'no attacks');
  // Keep her first attack after the skill out of the count.
  h.b.addBuff(r, { key: 'test:quiet', flags: { disarm: true } });
  h.runUntil(() => !r.skill.active, 10);
  near(close.skill.sp, 4.5, '9 seconds of 0.5 SP');
  near(far.skill.sp, 0, 'out of range');
  assert.equal(layers(), Math.floor((before + 10) / 2));
  assert.equal(def(inside), 1000);
  near(r.skill.cooldownUntil - h.b.time, 5, 'cooldown', 0.05);
  // The 30-layer counter went on: 25 + cast + 10 passed 30 once and kept its rest.
  assert.equal(band(h, r).length, 1);
  assert.equal(r.mem.summerettoRobin.gathered, before + 10 - 30);
  assert.deepEqual(h.b.errors, []);
});

test('DEF stops at zero, and an enemy that leaves her range recovers', () => {
  const h = battle([at('r', 10, 5)]);
  const r = h.unit('r');
  const e = h.spawn(WALL, { pos: [10, 6] });
  r.mem.traitStacks[0].count = 1500;
  r.skill.gainSp(99, 'talent');
  h.step(1);
  assert.equal(e.s.def, 0);
  e.x = 10;
  h.step(4);
  assert.equal(e.s.def, 1000);
  assert.deepEqual(h.b.errors, []);
});

test('her exit ends everything she brought, and a new deployment starts from nothing', () => {
  for (const leave of ['kill', 'retreat']) {
    const h = battle([at('r', 10, 5)]);
    const r = h.unit('r');
    const e = h.spawn(WALL, { pos: [10, 6] });
    gather(h, r, 75);
    r.skill.gainSp(99, 'talent');
    h.step(1);
    assert.ok(e.s.def < 1000);
    assert.equal(band(h, r).length, 2);
    h.b[leave](r);
    assert.equal(e.s.def, 1000, leave);
    assert.equal(band(h, r).length, 0, leave);
    assert.equal(ambience(r), 0, leave);
    h.step(10);
    assert.equal(h.b.redeploy(r), true);
    gather(h, r, 29);
    assert.equal(band(h, r).length, 0, 'no progress carried over');
    gather(h, r, 1);
    assert.equal(band(h, r).length, 1);
    assert.deepEqual(h.b.errors, []);
  }
});

test('two players keep their own Ambience and musicians, and the stronger DEF reduction applies', () => {
  const h = battle(null, {
    players: [
      { playerId: 'p1', seat: 0, units: [at('a', 10, 5)], bonds: {} },
      { playerId: 'p2', seat: 1, units: [at('b', 11, 5, 'b')], bonds: {} },
    ],
  });
  const robins = h.b.allyUnits.filter((u) => u.kind === 'op');
  const [a, b] = robins;
  assert.notEqual(a.ownerId, b.ownerId);
  const e = h.spawn(WALL, { pos: [(a.tileR + b.tileR) / 2, a.tileC + 1] });
  for (const u of robins) h.b.addBuff(u, { key: 'test:quiet', flags: { disarm: true } });
  const state = (u) => u.mem.summerettoRobin;
  assert.notEqual(state(a), state(b));
  state(a).stacks.count = 100;
  state(b).stacks.count = 300;
  a.skill.gainSp(99, 'talent');
  h.step(1);
  if (!a.skill.active) h.step(1);
  near(e.s.def, 1000 - ambience(a), 'one Robin');
  b.skill.gainSp(99, 'talent');
  h.step(4);
  assert.equal(b.skill.active, true);
  near(e.s.def, 1000 - ambience(b), 'the stronger one, not the sum');
  h.b.retreat(b);
  near(e.s.def, 1000 - ambience(a), 'back to the other', 3);
  h.step(4);
  near(e.s.def, 1000 - ambience(a), 'back to the other');
  assert.equal(band(h, b).length, 0);
  assert.deepEqual(h.b.errors, []);
});

test('the Summon bond raises her musicians', () => {
  const h = battle([at('r', 10, 5)], { bonds: { [B('summon')]: { active: true, tier: 1, count: 2, layers: 0 } } });
  const r = h.unit('r');
  gather(h, r, 30);
  const [m] = band(h, r);
  near(m.s.atk, 48 * 1.2, 'ATK');
  near(m.s.maxHp, 345 * 1.2, 'HP');
});

test('a long battle with four Robins stays inside the script budget', () => {
  const h = battle([at('1', 9, 4, 'b'), at('2', 10, 4, 'b'), at('3', 11, 4), at('4', 12, 4)], { timeLimit: 200 });
  for (const row of [9, 10, 11, 12]) h.spawn(WALL, { pos: [row, 5] });
  h.step(30 * 120);
  for (const id of ['1', '2', '3', '4']) assert.ok(h.unit(id).skill.activations >= 3);
  assert.deepEqual(h.b.errors, []);
});

test('the first manual refresh of a round adds 2 / 4 layers, from the bench too', (t) => {
  for (const [form, layers, where] of [
    ['a', 2, 'board'],
    ['b', 4, 'board'],
    ['a', 2, 'hand'],
    ['b', 4, 'hand'],
  ]) {
    const h = makeMatch({
      data: built.data,
      rules: built.rules,
      mode: 'solo',
      modeId: officialModeId(built.data.config, 'solo', 'NORMAL'),
      test: true,
      fake: true,
    }).start();
    t.after(() => h.m.dispose());
    h.toPrep(1, { band: h.m.gd.bandIds()[0] });
    const ps = h.ps('p_0');
    const id = CHESS + form;
    const total = () => Object.values(ps.layers).reduce((sum, n) => sum + n, 0);
    ps.shop.freeRefreshes = 20;
    const refresh = () => {
      const held = total();
      ps.refresh();
      return total() - held;
    };
    // Two real bonds count as active, the second with more layers.
    const [low, high] = h.m.gd.bondIds;
    const force = () => {
      for (const bond of [low, high]) ps.bonds[bond] = { ...ps.bonds[bond], active: true, tier: 1 };
      ps.layers[low] = 3;
      ps.layers[high] = 9;
    };
    give(h.m, ps, id, where, where === 'board' ? legalTileFor(h.m, ps, id) : null);
    force();
    h.m.dispatch(ps, 'onRefresh', { trigger: true });
    assert.deepEqual([ps.layers[low], ps.layers[high]], [3, 9], 'a repeated trait is no refresh');
    h.m.dispatch(ps, 'onRefresh', { slots: ps.shop.slots, free: true, price: 0 });
    assert.deepEqual([ps.layers[low], ps.layers[high]], [3, 9 + layers], `${form} ${where}`);
    force();
    h.m.dispatch(ps, 'onRefresh', { slots: ps.shop.slots, free: true, price: 0 });
    assert.deepEqual([ps.layers[low], ps.layers[high]], [3, 9], 'only the first of the round');
    assert.equal(refresh(), 0);
    // A new round counts anew, through the real refresh command.
    h.m.round++;
    force();
    assert.equal(refresh(), layers, 'next round');
  }
});

test('she plays in the SES sandbox worker', async (t) => {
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
    battleId: 'summeretto-robin-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 90,
    players: [
      { playerId: 'p1', seat: 0, units: [at(1, 11, 6), at(2, 10, 7, 'b'), at(3, 11, 7), at(4, 9, 6)], bonds: {} },
    ],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 40, interval: 1, routeIndex: 0 }],
  });
  const seen = new Map();
  let cast = false;
  let flying = false;
  let weakened = false;
  for (let i = 0; i < 45; i++) {
    const { snap, ev } = await host.step(30);
    if (ev.some(([kind, , key]) => kind === 'status' && key === 'plugin:hsr-summeretto-robin:def-down'))
      weakened = true;
    for (const [id, x, y, , , , , flags] of snap.units) {
      if (flags & UF.SKILL) cast = true;
      const places = seen.get(id) ?? new Set();
      seen.set(id, places.add(`${x},${y}`));
      if (flags & UF.FLYING && places.size > 3) flying = true;
    }
  }
  assert.ok(cast, 'her skill runs');
  assert.ok(weakened, 'enemies lose DEF');
  assert.ok(flying, 'a musician moves');
});
