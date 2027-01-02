// Fu Xuan: Sanctuary aura, lethal saves, taking damage over, block and the prep-end trait. Composed without media.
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
import { give, makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const A = 'chess_x_hsr_fu_xuan_one_a';
const E = 'chess_x_hsr_fu_xuan_one_b';
const WALL = 'enemy_fu_xuan_wall';
const FLYER = 'enemy_fu_xuan_flyer';
const WALKER = 'enemy_fu_xuan_walker';
const MATE = 'chess_char_1_01_a';
const OWN = [B('guard'), B('little_giants')];
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, extraIds = [], version = undefined) {
  const ids = ['currency-protocol', 'hsr-fu-xuan', ...extraIds];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-fu-xuan-ci-'));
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
        [WALKER]: enemyRec({ key: WALKER, hp: 1e6, ...still, speed: 1 }),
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

const unit = (uid, row, col, chessId = A) => ({ kind: 'chess', uid, chessId, row, col, dir: 'RIGHT' });
/** Units never act on their own: SP and attacks are switched off, so every number comes from the test. */
function battle(units, opts = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [{ playerId: 'p1', seat: 0, units, bonds: {} }],
    autoFinish: false,
    ...opts,
  });
  h.step();
  for (const u of h.b.allyUnits) quiet(h, u);
  return h;
}
function quiet(h, u) {
  u.skill.setSpTotal(0);
  h.b.addBuff(u, { key: 'test-idle', flags: { disarm: true, noSp: true } });
}
const cast = (u) => assert.equal(u.skill.activate('test', { extra: true }), true);
const hit = (h, target, amount, extra) =>
  h.b.dealDamage({ source: null, target, type: 'phys', calculation: 'resolved', amount, ...extra });
/** HP each unit loses to one hit on `target`, with every unit at full HP before. */
function losses(h, units, target, amount, extra) {
  for (const u of units) u.hp = u.s.maxHp;
  hit(h, target, amount, extra);
  return units.map((u) => u.s.maxHp - u.hp);
}
const same = (got, want, message) => got.forEach((v, i) => near(v, want[i], `${message} [${i}]`));
const shelter = (u) => u.findBuff('protect')?.data?.value ?? 0;

test('records and translations of both forms follow the archive', () => {
  const files = contentSetFiles(built);
  for (const [id, hp, atk, def, layers] of [
    [A, 3000, 240, 400, 3],
    [E, 3780, 295, 500, 6],
  ]) {
    const rec = built.data.chess[id];
    const s = rec.stats;
    assert.deepEqual(
      [rec.tier, rec.position, s.maxHp, s.atk, s.def, s.aspd, s.bat, s.blockCnt],
      [3, 'MELEE', hp, atk, def, 100, 1.5, 3],
    );
    assert.deepEqual(rec.bonds, OWN);
    assert.deepEqual(rec.rangeGrid, [[0, 0]]);
    assert.equal(rec.garrisonIds.length, 1);
    const trait = built.data.garrisons[rec.garrisonIds[0]];
    assert.equal(trait.desc, `<整备期结束时>使自身和身后1格角色已激活的羁绊层数+${layers}。`);
    for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
      const own = JSON.parse(files.get(`i18n/${lang}.json`).body.toString('utf8')).files;
      const c = own.chess[id];
      assert.ok(c.name && c.skill.name, lang);
      assert.ok(c.skill.desc.includes('40%'), lang);
      for (const n of ['100%', '20%', '50%', '2']) assert.ok(c.trait.desc.includes(n), `${lang} ${n}`);
      assert.ok(own.garrisons[rec.garrisonIds[0]].desc.includes(String(layers)), lang);
    }
  }
});

test('the basic attack deals 100% ATK Physical damage on her own tile only', () => {
  for (const id of [A, E]) {
    const h = makeBattle({
      data,
      stage: flatStage(),
      players: [{ playerId: 'p1', seat: 0, units: [unit(1, 10, 4, id)], bonds: {} }],
      autoFinish: false,
    });
    const foe = h.spawn(WALL, { pos: [10, 4] });
    const far = h.spawn(WALL, { pos: [10, 5] });
    const seen = [];
    h.b.on('damageApplied', (e) => seen.push([e.target, e.dmg.type, e.amount]));
    h.run(1.4);
    assert.equal(seen.length, 1);
    assert.equal(seen[0][0], foe);
    assert.equal(seen[0][1], 'phys');
    near(seen[0][2], h.unit(1).s.atk, id);
    assert.equal(far.hp, far.s.maxHp);
    assert.deepEqual(h.b.errors, []);
  }
});

test('every friendly unit has 20% Sanctuary while she stands, and stronger sources win', () => {
  const h = battle([unit(1, 10, 4), unit(2, 12, 9, MATE)]);
  const [fx, mate] = [h.unit(1), h.unit(2)];
  near(shelter(fx), 0.2, 'herself');
  near(shelter(mate), 0.2, 'far ally');
  h.run(2);
  near(shelter(mate), 0.2, 'kept');
  for (const type of ['phys', 'arts']) {
    const [cut] = losses(h, [mate], mate, 100, { type });
    const buff = mate.findBuff('protect');
    h.b.removeBuff(mate, buff);
    const [plain] = losses(h, [mate], mate, 100, { type });
    near(cut, plain * 0.8, type);
    h.run(0.3);
  }
  same(losses(h, [mate], mate, 100, { type: 'true' }), [100], 'True DMG');
  const mods = (v) => ({ physTakenMul: 1 - v, artsTakenMul: 1 - v });
  h.b.applyStrongest(mate, 'protect', { value: 0.35, mods, duration: 1 });
  h.run(0.5);
  near(shelter(mate), 0.35, 'the stronger one counts alone');
  h.run(1);
  near(shelter(mate), 0.2, 'hers resumes');
  h.b.retreat(fx);
  h.run(0.4);
  assert.equal(shelter(mate), 0, 'gone with her');
  assert.ok(h.b.redeploy(fx, { free: true }));
  near(shelter(mate), 0.2, 'back at once');
  h.b.retreat(mate);
  assert.ok(h.b.redeploy(mate, { free: true }));
  near(shelter(mate), 0.2, 'a new arrival is covered at once');
  assert.deepEqual(h.b.errors, []);
});

test('a full double squad stays inside the script budget through a five-minute battle', () => {
  const squad = (first, row) => Array.from({ length: 9 }, (_, i) => unit(first + i, row, i + 1, i ? MATE : A));
  const h = battle(null, {
    timeLimit: 400,
    players: [
      { playerId: 'p1', seat: 0, units: squad(1, 10), bonds: {} },
      { playerId: 'p2', seat: 1, units: squad(21, 12), bonds: {} },
    ],
  });
  for (let i = 0; i < 100; i++) {
    if (i % 8 === 0) for (const uid of [1, 21]) cast(h.unit(uid));
    for (const uid of [2, 3, 22, 23]) hit(h, h.unit(uid), 1);
    h.run(3);
  }
  for (const u of h.b.allyUnits) near(shelter(u), 0.2, u.uid);
  assert.deepEqual(h.b.errors, []);
});

test('the aura covers both squads and stays while another Fu Xuan stands', () => {
  const h = battle(null, {
    players: [
      { playerId: 'p1', seat: 0, units: [unit(1, 10, 4), unit(3, 12, 8, MATE)], bonds: {} },
      { playerId: 'p2', seat: 1, units: [unit(2, 10, 6, E), unit(4, 12, 9, MATE)], bonds: {} },
    ],
  });
  h.b.retreat(h.unit(1));
  h.run(1);
  for (const uid of [2, 3, 4]) near(shelter(h.unit(uid)), 0.2, `unit ${uid}`);
  h.b.retreat(h.unit(2));
  h.run(0.4);
  for (const uid of [3, 4]) assert.equal(shelter(h.unit(uid)), 0);
  assert.deepEqual(h.b.errors, []);
});

test('two lethal effects per battle leave her at 50% HP, HP loss included, and a redeployment refills nothing', () => {
  for (const id of [A, E]) {
    const h = battle([unit(1, 10, 4, id)]);
    const fx = h.unit(1);
    hit(h, fx, 1e6);
    near(fx.hp, fx.s.maxHp / 2, 'first save');
    h.b.retreat(fx);
    assert.ok(h.b.redeploy(fx, { free: true }));
    quiet(h, fx);
    fx.hp = 10;
    h.b.dealHPLose({ source: null, target: fx, amount: 500 });
    near(fx.hp, fx.s.maxHp / 2, 'second save, from HP loss');
    assert.equal(fx.alive, true);
    hit(h, fx, 1e6, { type: 'true' });
    assert.equal(fx.alive, false, 'no third save');
    assert.ok(h.b.redeploy(fx, { free: true }));
    hit(h, fx, 1e6);
    assert.equal(fx.alive, false, 'the count is per battle');
    assert.deepEqual(h.b.errors, []);
  }
});

test('the skill restores one use, never above two', () => {
  const h = battle([unit(1, 10, 4)]);
  const fx = h.unit(1);
  const survives = () => {
    hit(h, fx, 1e6, { type: 'true' });
    return fx.alive;
  };
  cast(fx);
  assert.deepEqual([survives(), survives()], [true, true]);
  fx.skill.stop();
  cast(fx);
  assert.deepEqual([survives(), survives()], [true, false], 'one use restored; two at most');
  const full = battle([unit(1, 10, 4)]);
  const other = full.unit(1);
  cast(other);
  for (const alive of [true, true, false]) {
    hit(full, other, 1e6, { type: 'true' });
    assert.equal(other.alive, alive, 'a cast at two uses adds none');
  }
});

test('the skill needs 36 SP from hits, starts at 12, lasts 12s without attacks and cools down for 12s', () => {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [{ playerId: 'p1', seat: 0, units: [unit(1, 10, 4)], bonds: {} }],
    autoFinish: false,
  });
  h.step();
  const fx = h.unit(1);
  const foe = h.spawn(WALL, { pos: [10, 4] });
  assert.deepEqual([fx.skill.sp, fx.skill.spCost], [12, 36]);
  h.run(3);
  near(fx.skill.sp, 12, 'no SP over time');
  for (let i = 0; i < 23; i++) hit(h, fx, 1);
  assert.equal(fx.skill.active, false);
  near(fx.skill.sp, 35, 'one SP per hit');
  hit(h, fx, 1);
  assert.equal(fx.skill.active, true);
  h.run(1);
  const hp = foe.hp;
  h.run(10.8);
  assert.equal(fx.skill.active, true);
  assert.equal(foe.hp, hp, 'no attacks');
  h.run(0.4);
  assert.equal(fx.skill.active, false);
  near(Math.round(fx.skill.cooldownUntil - h.b.time), 12, 'cooldown');
  h.run(2);
  assert.ok(foe.hp < hp, 'attacks again');
  assert.deepEqual(h.b.errors, []);
});

test('the skill lifts the block limit for ground enemies on her tile and releases the excess afterwards', () => {
  const h = battle([unit(1, 10, 4)]);
  const fx = h.unit(1);
  for (let i = 0; i < 8; i++) h.spawn(WALL, { pos: [10, 4] });
  const flyer = h.spawn(FLYER, { pos: [10, 4] });
  const away = h.spawn(WALL, { pos: [10, 7] });
  h.run(0.3);
  assert.equal(fx.blocking.length, 3);
  cast(fx);
  h.run(0.3);
  assert.equal(fx.blocking.length, 8);
  assert.ok(!fx.blocking.includes(flyer) && !fx.blocking.includes(away));
  fx.skill.stop();
  h.run(0.3);
  assert.equal(fx.blocking.length, 3);
  assert.deepEqual(h.b.errors, []);
});

test('she takes over 40% of other friendly units damage as True DMG, only during the skill', () => {
  for (const id of [A, E]) {
    const h = battle([unit(1, 10, 4, id), unit(2, 12, 9, MATE)]);
    const [fx, mate] = [h.unit(1), h.unit(2)];
    const all = [fx, mate];
    const [none, plain] = losses(h, all, mate, 200);
    assert.equal(none, 0);
    assert.ok(plain > 0);
    cast(fx);
    same(losses(h, all, mate, 200), [plain * 0.4, plain * 0.6], 'shared, not reduced again by her DEF or Sanctuary');
    same(losses(h, all, mate, 200, { type: 'true' }), [0, 200], 'True DMG is never shared');
    for (const u of all) u.hp = u.s.maxHp;
    h.b.dealHPLose({ source: null, target: mate, amount: 100 });
    same([fx.s.maxHp - fx.hp, mate.s.maxHp - mate.hp], [0, 100], 'nor is HP loss');
    const [own] = losses(h, [fx], fx, 1000);
    fx.skill.stop();
    same(losses(h, [fx], fx, 1000), [own], 'her own damage stays hers');
    same(losses(h, all, mate, 200), [0, plain], 'over with the skill');
    cast(fx);
    h.b.retreat(fx);
    same(losses(h, [mate], mate, 200), [plain], 'nothing after she left');
    assert.deepEqual(h.b.errors, []);
  }
});

test('damage of enemies keeps its source and credit when it is taken over', () => {
  const h = battle([unit(1, 10, 4), unit(2, 12, 9, MATE)]);
  const [fx, mate] = [h.unit(1), h.unit(2)];
  const foe = h.spawn(WALL, { pos: [11, 9] });
  cast(fx);
  const seen = [];
  h.b.on('damageApplied', (e) => seen.push([e.target, e.dmg.type, e.credit]));
  hit(h, mate, 200, { source: foe });
  assert.deepEqual(
    seen.map((e) => [e[0].uid, e[1], e[2] === foe]),
    [
      [1, 'true', true],
      [2, 'phys', true],
    ],
  );
});

test('summons are covered too, stage devices are not', () => {
  const h = battle([unit(1, 10, 4)]);
  const fx = h.unit(1);
  const crate = h.b.spawnDevice('test_crate', 11, 6, { hp: 1000 });
  assert.ok(crate);
  h.run(0.5);
  cast(fx);
  assert.equal(shelter(crate), 0);
  same(losses(h, [fx, crate], crate, 100), [0, 100], 'crate');
  const token = h.b.spawnToken(fx, 'token_10015_dusk_drgn', 11, 7, { dir: 'RIGHT' });
  assert.equal(token?.kind, 'token');
  h.run(0.3);
  near(shelter(token), 0.2, 'summon');
  const [share, kept] = losses(h, [fx, token], token, 100, { type: 'arts' });
  assert.ok(share > 0);
  near(share / (share + kept), 0.4, 'summon share');
  assert.deepEqual(h.b.errors, []);
});

test('two Fu Xuans multiply in deployment order and never pass a hit back and forth', () => {
  const h = battle(null, {
    players: [
      { playerId: 'p1', seat: 0, units: [unit(1, 10, 4), unit(3, 12, 9, MATE)], bonds: {} },
      { playerId: 'p2', seat: 1, units: [unit(2, 10, 6, E)], bonds: {} },
    ],
  });
  const [a, b, mate] = [h.unit(1), h.unit(2), h.unit(3)];
  const all = [a, b, mate];
  const [, , plain] = losses(h, all, mate, 200);
  cast(b);
  same(losses(h, all, mate, 200), [0, plain * 0.4, plain * 0.6], 'one active');
  cast(a);
  const order = a.deploySeq < b.deploySeq ? [0.4, 0.24] : [0.24, 0.4];
  same(losses(h, all, mate, 200), [...order.map((v) => plain * v), plain * 0.36], 'both active');
  let hits = 0;
  h.b.on('damageApplied', () => hits++);
  const got = losses(h, all, a, 1000);
  assert.equal(hits, 2, 'the hit and one share');
  near(got[1] / (got[0] + got[1]), 0.4, 'the other one takes 40%');
  assert.equal(got[2], 0);
  // Order follows the deployment, not the squad.
  h.b.retreat(a);
  assert.ok(h.b.redeploy(a, { free: true }));
  quiet(h, a);
  cast(a);
  same(losses(h, all, mate, 200), [plain * 0.24, plain * 0.4, plain * 0.36], 'after a redeployment');
  // Uses are counted per copy.
  hit(h, a, 1e6, { type: 'true' });
  hit(h, a, 1e6, { type: 'true' });
  hit(h, a, 1e6, { type: 'true' });
  assert.equal(a.alive, false);
  hit(h, b, 1e6, { type: 'true' });
  assert.equal(b.alive, true);
  assert.deepEqual(h.b.errors, []);
});

test('damage taken over can be lethal and then uses her talent', () => {
  const h = battle([unit(1, 10, 4), unit(2, 12, 9, MATE)]);
  const [fx, mate] = [h.unit(1), h.unit(2)];
  cast(fx);
  h.b.addBuff(mate, { key: 'test-hp', mods: { hpFlat: 1e5 } });
  const strike = () => {
    mate.hp = mate.s.maxHp;
    fx.hp = 5;
    hit(h, mate, 2000);
  };
  strike();
  near(fx.hp, fx.s.maxHp / 2, 'first');
  strike();
  near(fx.hp, fx.s.maxHp / 2, 'second');
  strike();
  assert.equal(fx.alive, false);
  assert.equal(mate.alive, true);
  assert.deepEqual(h.b.errors, []);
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

/** An empty board in prep, with both of her bonds, the mate's first bond and an unrelated bond active. */
function prep(t, set, place) {
  const h = match(t, set);
  const ps = h.ps('p_0');
  ps.board.clear();
  ps.hand.fill(null);
  ps.temp.fill(null);
  ps.bandId = null;
  place(h.m, ps);
  for (const id of [...OWN, MATE_BOND, B('elation')]) ps.bondCountBonus[id] = 20;
  ps.recompute();
  return { h, ps };
}
const MATE_BOND = 'lateranoShip';
/** Layers one prep end adds, by bond. */
function gains(h, ps, ev = { round: h.m.round }) {
  const start = { ...ps.layers };
  h.m.dispatch(ps, 'onPrepEnd', ev);
  return Object.fromEntries(
    h.m.gd.bondIds.map((id) => [id, (ps.layers[id] ?? 0) - (start[id] ?? 0)]).filter(([, n]) => n),
  );
}
const board = (m, ps, id, at, dir = 'RIGHT') => {
  const piece = give(m, ps, id, 'board', at);
  piece.dir = dir;
  return piece;
};

test('prep end adds layers to the active bonds of herself and of the character one tile behind', (t) => {
  for (const [id, n] of [
    [A, 3],
    [E, 6],
  ]) {
    const own = Object.fromEntries(OWN.map((b) => [b, n]));
    const behind = { ...own, [MATE_BOND]: n };
    const run = (place) => {
      const { h, ps } = prep(t, built, place);
      return gains(h, ps);
    };
    const alone = (m, ps) => board(m, ps, id, [10, 5]);
    assert.deepEqual(run(alone), own, 'nobody behind');
    const pair = (at, dir) => (m, ps) => {
      board(m, ps, id, [10, 5], dir);
      board(m, ps, MATE, at);
    };
    // Facing right the tile behind is to the left; it turns with her.
    assert.deepEqual(run(pair([10, 4], 'RIGHT')), behind, 'behind');
    assert.deepEqual(run(pair([10, 6], 'RIGHT')), own, 'in front');
    assert.deepEqual(run(pair([10, 3], 'RIGHT')), own, 'two tiles behind');
    assert.deepEqual(run(pair([10, 6], 'LEFT')), behind, 'facing left');
    assert.deepEqual(run(pair([9, 5], 'UP')), behind, 'facing up');
    assert.deepEqual(
      run((m, ps) => give(m, ps, id, 'hand')),
      {},
      'not from the bench',
    );
  }
});

test('a bond both characters share gains twice, an inactive bond nothing', (t) => {
  const { h, ps } = prep(t, built, (m, own) => {
    board(m, own, A, [10, 5]);
    board(m, own, E, [10, 4], 'UP');
  });
  // The normal copy pays 3 twice, the elite one pays 6 for herself.
  assert.deepEqual(gains(h, ps), Object.fromEntries(OWN.map((id) => [id, 12])));
  delete ps.bondCountBonus[OWN[1]];
  ps.recompute();
  if (!ps.bonds[OWN[1]]?.active) assert.deepEqual(gains(h, ps), { [OWN[0]]: 12 });
  else assert.fail('one distinct member must not activate the bond');
});

test('Galactic Voyager repeats the trait', (t) => {
  const voyager = B('stellar_travelers');
  const { h, ps } = prep(t, built, (m, own) => board(m, own, A, [10, 5]));
  const once = gains(h, ps);
  assert.equal(once[OWN[0]], 3);
  ps.bondCountBonus[voyager] = 20;
  ps.recompute();
  assert.equal(ps.bonds[voyager].tier, 2);
  const ev = { round: h.m.round, voyager: { uids: [] } };
  // Twice 3, and 2 more from the bond itself.
  assert.equal(gains(h, ps, ev)[OWN[0]], 8);
  assert.deepEqual(ev.voyager.uids, [[...ps.board.values()][0].uid]);
});

test('Fu Xuan shelters, casts and takes damage over in the SES sandbox', async (t) => {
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
    battleId: 'fu-xuan-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [{ playerId: 'p1', seat: 0, units: [unit(1, 9, 4), unit(2, 9, 3, E)], bonds: {} }],
    routes: [{ start: [9, 9], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1046_agent', count: 12, interval: 0.5, routeIndex: 0 }],
  });
  let casts = 0;
  let shares = 0;
  const errors = [];
  for (let i = 0; i < 45; i++) {
    await host.step(30);
    for (const e of host.battle.drainEvents()) {
      if (e[0] === 'skill' && e[2] === 1) casts++;
      if (e[0] === 'dmg' && e[3] === 'true') shares++;
      if (e[0] === 'error') errors.push(e);
    }
  }
  assert.ok(casts >= 1, 'the skill casts');
  assert.ok(shares >= 1, 'damage is taken over');
  assert.deepEqual(errors, []);
});
