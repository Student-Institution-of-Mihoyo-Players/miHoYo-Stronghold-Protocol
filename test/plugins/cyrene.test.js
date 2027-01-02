// Cyrene, composed with the shared bonds, Castorice and Mydei, without media.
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
import { budgetUsed } from '../../server/sim/content/dsl/budget.js';
import { createRegistry } from '../../server/match/effectsMeta.js';
import { loadScripts } from '../../shared/plugins/scriptLoad.js';
import { installOfficialBounds } from '../../shared/plugins/officialBounds.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { chessRec, enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { give, makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const A = 'chess_x_hsr_cyrene_one_a';
const E = 'chess_x_hsr_cyrene_one_b';
const CASTORICE = 'chess_x_hsr_castorice_one_';
const MYDEI = 'chess_x_hsr_mydei_one_a';
const POLLUX = 'token_x_hsr_castorice_pollux';
const IDS = ['currency-protocol', 'hsr-cyrene', 'hsr-castorice', 'hsr-mydei'];
const AURA = 'plugin:hsr-cyrene:damage';
const SLOW = 'plugin:hsr-cyrene:sluggish';
const WALL = 'enemy_cyrene_wall';
const WALKER = 'enemy_cyrene_walker';
const FLYER = 'enemy_cyrene_flyer';
const DUMMY = 'chess_cyrene_dummy_a';
const FORMS = [
  [A, 1350, 320, 110],
  [E, 1730, 390, 130],
];
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, ids = IDS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-cyrene-'));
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
  const still = { hp: 1e7, def: 0, res: 0, speed: 0, atk: 0 };
  data = new DataSource(
    {
      enemies: {
        [WALL]: enemyRec({ key: WALL, ...still }),
        [WALKER]: enemyRec({ key: WALKER, ...still, speed: 1 }),
        [FLYER]: enemyRec({ key: FLYER, ...still, motion: 'FLY' }),
      },
      chess: { [DUMMY]: chessRec({ id: DUMMY, bonds: [], stats: { maxHp: 2000, def: 0, atk: 100 } }) },
    },
    new DataSource(built.data),
  );
});

after(() => {
  setGameData(null);
  resetExtensions();
  for (const dir of temp) fs.rmSync(dir, { recursive: true, force: true });
});

const op = (uid, row, col, chessId = A, dir = 'RIGHT') => ({ kind: 'chess', uid, chessId, row, col, dir });
const player = (playerId, seat, units) => ({ playerId, seat, units, bonds: {} });
function battle(units, opts = {}) {
  const h = makeBattle({ data, stage: flatStage(), players: [player('p1', 0, units)], autoFinish: false, ...opts });
  h.step();
  return h;
}
const hold = (...units) => units.forEach((u) => (u.atkCd = 1e9));
const cast = (u) => assert.ok(u.skill.activate('test', { extra: true }));
/** The next rolls succeed below `at`: a chance above it passes. */
const rolls = (h, at, seen = []) => (h.b.rng.chance = (p) => (seen.push(p), p > at));
const hitFor = (h, source, target, amount = 100) =>
  h.b.dealDamage({ source, target, type: 'phys', amount, isAttack: true });

test('manifest and records match the archive in both forms', () => {
  const range = '-1,-1 -1,0 -1,1 -2,0 0,-1 0,-2 0,0 0,1 0,2 1,-1 1,0 1,1 2,0';
  for (const [id, hp, atk, def] of FORMS) {
    const rec = built.data.chess[id];
    assert.deepEqual([rec.name, rec.tier, rec.position, rec.attackKind], ['昔涟', 4, 'RANGED', 'ranged']);
    assert.deepEqual([rec.stats.maxHp, rec.stats.atk, rec.stats.def], [hp, atk, def]);
    assert.deepEqual([rec.stats.bat, rec.stats.blockCnt, rec.dmgType], [1.6, 1, 'phys']);
    assert.deepEqual([...rec.bonds].sort(), [B('grand_restaurant'), B('summon')]);
    assert.equal(rec.rangeGrid.map(String).sort().join(' '), range);
    assert.deepEqual([rec.skill.spCost, rec.skill.initSp, rec.skill.duration], [24, 0, 3000]);
    const g = built.data.garrisons[rec.garrisonIds[0]];
    assert.deepEqual([g.eventType, g.bbStr.event, g.bb.count], ['SERVER_PREP_START', 'SERVER_GAIN', id === A ? 1 : 2]);
  }
});

test('every language covers both forms and the trait with the same numbers', () => {
  const names = { en: 'Cyrene', ja: 'キュレネ', ko: '키레네', 'zh-TW': '昔漣' };
  const numbers = (text) => [...new Set(text.match(/\d+/g) ?? [])].sort();
  for (const [lang, name] of Object.entries(names)) {
    const { files } = JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8'));
    for (const [id] of FORMS) {
      const own = files.chess[id];
      const zh = built.data.chess[id];
      assert.equal(own.name, name);
      assert.deepEqual(numbers(own.skill.desc), numbers(zh.skill.desc), lang);
      assert.deepEqual(numbers(own.trait.desc), numbers(zh.trait.desc), lang);
      const g = zh.garrisonIds[0];
      assert.ok(files.garrisons[g].desc.includes(id === A ? '1' : '2'), lang);
    }
  }
});

test('the basic attack deals 100% ATK and applies a 4s Cold with a 24% chance', () => {
  for (const [id, , atk] of FORMS) {
    const h = battle([op(1, 10, 5, id)]);
    const u = h.unit(1);
    hold(u);
    const wall = h.spawn(WALL, { pos: [10, 7] });
    const seen = [];
    rolls(h, 0.24, seen);
    h.b.forceAttack(u, [wall]);
    h.run(0.5);
    near(1e7 - wall.hp, atk, '100% ATK');
    assert.equal(wall.findBuff('cold'), null, 'the roll failed');
    rolls(h, 0.23, seen);
    h.b.forceAttack(u, [wall]);
    h.runUntil(() => wall.findBuff('cold'), 1);
    near(wall.findBuff('cold').duration, 4, 'duration');
    assert.deepEqual(seen, [0.24, 0.24], 'one roll for each attack');
    assert.deepEqual(h.b.errors, []);
  }
});

test('during the skill attacks add 10% max HP, roll 48% and reach the whole map in any direction', () => {
  for (const [id, hp, atk] of FORMS)
    for (const dir of ['RIGHT', 'UP', 'LEFT', 'DOWN']) {
      const h = battle([op(1, 10, 5, id, dir)]);
      const u = h.unit(1);
      hold(u);
      const far = h.spawn(WALL, { pos: [12, 18] });
      const seen = [];
      rolls(h, 0.47, seen);
      cast(u);
      assert.ok(u.rangeKeySet.has(12 * 21 + 18) && u.rangeKeySet.has(9 * 21 + 2), dir);
      // Her own aura raises her damage as well.
      u.atkCd = 0;
      h.runUntil(() => far.hp < 1e7, 4);
      near(1e7 - far.hp, (atk + hp * 0.1) * 1.12, 'one hit', 1e-3);
      assert.deepEqual(seen, [0.48]);
      assert.ok(far.findBuff('cold'));
      u.skill.stop();
      assert.equal(u.rangeKeySet.has(12 * 21 + 18), false, 'the range is back');
      assert.deepEqual(h.b.errors, []);
    }
});

test('the skill costs 24 SP from 0, starts for any enemy on the map and lasts 3000s with a 24s cooldown', () => {
  const h = battle([op(1, 10, 5)], { timeLimit: 400 });
  const u = h.unit(1);
  hold(u);
  assert.equal(u.skill.spCost, 24);
  h.run(23.5);
  assert.equal(u.skill.activations, 0);
  h.run(2);
  assert.equal(u.skill.activations, 0, 'no enemy yet');
  h.spawn(FLYER, { pos: [12, 18] });
  h.step(3);
  assert.equal(u.skill.active, true);
  near(u.skill.timeLeft, 3000, 'duration', 0.2);
  h.run(200);
  assert.equal(u.skill.active, true);
  u.skill.stop();
  near(u.skill.cooldownUntil - h.b.time, 24, 'cooldown', 0.1);
});

test('allies on the whole map deal 12% more damage, summons 24%, copies do not stack', () => {
  const token = { kind: 'token', uid: 4, tokenId: POLLUX, ownerUid: 3, row: 10, col: 4, dir: 'RIGHT' };
  const h = battle([op(1, 12, 9), op(2, 12, 8, E), op(3, 9, 2, CASTORICE + 'a'), token]);
  const [u, v, ally, pollux] = [1, 2, 3, 4].map((id) => h.unit(id));
  hold(u, v, ally, pollux);
  const wall = h.spawn(WALL, { pos: [12, 5] });
  const damage = (source) => {
    const hp = wall.hp;
    hitFor(h, source, wall);
    return hp - wall.hp;
  };
  // Relative to the damage without the skill: Castorice's own effects stay out of it.
  const before = [ally, pollux].map(damage);
  const ratios = () => [ally, pollux].map((x, i) => Math.round((damage(x) / before[i]) * 1e6) / 1e6);
  cast(u);
  assert.deepEqual(ratios(), [1.12, 1.24]);
  cast(v);
  h.run(0.5);
  assert.deepEqual(ratios(), [1.12, 1.24], 'two copies');
  h.b.retreat(u);
  assert.deepEqual(ratios(), [1.12, 1.24], 'the other copy holds it');
  v.skill.stop();
  assert.deepEqual(ratios(), [1, 1], 'over');
  assert.deepEqual(h.b.errors, []);
});

test('the cast removes the debuffs of every friendly unit and keeps buffs and own drawbacks', () => {
  const h = battle([op(1, 10, 5), op(2, 12, 9, DUMMY), op(3, 9, 2, DUMMY)]);
  const [u, x, y] = [1, 2, 3].map((id) => h.unit(id));
  const foe = h.spawn(WALL, { pos: [10, 8] });
  h.b.applyStatus(x, 'stun', { source: foe, duration: 9 });
  h.b.addBuff(x, { key: 'foe', source: foe, mods: { atkPct: -0.1 } });
  h.b.addBuff(y, { key: 'dot', source: foe, duration: 9, tags: ['dot'] });
  h.b.addBuff(u, { key: 'own-curse', source: foe, duration: 9, mods: { defPct: -0.1 } });
  h.b.addBuff(x, { key: 'blessing', source: u, mods: { atkPct: 0.1 } });
  h.b.addBuff(x, { key: 'harmless', source: foe, tags: ['notDebuff'] });
  h.b.addBuff(x, { key: 'drawback', source: x, mods: { defPct: -0.1 } });
  cast(u);
  assert.deepEqual([x.findBuff('stun'), x.findBuff('foe'), y.findBuff('dot'), u.findBuff('own-curse')], Array(4).fill(null)); // prettier-ignore
  for (const key of ['blessing', 'harmless', 'drawback']) assert.ok(x.findBuff(key), key);
  assert.deepEqual(h.b.errors, []);
});

test('debuffs applied to allies during the skill last 24% shorter, once for each application', () => {
  const h = battle([op(1, 10, 5), op(2, 10, 2, E), op(3, 12, 9, DUMMY)], { timeLimit: 400 });
  const [u, v, x] = [1, 2, 3].map((id) => h.unit(id));
  hold(u, v, x);
  const foe = h.spawn(WALL, { pos: [9, 8] });
  const lasts = (key, apply) => {
    const t = h.b.time;
    apply();
    h.runUntil(() => !x.findBuff(key), 20);
    return h.b.time - t;
  };
  const stun = (duration) => () => h.b.applyStatus(x, 'stun', { source: foe, duration });
  const curse = () => h.b.addBuff(x, { key: 'curse', source: foe, duration: 10, mods: { atkPct: -0.5 } });
  near(lasts('curse', curse), 10, 'without the skill', 0.1);
  cast(u);
  cast(v);
  near(lasts('curse', curse), 7.6, 'two copies shorten it once', 0.1);
  near(lasts('stun', stun(1)), 0.76, 'a short stun', 0.1);
  near(
    lasts('stun', () => {
      stun(5)();
      h.run(3);
      stun(5)();
    }),
    3 + 3.8,
    'a refresh in place counts as a new application',
    0.15,
  );
  const hp = x.hp;
  h.b.applyDot(x, { key: 'burn', source: foe, amount: 10, ticks: 10 });
  h.run(11);
  near(hp - x.hp, 70, 'DoT: 7 of 10 ticks');
  h.b.addBuff(x, { key: 'forever', source: foe, mods: { atkPct: -0.5 } });
  h.b.addBuff(x, { key: 'boon', source: u, duration: 4, mods: { atkPct: 0.5 } });
  h.run(3.5);
  assert.ok(x.findBuff('boon'), 'buffs keep their length');
  h.run(20);
  assert.ok(x.findBuff('forever'), 'permanent effects are untouched');
  u.skill.stop();
  v.skill.stop();
  near(lasts('curse', curse), 10, 'over', 0.1);
  assert.deepEqual(h.b.errors, []);
});

test('a weaker debuff that resumes after a stronger one is shortened once', () => {
  const h = battle([op(1, 10, 5), op(3, 12, 9, DUMMY)]);
  const [u, x] = [h.unit(1), h.unit(3)];
  hold(u, x);
  const foe = h.spawn(WALL, { pos: [9, 8] });
  const down = (value, duration) => h.b.applyStatus(x, 'defDown', { source: foe, value, duration });
  cast(u);
  const ends = (apply) => {
    const t = h.b.time;
    apply();
    h.runUntil(() => !x.findBuff('defDown'), 20);
    return h.b.time - t;
  };
  const pushedBack = ends(() => {
    down(0.2, 10);
    h.run(1);
    down(0.5, 2);
  });
  near(pushedBack, 7.6, 'shortened before the stronger one came', 0.1);
  const waited = ends(() => {
    down(0.5, 2);
    h.run(0.5);
    down(0.2, 10);
  });
  near(waited, 0.5 + 7.6, 'applied while the stronger one stood', 0.1);
  assert.deepEqual(h.b.errors, []);
});

test('all enemies move and attack 24% slower while the skill runs, and later spawns too', () => {
  const h = battle([op(1, 10, 5), op(2, 10, 3)]);
  const [u, v] = [h.unit(1), h.unit(2)];
  hold(u, v);
  const enemy = h.spawn(WALKER, { pos: [12, 18] });
  const [move, interval] = [enemy.s.moveSpeed, enemy.s.interval];
  const applied = [];
  h.b.on('debuffApplied', ({ target, buff }) => buff.key === SLOW && applied.push(target.id));
  const slowed = (e) => {
    near(e.s.moveSpeed, move * 0.76, 'move speed');
    near(e.s.interval, interval / 0.76, 'attack interval', 0.02);
  };
  cast(u);
  slowed(enemy);
  const late = h.spawn(WALKER, { pos: [9, 18] });
  h.run(1);
  slowed(late);
  cast(v);
  h.run(1);
  slowed(enemy);
  assert.deepEqual(applied, [enemy.id, late.id], 'one application each');
  u.skill.stop();
  h.run(0.5);
  slowed(enemy);
  v.skill.stop();
  for (const e of [enemy, late]) near(e.s.moveSpeed, move, 'over');
  assert.deepEqual(h.b.errors, []);
});

test('death and retreat end every effect, and a redeployed copy works again', () => {
  for (const leave of ['kill', 'retreat']) {
    const h = battle([op(1, 10, 5), op(2, 10, 3, DUMMY)]);
    const [u, x] = [h.unit(1), h.unit(2)];
    hold(u, x);
    const wall = h.spawn(WALL, { pos: [12, 18] });
    const on = () => [!!x.findBuff(AURA), !!wall.findBuff(SLOW)];
    cast(u);
    assert.deepEqual(on(), [true, true]);
    if (leave === 'kill') h.b.dealDamage({ source: null, target: u, type: 'true', amount: 1e6 });
    else h.b.retreat(u);
    assert.deepEqual(on(), [false, false], leave);
    assert.ok(h.b.redeploy(u, { free: true }));
    h.run(0.5);
    assert.deepEqual(on(), [false, false], 'the skill does not run on');
    hold(u);
    cast(u);
    assert.deepEqual(on(), [true, true]);
    // An ally that returns gets the bonus at once.
    h.b.retreat(x);
    assert.ok(h.b.redeploy(x, { free: true }));
    assert.deepEqual(on(), [true, true]);
    assert.deepEqual(h.b.errors, []);
  }
});

test("another player's units share the effects, and separate battles share nothing", () => {
  const players = [player('p1', 0, [op(1, 10, 5)]), player('p2', 1, [op(2, 10, 3, E), op(3, 12, 9, DUMMY)])];
  const h = battle(null, { players });
  const other = battle([op(1, 10, 5), op(3, 12, 9, DUMMY)]);
  cast(h.unit(1));
  h.run(0.5);
  other.run(0.5);
  for (const uid of [1, 2, 3]) near(h.unit(uid).findBuff(AURA).mods.dmgDealtMul, 1.12, `unit ${uid}`);
  for (const uid of [1, 3]) assert.equal(other.unit(uid).findBuff(AURA), null);
  h.unit(1).skill.stop();
  assert.equal(h.unit(3).findBuff(AURA), null);
  assert.deepEqual([...h.b.errors, ...other.b.errors], []);
});

test('two copies stay inside the script budget through a five-minute battle', () => {
  const h = battle([op(1, 10, 5), op(2, 11, 5, E)], { timeLimit: 400 });
  for (const col of [6, 7, 8]) h.spawn(WALL, { pos: [10, col], mods: { hpMul: 1e6 } });
  h.run(300);
  assert.ok(h.unit(1).skill.active);
  assert.ok(budgetUsed(h.b, 'hsr-cyrene') < 6000, String(budgetUsed(h.b, 'hsr-cyrene')));
  assert.deepEqual(h.b.errors, []);
});

/** A prep phase with Cyrene at (10, 4) facing right; `front` = the chess ids on the next tiles. */
function prep(t, chessId, front, { restaurant = false, where = 'board' } = {}) {
  const quiet = { warn() {}, error() {}, info() {} };
  const registry = createRegistry({ log: quiet });
  const h = makeMatch({ mode: 'solo', seed: 42, data: built.data, registry, fake: true }).start().toPrep(1);
  t.after(() => h.m.dispose());
  const ps = h.ps('p_0');
  for (const p of [...ps.board.values(), ...ps.hand.filter(Boolean)]) if (p.kind === 'chess') ps.returnCopies(p);
  ps.board.clear();
  ps.hand.fill(null);
  ps.temp.fill(null);
  ps.offers.length = 0;
  // Energy leads by far: Castorice's second trait feeds it and leaves Summon to the first.
  ps.layers = { [B('energy')]: 100 };
  ps.bondCountBonus = { [B('energy')]: 10, [B('grand_restaurant')]: restaurant ? 10 : -10 };
  if (where === 'board') give(h.m, ps, chessId, 'board', [10, 4]);
  else give(h.m, ps, chessId, 'hand');
  front.forEach((id, i) => id && give(h.m, ps, id, 'board', [10, 5 + i]));
  ps.recompute();
  assert.equal(!!ps.bonds[B('grand_restaurant')]?.active, restaurant);
  return { h, ps, start: () => h.m.dispatch(ps, 'onPrepStart', {}), summon: () => ps.layers[B('summon')] ?? 0 };
}

test('at prep start the 获得时 traits of the 1 or 2 operators in front run once more', (t) => {
  const [a, b] = [CASTORICE + 'a', CASTORICE + 'b'];
  for (const [chessId, front, gain] of [
    [A, [a], 3],
    [A, [null, a], 0],
    [A, [b, a], 6],
    [E, [a, b], 9],
    [E, [null, a], 3],
    [E, [A, a], 6], // the second Cyrene stands behind Castorice and triggers her too
    [E, [null, null, a], 0],
    [E, [A, A], 0],
  ]) {
    const p = prep(t, chessId, front);
    p.start();
    assert.equal(p.summon(), gain, `${chessId} ${front}`);
    p.start();
    assert.equal(p.summon(), gain * 2, 'every prep phase');
    assert.deepEqual(p.h.logs.error, []);
  }
});

test('the trait needs her on the board', (t) => {
  const p = prep(t, E, [CASTORICE + 'a'], { where: 'hand' });
  p.start();
  assert.equal(p.summon(), 0);
});

test('The Grand Restaurant and Mydei add their own repeats to each triggered trait', (t) => {
  const restaurant = prep(t, A, [CASTORICE + 'a'], { restaurant: true });
  restaurant.start();
  assert.equal(restaurant.summon(), 6, 'one extra pass');

  // Mydei in front: his trait runs and stores a repeat, which the second operator's trait spends.
  const both = prep(t, E, [MYDEI, CASTORICE + 'a']);
  both.start();
  assert.equal(both.summon(), 6);
  assert.equal(both.ps.counters['mydei:pending'], 0);

  // With both: Mydei twice (2 repeats stored), then Castorice 1 + 1 + 1.
  const all = prep(t, E, [MYDEI, CASTORICE + 'a'], { restaurant: true });
  all.start();
  assert.equal(all.summon(), 9);
  assert.equal(all.ps.counters['mydei:pending'], 1);
});

test('the kit loads and fights in the SES sandbox worker', async (t) => {
  const set = compose('sandbox', IDS.slice(0, 2));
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
    battleId: 'cyrene-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [player('p1', 0, [op(1, 10, 3), op(2, 10, 5, E, 'UP')])],
    routes: [{ start: [9, 8], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1046_agent', count: 2, interval: 1, routeIndex: 0 }],
    enemyOverrides: { enemy_1046_agent: { stats: { maxHp: 1e6, moveSpeed: 0.01 } } },
  });
  const events = [];
  for (let i = 0; i < 40; i++) {
    await host.step(30);
    events.push(...host.battle.drainEvents());
  }
  assert.ok(events.some((e) => e[0] === 'skill' && e[2] === 1));
  assert.ok(events.some((e) => e[0] === 'status' && e[2] === SLOW && e[3] === 1));
  assert.ok(events.some((e) => e[0] === 'status' && e[2] === AURA && e[3] === 1));
  assert.ok(events.some((e) => e[0] === 'status' && e[2] === 'cold' && e[3] === 1));
});
