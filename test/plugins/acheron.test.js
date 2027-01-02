// Acheron: Crimson Knot, enhanced attacks, kill trait, AoE ATK spread. Composed without media.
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
const DREAM = 'bond_x_currency_protocol_dreamweave';
const ACHERON = 'chess_x_hsr_acheron_one_';
const GARRISON = 'garrison_x_hsr_acheron_kill_layers';
const WALL = 'enemy_acheron_wall';
const FLYER = 'enemy_acheron_flyer';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode) {
  const ids = ['currency-protocol', 'hsr-acheron'];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-acheron-'));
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

const bond = (tier, layers = 0) => ({ active: true, tier, count: tier, layers });
const unitAt = (uid, row, col, form = 'a') => ({
  kind: 'chess',
  uid,
  chessId: ACHERON + form,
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

const MARK = 'plugin:hsr-acheron:crimson-knot';
const stacks = (enemy) => enemy.findBuff(MARK)?.stacks ?? 0;
/** Hold basic attacks, so that a test controls every hit. */
const hold = (...units) => units.forEach((u) => (u.atkCd = 1e6));
const slow = (h, source, target) => h.b.applyStatus(target, 'slow', { source, duration: 5, value: 0.3 });
const dot = (h, source, target) => h.b.applyDot(target, { key: 'test:dot', source, type: 'arts', amount: 1, ticks: 5 });
/** n stacks through the talent. */
const mark = (h, source, target, n) => {
  for (let i = 0; i < n; i++) dot(h, source, target);
};
const kill = (h, source, target) => h.b.dealDamage({ source, target, amount: 1e9, type: 'phys', isAttack: true });

/** Direct hits of `source` as [target, amount]; DoTs, threads and spread payouts are left out. */
function hitsOf(h, source) {
  const seen = [];
  h.b.on('damageApplied', (c) => {
    if (c.source === source && c.dmg.isAttack) seen.push([c.target, c.amount, c.dmg]);
  });
  return seen;
}

/** Start the skill without a strike yet. */
function cast(h, u) {
  hold(u);
  h.step(); // new enemies enter the range index
  u.skill.cooldownUntil = 0;
  u.skill.setSpTotal(49);
  assert.equal(u.skill.activate('test'), true);
}

/** Let only the roll of the AoE ATK bond be decided by the test. */
function rig(h) {
  const chance = h.b.rng.chance.bind(h.b.rng);
  const state = { on: false, rolls: 0 };
  h.b.rng.chance = (p) => {
    if (p !== 0.2) return chance(p);
    state.rolls++;
    return state.on;
  };
  return state;
}

test('both forms match the archive', () => {
  const grid = ['0,0', '-1,1', '-1,2', '0,1', '0,2', '1,1', '1,2'].sort();
  for (const [form, maxHp, atk, def, gid, gain, cap] of [
    ['a', 2000, 800, 280, GARRISON, 1, 16],
    ['b', 2550, 1000, 345, `${GARRISON}_elite`, 2, 32],
  ]) {
    const rec = built.data.chess[ACHERON + form];
    assert.deepEqual([rec.name, rec.tier, rec.position, rec.dmgType], ['黄泉', 4, 'MELEE', 'phys']);
    assert.deepEqual(rec.bonds, [AREA, DREAM]);
    assert.deepEqual(rec.garrisonIds, [gid]);
    const s = rec.stats;
    assert.deepEqual([s.maxHp, s.atk, s.def, s.bat, s.blockCnt], [maxHp, atk, def, 1.25, 2]);
    assert.deepEqual(rec.rangeGrid.map((c) => c.join()).sort(), grid);
    const g = built.data.garrisons[gid];
    assert.deepEqual([g.bb.bond_add_count, g.bb.max_add_count_per_battle, g.bbStr.bond_type], [gain, cap, 'bond_self']);
    assert.ok(g.desc.includes(`+${gain}（每回合至多叠加${cap}层）`));
  }
});

test('every language covers both forms with the same numbers', () => {
  const load = (lang) => JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8')).files;
  const numbers = (s) => [...new Set(s.match(/\d+/g) ?? [])].filter((n) => n !== '1').sort();
  const names = { en: 'Acheron', ja: '黄泉', ko: '아케론', 'zh-TW': '黃泉' };
  const en = load('en');
  for (const [lang, name] of Object.entries(names)) {
    const files = load(lang);
    for (const form of ['a', 'b']) {
      const own = files.chess[ACHERON + form];
      assert.equal(own.name, name);
      assert.ok(own.skill.name);
      for (const key of ['skill', 'trait', ...(form === 'b' ? ['traitBase'] : [])])
        assert.deepEqual(numbers(own[key].desc), numbers(en.chess[ACHERON + form][key].desc), `${lang} ${key}`);
    }
    for (const id of [GARRISON, `${GARRISON}_elite`])
      assert.deepEqual(numbers(files.garrisons[id].desc), numbers(en.garrisons[id].desc), `${lang} ${id}`);
  }
});

test('basics deal 50% ATK and half of it within 1 tile, to ground enemies', () => {
  for (const [form, atk] of [
    ['a', 800],
    ['b', 1000],
  ]) {
    const h = battle([['u', 10, 3, form]]);
    const u = h.unit('u');
    const main = h.spawn(WALL, { pos: [10, 4] });
    const side = h.spawn(WALL, { pos: [10, 5] });
    h.spawn(WALL, { pos: [10, 6] });
    h.spawn(FLYER, { pos: [10, 4] });
    const hits = hitsOf(h, u);
    h.runUntil(() => hits.length, 3);
    assert.deepEqual(
      hits.map(([e, n]) => [e, Math.round(n)]),
      [
        [main, atk / 2],
        [side, atk / 4],
      ],
    );
    assert.equal(stacks(main), 0, 'damage alone applies nothing');
    assert.deepEqual(h.b.errors, []);
  }
});

test('every debuff applied in range gives 1 stack and 2 Energy, whoever applied it', () => {
  const h = battle([
    ['u', 10, 3],
    ['ally', 12, 0],
  ]);
  const [u, ally] = [h.unit('u'), h.unit('ally')];
  hold(u, ally);
  const foe = h.spawn(WALL, { pos: [10, 5] });
  const flyer = h.spawn(FLYER, { pos: [11, 4] });
  const far = h.spawn(WALL, { pos: [10, 6] });
  u.skill.setSpTotal(0);
  const step = (fn, enemy, count, sp, label) => {
    fn();
    assert.equal(stacks(enemy), count, label);
    near(u.skill.spTotal, sp, label);
  };
  step(() => slow(h, ally, foe), foe, 1, 2, 'status');
  step(() => dot(h, ally, foe), foe, 2, 4, 'DoT');
  step(() => dot(h, u, foe), foe, 3, 6, 'her own');
  step(() => h.b.applyStatus(foe, 'palsy', { source: ally, value: 1 }), foe, 4, 8, 'Paralysis');
  step(() => h.b.addBuff(foe, { key: 'x', source: ally, duration: 3, mods: { defPct: -0.1 } }), foe, 5, 10, 'buff');
  step(() => h.b.addBuff(foe, { key: 'y', source: ally, debuff: false }), foe, 5, 10, 'neutral mark');
  step(() => dot(h, ally, flyer), flyer, 1, 12, 'aerial');
  step(() => dot(h, ally, far), far, 0, 12, 'out of range');
  step(() => slow(h, u, ally), foe, 5, 12, 'a friendly target');
  assert.equal(foe.findBuff(MARK).timeLeft, Infinity);
  assert.equal(h.b.areaAttack.isDebuff(foe, foe.findBuff(MARK)), false);
  assert.deepEqual(h.b.errors, []);
});

test('an aura that renews its status counts once until it lapses, a later application counts again', () => {
  const h = battle([['u', 10, 3]]);
  const u = h.unit('u');
  hold(u);
  const foe = h.spawn(WALL, { pos: [10, 4] });
  for (let i = 0; i < 6; i++) {
    h.b.applyStatus(foe, 'defDown', { source: u, value: 0.2, duration: 0.6 });
    h.run(0.5);
  }
  assert.equal(stacks(foe), 1);
  h.run(1);
  h.b.applyStatus(foe, 'defDown', { source: u, value: 0.2, duration: 0.6 });
  assert.equal(stacks(foe), 2);
});

test('an aura that applies a one-tick debuff on every tick counts once', () => {
  const h = battle([['u', 10, 3]]);
  const u = h.unit('u');
  hold(u);
  const foe = h.spawn(WALL, { pos: [10, 4] });
  for (let i = 0; i < 30; i++) {
    h.b.applyStatus(foe, 'fragile', { source: u, value: 0.2, duration: 1 / 30 });
    h.step(1);
  }
  assert.equal(stacks(foe), 1);
});

test('independent debuffs of one source count each, however close together', () => {
  const h = battle([['u', 10, 3]]);
  const u = h.unit('u');
  hold(u);
  const foe = h.spawn(WALL, { pos: [10, 4] });
  const stun = () => h.b.applyStatus(foe, 'stun', { source: u, duration: 0.2 });
  stun();
  // 6 ticks is the very tick a 0.2s stun runs out.
  [6, 7, 9].forEach((ticks, i) => {
    h.step(ticks);
    assert.ok(!foe.findBuff('stun'), 'the last one has run out');
    stun();
    assert.equal(stacks(foe), i + 2, `0.2s stuns ${ticks} ticks apart`);
  });
  const other = h.spawn(WALL, { pos: [10, 5] });
  for (let i = 0; i < 3; i++) {
    h.b.applyStatus(other, 'defDown', { source: u, value: 0.2, duration: 5 });
    h.step(6);
  }
  assert.equal(stacks(other), 3, 'a long debuff applied again is no aura');
});

test('four enhanced attacks hit all in range and spend the stacks of the most marked enemy', () => {
  for (const [form, atk] of [
    ['a', 800],
    ['b', 1000],
  ]) {
    const h = battle([['u', 10, 3, form]]);
    const u = h.unit('u');
    near(u.skill.spTotal, 9, 'initial SP', 0.1);
    assert.deepEqual([u.skill.spCost, u.skill.spec.endCooldown], [49, 9]);
    hold(u);
    const a = h.spawn(WALL, { pos: [9, 4] });
    const b = h.spawn(WALL, { pos: [10, 5] });
    const fly = h.spawn(FLYER, { pos: [11, 5] });
    const out = h.spawn(WALL, { pos: [10, 6] });
    mark(h, u, a, 3);
    mark(h, u, b, 5);
    cast(h, u);
    const hits = hitsOf(h, u);
    u.atkCd = 0;
    h.runUntil(() => !u.skill.active, 8);
    near(u.skill.cooldownUntil - h.b.time, 9, 'cooldown', 0.1);
    const extra = hits.filter(([, , d]) => d.tags?.includes(MARK));
    assert.deepEqual(
      extra.map(([e, n]) => [e, Math.round(n)]),
      [
        [b, Math.round(atk * 0.2 * 5)],
        [a, Math.round(atk * 0.2 * 3)],
      ],
    );
    const plain = hits.filter(([, , d]) => !d.tags?.includes(MARK));
    for (const foe of [a, b, fly]) assert.equal(plain.filter(([e]) => e === foe).length, 4);
    for (const [, n] of plain) near(n, atk / 2, 'enhanced hit', 0.01);
    assert.ok(!hits.some(([e]) => e === out));
    const ids = [...new Set(plain.map(([, , d]) => d.attackId))];
    assert.deepEqual([extra[0][2].attackId, extra[1][2].attackId], ids.slice(0, 2), 'same attack');
    assert.deepEqual([stacks(a), stacks(b)], [0, 0]);
    assert.deepEqual(h.b.errors, []);
  }
});

test('basic attacks keep the stacks, and debuffs during the skill mark without Energy', () => {
  const h = battle([['u', 10, 3]]);
  const u = h.unit('u');
  hold(u);
  const foe = h.spawn(WALL, { pos: [10, 4] });
  mark(h, u, foe, 2);
  h.b.forceAttack(u, [foe]);
  assert.equal(stacks(foe), 2);
  cast(h, u);
  mark(h, u, foe, 1);
  assert.deepEqual([stacks(foe), u.skill.spTotal], [3, 0]);
});

test('an aerial enemy alone starts the skill', () => {
  const h = battle([['u', 10, 3]]);
  const u = h.unit('u');
  u.skill.setSpTotal(49);
  h.run(1);
  assert.equal(u.skill.active, false, 'no target yet');
  const fly = h.spawn(FLYER, { pos: [10, 5] });
  const hits = hitsOf(h, u);
  h.runUntil(() => hits.length === 4, 8);
  assert.ok(hits.every(([e]) => e === fly));
});

test('the stacks of a defeated enemy move to one enemy within 1 tile', () => {
  const h = battle([['u', 10, 3]]);
  const u = h.unit('u');
  hold(u);
  const first = h.spawn(WALL, { pos: [10, 5] });
  const next = h.spawn(WALL, { pos: [10, 6] });
  const far = h.spawn(WALL, { pos: [10, 8] });
  mark(h, u, first, 4);
  mark(h, u, next, 1);
  u.skill.setSpTotal(0);
  kill(h, null, first);
  assert.deepEqual([stacks(next), stacks(far)], [4, 0], 'also outside her range');
  assert.equal(u.skill.spTotal, 0, 'a transfer is no debuff');
  kill(h, null, next);
  assert.equal(stacks(far), 0, 'too far');
  // One recipient only, also after she left the field.
  const group = [3, 4, 5].map((c) => h.spawn(WALL, { pos: [11, c] }));
  mark(h, u, group[1], 3);
  h.b.retreat(u);
  mark(h, u, group[0], 2);
  assert.equal(stacks(group[0]), 0, 'no talent off the field');
  kill(h, null, group[1]);
  assert.deepEqual([stacks(group[0]), stacks(group[2])].sort(), [0, 3]);
  assert.deepEqual(h.b.errors, []);
});

test('an enhanced attack that kills the most marked enemy spends its stacks on the next one', () => {
  const h = battle([['u', 10, 3]], { [DREAM]: bond(1) });
  const u = h.unit('u');
  hold(u);
  const weak = h.spawn(WALL, { pos: [10, 4] });
  const wall = h.spawn(WALL, { pos: [10, 5] });
  mark(h, u, weak, 6);
  weak.hp = 100;
  cast(h, u);
  const hits = hitsOf(h, u);
  u.atkCd = 0;
  h.runUntil(() => hits.length >= 3, 3);
  const [target, amount] = hits.find(([, , d]) => d.tags?.includes(MARK));
  assert.equal(target, wall);
  near(amount, 160 * 6, 'moved stacks', 0.01);
  assert.equal(stacks(wall), 0);
});

test('kills by the extra hit are hers and add layers up to the cap, also after a redeployment', () => {
  for (const [form, gain, cap] of [
    ['a', 1, 16],
    ['b', 2, 32],
  ]) {
    const h = battle([['u', 10, 3, form]], { [DREAM]: bond(1), [AREA]: { ...bond(0), active: false } });
    const u = h.unit('u');
    hold(u);
    const base = h.b.getPlayer('p1').bonds[DREAM].layers;
    const layers = () => h.b.getPlayer('p1').bonds[DREAM].layers - base;
    const foe = h.spawn(WALL, { pos: [10, 4] });
    mark(h, u, foe, 10);
    foe.hp = u.s.atk * 0.5 + 1;
    cast(h, u);
    u.atkCd = 0;
    h.runUntil(() => !foe.alive, 3);
    assert.equal(layers(), gain, 'the extra hit killed it');
    kill(h, null, h.spawn(WALL, { pos: [10, 4] }));
    assert.equal(layers(), gain, 'not her kill');
    for (let i = 0; i < 5; i++) kill(h, u, h.spawn(WALL, { pos: [10, 4] }));
    assert.equal(layers(), 6 * gain);
    h.b.retreat(u);
    h.step(2);
    h.b.redeploy(u, { free: true });
    h.step(2);
    for (let i = 0; i < 14; i++) kill(h, u, h.spawn(WALL, { pos: [10, 4] }));
    assert.equal(layers(), cap, 'capped');
    assert.equal(h.b.getPlayer('p1').bonds[AREA].layers, 0, 'inactive bond');
    assert.deepEqual(h.b.errors, []);
  }
});

test('copies of two players share the stacks but keep their own Energy and layers', () => {
  const h = battle([['one', 10, 3]], { [DREAM]: bond(1) }, [['two', 11, 3, 'b']]);
  const [one, two] = [h.unit('one'), h.unit('two')];
  hold(one, two);
  const foe = h.spawn(WALL, { pos: [10, 5] });
  const other = h.spawn(WALL, { pos: [10, 6] });
  one.skill.setSpTotal(0);
  two.skill.setSpTotal(0);
  dot(h, one, foe);
  assert.equal(stacks(foe), 2, 'one each');
  assert.deepEqual([one.skill.spTotal, two.skill.spTotal], [2, 2]);
  const layers = (p) => h.b.getPlayer(p).bonds[DREAM].layers;
  const before = [layers('p1'), layers('p2')];
  kill(h, two, foe);
  assert.equal(stacks(other), 2, 'moved once');
  assert.deepEqual([layers('p1') - before[0], layers('p2') - before[1]], [0, 2]);
  assert.deepEqual(h.b.errors, []);
});

test('a debuff spread by the AoE ATK bond marks its recipient once and does not loop', () => {
  const h = battle([['u', 10, 3]], { [AREA]: bond(3) });
  const u = h.unit('u');
  hold(u);
  const spread = rig(h);
  const from = h.spawn(WALL, { pos: [10, 4] });
  const to = h.spawn(WALL, { pos: [10, 5] });
  dot(h, u, from);
  assert.deepEqual([stacks(from), stacks(to)], [1, 0]);
  u.skill.setSpTotal(0);
  spread.on = true;
  h.b.dealDamage({ source: u, target: from, amount: 100, type: 'phys', isAttack: true });
  assert.deepEqual([stacks(from), stacks(to)], [1, 1]);
  assert.equal(u.skill.spTotal, 2);
  assert.equal(spread.rolls, 1);
  // Two enemies, each hit rolls once, and the extra hit rolls once more.
  spread.rolls = 0;
  cast(h, u);
  h.b.forceAttack(u, [from, to]);
  assert.equal(spread.rolls, 3);
  assert.deepEqual(h.b.errors, []);
});

test('the mark itself is never spread', () => {
  const h = battle([['u', 10, 3]], { [AREA]: bond(3) });
  const u = h.unit('u');
  hold(u);
  const spread = rig(h);
  const from = h.spawn(WALL, { pos: [10, 4] });
  const to = h.spawn(WALL, { pos: [10, 5] });
  h.b.addBuff(from, { key: 'brief', source: u, duration: 0.1, mods: { defPct: -0.1 } });
  h.run(0.5);
  assert.equal(stacks(from), 1);
  spread.on = true;
  h.b.dealDamage({ source: u, target: from, amount: 100, type: 'phys', isAttack: true });
  assert.deepEqual([spread.rolls, stacks(to)], [0, 0]);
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
    battleId: 'acheron-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 90,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [unitAt(1, 9, 4), { ...unitAt(2, 11, 6), dir: 'UP' }],
        bonds: { [AREA]: bond(3), [DREAM]: bond(1) },
      },
    ],
    routes: [{ start: [10, 10], end: [10, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 40, interval: 0.5, routeIndex: 0 }],
  });
  // 40s of natural recovery fill the bar. The thread between the two slows enemies, which must speed that up.
  let castAt = null;
  for (let i = 0; i < 45 && castAt == null; i++) {
    const { snap } = await host.step(30);
    if (snap.units.some((row) => row[7] & UF.SKILL)) castAt = snap.t;
  }
  assert.ok(castAt != null && castAt < 30, `the skill starts early in the sandbox: ${castAt}`);
});
