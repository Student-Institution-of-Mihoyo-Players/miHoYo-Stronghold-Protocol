// Hanya (寒鸦), composed without media.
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
import { specBounds } from '../../server/match/fields.js';
import { makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const HANYA = 'chess_x_hsr_hanya_one_a';
const ELITE = 'chess_x_hsr_hanya_one_b';
const TRAIT = 'garrison_x_hsr_hanya_front_layers';
const COMBO = B('combo');
const FLEET = B('xianzhou_fleet');
// Neutral vanilla operator.
const ALLY = 'chess_char_1_01_a';
const IDS = ['currency-protocol', 'hsr-hanya'];
const WALL = 'enemy_hanya_wall';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, version = undefined) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-hsr-hanya-'));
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
  const set = buildContentSet({ registry, ids: IDS, version });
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

// Items: ATK +15% (elite form +25%), DEF +20%.
const HAMMER = 'chess_item_1_01_e_a';
const SHIELD = 'chess_item_1_02_e_a';
const chessUnit = ([uid, chessId, row, col, opts = {}]) => ({
  kind: 'chess',
  uid,
  chessId,
  row,
  col,
  dir: opts.dir ?? 'RIGHT',
  items: opts.items ?? [],
});

function battle(units, { partner = null, bonds = {}, ...opts } = {}) {
  const players = [{ playerId: 'p1', seat: 0, units: units.map(chessUnit), bonds }];
  if (partner) players.push({ playerId: 'p2', seat: 1, units: partner.map(chessUnit), bonds: structuredClone(bonds) });
  const h = makeBattle({ data, stage: flatStage(), players, ...opts });
  h.step(1);
  return h;
}
const active = () => ({
  [COMBO]: { active: true, tier: 0, layers: 0 },
  [FLEET]: { active: false, tier: 0, layers: 0 },
});
const layers = (h, id = COMBO, pid = 'p1') => h.b.getPlayer(pid).bonds[id]?.layers ?? 0;

/** One skill start of `unit`: an extra cast by default, so no energy or cooldown is involved. */
function start(h, unit, extra = true) {
  unit.skill.stop();
  h.b.emit('skillStart', { unit, skill: unit.skill, reason: 'test', extra });
}
/** Fill her energy and let the enemy in range start the skill. */
function cast(h, hanya) {
  hanya.skill.gainSp(99, 'talent');
  h.runUntil(() => hanya.skill.active, 2);
  assert.equal(hanya.skill.active, true, 'the skill runs');
}

test('both forms, bonds, trait records and every translation compose', () => {
  const range = [-1, 0, 1].flatMap((row) => [-1, 0, 1, 2].map((col) => [row, col]));
  for (const [id, atk, hp, def, trait, gain, cap] of [
    [HANYA, 270, 1250, 95, TRAIT, 1, 12],
    [ELITE, 340, 1575, 120, TRAIT + '_elite', 2, 24],
  ]) {
    const rec = built.data.chess[id];
    assert.equal(rec.tier, 4);
    assert.equal(rec.position, 'RANGED');
    assert.deepEqual(rec.bonds, [COMBO, FLEET]);
    const { stats } = rec;
    assert.deepEqual([stats.atk, stats.maxHp, stats.def, stats.bat, stats.blockCnt], [atk, hp, def, 1.9, 1]);
    assert.deepEqual(rec.rangeGrid, range);
    assert.deepEqual(rec.garrisonIds, [trait]);
    const garrison = built.data.garrisons[trait];
    assert.equal(garrison.eventType, 'IN_BATTLE');
    assert.deepEqual([garrison.bb.bond_add_count, garrison.bb.max_add_count_per_battle], [gain, cap]);
    assert.equal(garrison.bbStr.bond_type, 'bond_self');
    const names = { en: 'Hanya', ja: '寒鴉', ko: '한아', 'zh-TW': '寒鴉' };
    for (const [lang, name] of Object.entries(names)) {
      const { files } = JSON.parse(
        contentSetFiles(built)
          .get('i18n/' + lang + '.json')
          .body.toString('utf8'),
      );
      const own = files.chess[id];
      assert.equal(own.name, name);
      assert.ok(own.skill.name);
      assert.match(own.skill.desc, /50.*(5.*2|2.*5)/s);
      assert.match(own.trait.desc, /100%.*3/s);
      assert.match(files.garrisons[trait].desc, new RegExp(`${gain}.*${cap}`));
    }
  }
});

test('basic attack: 100% ATK as Physical damage to one enemy', () => {
  const h = battle([['h', HANYA, 10, 5]]);
  const hanya = h.unit('h');
  const seen = [];
  h.b.on('damageApplied', ({ source, dmg, hpRemoved }) => source === hanya && seen.push([dmg.type, hpRemoved]));
  h.spawn(WALL, { pos: [10, 7] });
  h.spawn(WALL, { pos: [11, 6] });
  h.runUntil(() => seen.length > 0, 4);
  h.step(5);
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], 'phys');
  near(seen[0][1], 270, 'damage', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('the skill: 30 energy, 20 at the start, 10s, waits for an enemy and cools down for 10s', () => {
  const h = battle([['h', HANYA, 10, 5]]);
  const { skill } = h.unit('h');
  assert.deepEqual([skill.spCost, skill.maxCharges], [30, 1]);
  near(skill.sp, 20, 'initial energy', 0.1);
  skill.gainSp(99, 'talent');
  h.step(30);
  assert.equal(skill.active, false, 'no enemy in range');
  h.spawn(WALL, { pos: [10, 6] });
  h.runUntil(() => skill.active, 1);
  near(skill.timeLeft, 10, 'duration', 0.05);
  h.step(30 * 9);
  assert.equal(skill.active, true);
  h.step(45);
  assert.equal(skill.active, false);
  skill.gainSp(99, 'talent');
  h.step(30 * 9);
  assert.equal(skill.active, false, 'cooldown');
  h.step(30);
  assert.equal(skill.active, true);
  assert.deepEqual(h.b.errors, []);
});

test('the skill aura: +50 ATK Speed and 2 energy after 5s and 10s for units in range', () => {
  const h = battle([
    ['h', HANYA, 10, 5],
    ['in', ALLY, 9, 6],
    ['out', ALLY, 12, 9],
  ]);
  const [hanya, ally, out] = ['h', 'in', 'out'].map((id) => h.unit(id));
  const gains = [];
  h.b.on('spGain', ({ unit, amount, reason }) => reason === 'skill' && gains.push([unit, amount, h.b.time]));
  for (const unit of [ally, out]) unit.skill.sp = 0;
  h.spawn(WALL, { pos: [10, 6] });
  cast(h, hanya);
  const t0 = h.b.time;
  assert.deepEqual([hanya.s.aspd, ally.s.aspd, out.s.aspd], [150, 150, 100]);
  // Keep the receiver ready to take energy: its own skill neither fills nor starts.
  for (let i = 0; i < 30 * 11; i++) {
    ally.skill.stop();
    ally.skill.charges = 0;
    ally.skill.sp = 0;
    h.step(1);
  }
  const mine = gains.filter(([unit]) => unit === ally);
  assert.deepEqual(
    mine.map(([, amount]) => amount),
    [2, 2],
  );
  near(mine[0][2] - t0, 5, 'first pulse', 0.1);
  near(mine[1][2] - t0, 10, 'second pulse', 0.1);
  assert.equal(
    gains.some(([unit]) => unit === out),
    false,
  );
  assert.equal(
    gains.some(([unit]) => unit === hanya),
    false,
    'her running skill takes no energy',
  );
  assert.deepEqual([hanya.s.aspd, ally.s.aspd], [100, 100], 'ends with the skill');
  assert.deepEqual(h.b.errors, []);
});

test('the aura follows movement, ends on retreat and does not stack between two players', () => {
  const h = battle(
    [
      ['h', HANYA, 10, 5],
      ['a', ALLY, 10, 6],
    ],
    { partner: [['e', ELITE, 9, 6]] },
  );
  const [hanya, ally, other] = ['h', 'a', 'e'].map((id) => h.unit(id));
  h.spawn(WALL, { pos: [10, 6] });
  cast(h, hanya);
  cast(h, other);
  assert.equal(ally.s.aspd, 150, 'once');
  h.b.retreat(hanya);
  assert.equal(ally.s.aspd, 150, 'the other copy still covers it');
  h.b.retreat(other);
  assert.equal(ally.s.aspd, 100);
  h.b.redeploy(hanya);
  assert.equal(ally.s.aspd, 100, 'the skill does not survive a redeploy');
  cast(h, hanya);
  assert.equal(ally.s.aspd, 150);
  h.b.relocate(ally, 12, 9);
  h.step(9);
  assert.equal(ally.s.aspd, 100, 'left the range');
  assert.deepEqual(h.b.errors, []);
});

test('talent: skill starts on the four neighbouring tiles give 3 energy, or 1s while her skill runs', () => {
  const h = battle([
    ['h', HANYA, 10, 5],
    ['front', ALLY, 10, 6],
    ['up', ALLY, 9, 5],
    ['diagonal', ALLY, 9, 6],
    ['far', ALLY, 10, 7],
  ]);
  const hanya = h.unit('h');
  const gain = (id, extra) => {
    hanya.skill.sp = 0;
    start(h, h.unit(id), extra);
    return hanya.skill.sp;
  };
  assert.deepEqual([gain('front'), gain('up'), gain('diagonal'), gain('far'), gain('h')], [3, 3, 0, 0, 0]);
  assert.equal(gain('up', false), 3, 'ordinary casts too');
  h.spawn(WALL, { pos: [10, 7] });
  cast(h, hanya);
  const left = hanya.skill.timeLeft;
  start(h, h.unit('front'));
  start(h, h.unit('up'));
  start(h, h.unit('diagonal'));
  near(hanya.skill.timeLeft, left + 2, 'two seconds more');
  assert.equal(hanya.skill.sp, 0, 'no energy meanwhile');
  h.b.relocate(h.unit('far'), 11, 5);
  start(h, h.unit('far'));
  near(hanya.skill.timeLeft, left + 3, 'positions are read live');
  h.b.retreat(hanya);
  start(h, h.unit('up'));
  assert.deepEqual(h.b.errors, []);
});

test('a longer skill keeps pulsing every 5s', () => {
  const h = battle([
    ['h', HANYA, 10, 5],
    ['a', ALLY, 9, 5],
    ['r', ALLY, 9, 6],
  ]);
  const [hanya, ally, receiver] = ['h', 'a', 'r'].map((id) => h.unit(id));
  let pulses = 0;
  h.b.on('spGain', ({ unit, reason }) => reason === 'skill' && unit === receiver && pulses++);
  h.spawn(WALL, { pos: [10, 6] });
  cast(h, hanya);
  for (let i = 0; i < 5; i++) start(h, ally);
  for (let i = 0; i < 30 * 16; i++) {
    receiver.skill.stop();
    receiver.skill.charges = 0;
    receiver.skill.sp = 0;
    ally.skill.stop();
    ally.skill.charges = 0;
    ally.skill.sp = 0;
    h.step(1);
  }
  assert.equal(pulses, 3);
  assert.equal(hanya.skill.active, false);
  assert.deepEqual(h.b.errors, []);
});

test('trait: the operator in front has the effects of her first equipment for the whole battle', () => {
  const plain = battle([['a', ALLY, 10, 6]]).unit('a').s;
  const h = battle([
    ['h', HANYA, 10, 5, { items: [HAMMER, SHIELD] }],
    ['a', ALLY, 10, 6],
    ['b', ALLY, 9, 5],
  ]);
  const [hanya, ally, beside] = ['h', 'a', 'b'].map((id) => h.unit(id));
  near(ally.s.atk, plain.atk * 1.15, 'ATK +15%', 0.01);
  near(ally.s.def, plain.def, 'the second item is not shared', 0.01);
  near(beside.s.atk, plain.atk, 'only the tile in front', 0.01);
  near(hanya.s.atk, 270 * 1.15, 'she keeps hers', 0.01);
  assert.deepEqual(ally.items ?? [], [], 'no slot is used');
  h.b.retreat(ally);
  h.b.redeploy(ally);
  near(ally.s.atk, plain.atk * 1.15, 'survives a redeploy', 0.01);
  h.b.retreat(hanya);
  h.step(5);
  near(ally.s.atk, plain.atk * 1.15, 'and her departure', 0.01);
  h.b.redeploy(hanya);
  h.step(5);
  near(ally.s.atk, plain.atk * 1.15, 'is not shared twice', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('trait: an item that changes the skill works for both orders of the lineup', () => {
  // The Reliable Pocket Watch (energy cost -20%) belongs to act 3.
  const act3 = compose('trusted', 'act3autochess@V3_1').data;
  const kept = data;
  setGameData(act3);
  data = new DataSource(act3);
  try {
    const lineup = [
      ['rear', HANYA, 10, 3, { items: ['chess_item_4_11_e_a'] }],
      ['front', HANYA, 10, 4],
    ];
    for (const units of [lineup, lineup.toReversed()]) {
      const h = battle(units);
      assert.deepEqual([h.unit('front').skill.spCost, h.unit('rear').skill.spCost], [24, 24], units[0][0]);
      assert.deepEqual(h.b.errors, []);
    }
  } finally {
    data = kept;
    setGameData(built.data);
  }
});

test('trait: sharing follows her facing, reaches a partner and needs an item with a battle effect', () => {
  const plain = battle([['a', ALLY, 10, 6]]).unit('a').s.atk;
  const left = battle([
    ['h', HANYA, 10, 5, { items: [HAMMER], dir: 'LEFT' }],
    ['a', ALLY, 10, 6],
    ['b', ALLY, 10, 4],
  ]);
  near(left.unit('a').s.atk, plain, 'behind her', 0.01);
  near(left.unit('b').s.atk, plain * 1.15, 'in front of her', 0.01);
  const none = battle([
    ['h', HANYA, 10, 5],
    ['a', ALLY, 10, 6],
  ]);
  near(none.unit('a').s.atk, plain, 'no equipment', 0.01);
  const h = battle([['h', HANYA, 10, 9, { items: [HAMMER] }]], { partner: [['a', ALLY, 10, 10]], bonds: active() });
  near(h.unit('a').s.atk, plain * 1.15, "a partner's operator", 0.01);
  start(h, h.unit('a'));
  assert.deepEqual([layers(h), layers(h, COMBO, 'p2')], [1, 0], 'the gain goes to her owner');
  assert.deepEqual([...left.b.errors, ...none.b.errors, ...h.b.errors], []);
});

test('trait layers: 1 per skill start of the operator in front up to 12, elite 2 up to 24', () => {
  for (const [id, gain, cap] of [
    [HANYA, 1, 12],
    [ELITE, 2, 24],
  ]) {
    const h = battle(
      [
        ['h', id, 10, 5],
        ['a', ALLY, 10, 6],
        ['b', ALLY, 9, 5],
      ],
      { bonds: active() },
    );
    const [hanya, ally, beside] = ['h', 'a', 'b'].map((uid) => h.unit(uid));
    start(h, beside);
    start(h, hanya);
    assert.equal(layers(h), 0, 'only the operator in front');
    start(h, ally);
    assert.equal(layers(h), gain);
    start(h, ally, false);
    assert.equal(layers(h), 2 * gain, 'ordinary and extra casts');
    assert.equal(layers(h, FLEET), 0, 'inactive bonds gain nothing');
    h.b.relocate(ally, 12, 9);
    start(h, ally);
    assert.equal(layers(h), 2 * gain, 'left the tile');
    h.b.relocate(beside, 10, 6);
    start(h, beside);
    assert.equal(layers(h), 3 * gain, 'the tile is checked live');
    h.b.retreat(hanya);
    start(h, beside);
    assert.equal(layers(h), 3 * gain, 'nothing while she is away');
    h.b.redeploy(hanya);
    for (let i = 0; i < 20; i++) start(h, beside);
    assert.equal(layers(h), cap, 'the cap outlives a redeploy');
    assert.deepEqual(h.b.errors, []);
  }
});

test('trait layers: two copies count for themselves and a battle leaks nothing into the next', () => {
  const h = battle(
    [
      ['h', HANYA, 10, 5],
      ['a', ALLY, 10, 6],
      ['e', ELITE, 10, 7, { dir: 'LEFT' }],
    ],
    { bonds: active() },
  );
  for (let i = 0; i < 30; i++) start(h, h.unit('a'));
  assert.equal(layers(h), 12 + 24);
  const two = battle([['a', ALLY, 10, 6]], { bonds: active() });
  start(two, two.unit('a'));
  assert.equal(layers(two), 0);
  assert.deepEqual([...h.b.errors, ...two.b.errors], []);
});

test('the server allows her capped layers in a client battle report', (t) => {
  const h = makeMatch({ data: built.data, fake: true });
  t.after(() => h.m.dispose?.());
  for (const [id, cap] of [
    [HANYA, 12],
    [ELITE, 24],
  ]) {
    const spec = { players: [{ playerId: 'p1', units: [{ uid: 1, chessId: id }], bonds: {} }] };
    const { layerAllow } = specBounds(spec, h.m.gd).players.get('p1');
    assert.deepEqual([layerAllow.get(COMBO), layerAllow.get(FLEET)], [cap, cap]);
  }
});

test('a crowded 120s battle stays inside the script budget', () => {
  const h = battle(
    [
      ['h', HANYA, 10, 5],
      ['e', ELITE, 10, 7, { dir: 'LEFT' }],
      ['f', ALLY, 10, 6],
      ...[9, 11].flatMap((row) => [
        [row + 'x', ALLY, row, 5],
        [row + 'y', ALLY, row, 7],
      ]),
    ],
    { timeLimit: 130, bonds: active() },
  );
  h.spawn(WALL, { pos: [11, 6] });
  h.step(30 * 120);
  assert.ok(h.unit('h').skill.activations >= 3);
  const before = layers(h);
  assert.ok(before > 0, 'real casts feed the trait');
  assert.deepEqual(h.b.errors, []);
});

test('Hanya loads and casts in the SES sandbox', async (t) => {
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
    battleId: 'hanya-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [
          ['r', HANYA, 9, 8],
          ['e', ELITE, 9, 7],
        ].map((unit, i) => ({ ...chessUnit(unit), uid: i + 1 })),
        bonds: {},
      },
    ],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 40, interval: 1, routeIndex: 0 }],
  });
  const casts = new Set();
  for (let i = 0; i < 40; i++) {
    const { snap } = await host.step(30);
    for (const row of snap.units) if (row[7] & UF.SKILL) casts.add(row[0]);
  }
  assert.ok(casts.has(2), 'timed skills start in the sandbox');
});
