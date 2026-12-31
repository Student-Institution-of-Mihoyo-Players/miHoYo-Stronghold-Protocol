// Sparxie, Sparkle, Kafka, Firefly, Blade, Aventurine, Yao Guang and Silver Wolf LV.999, composed without media.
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
import { officialModeId } from '../../shared/versions.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { give, legalTileFor, makeMatch } from '../match/harness.js';

const B = (name) => `bond_x_currency_protocol_${name}`;
const chess = (slug, form = 'a') => `chess_x_hsr_${slug.replaceAll('-', '_')}_one_${form}`;
const CAST = {
  sparxie: { tier: 1, position: 'RANGED', block: 1, bonds: ['elation', 'phantasmoon_games', 'girls_band'] },
  sparkle: { tier: 2, position: 'MELEE', block: 2, bonds: ['elation', 'little_giants', 'dreamweave'] },
  kafka: { tier: 5, position: 'RANGED', block: 0, bonds: ['stellaron_hunters', 'damage_over_time'] },
  firefly: { tier: 2, position: 'MELEE', block: 2, bonds: ['break', 'stellaron_hunters'] },
  blade: { tier: 4, position: 'MELEE', block: 5, bonds: ['high_cloud_quintet', 'stellaron_hunters'] },
  aventurine: { tier: 4, position: 'MELEE', block: 4, bonds: ['stellar_travelers', 'follow_up', 'guard'] },
  'yao-guang': { tier: 3, position: 'RANGED', block: 1, bonds: ['elation', 'ten_thousand_stars'] },
  'silver-wolf-lv999': {
    tier: 3,
    position: 'RANGED',
    block: 1,
    bonds: ['elation', 'phantasmoon_games', 'stellaron_hunters'],
  },
};
const IDS = ['currency-protocol', ...Object.keys(CAST).map((slug) => `hsr-${slug}`)];
const WALL = 'enemy_party_wall';
const ELITE = 'enemy_party_elite';
const ARMORED = 'enemy_party_armored';
const near = (a, b, message, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${message}: ${a} vs ${b}`);

const temp = [];
let built;
let data;

function compose(scriptMode, extraIds = [], version = undefined) {
  const ids = [...IDS, ...extraIds];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-hsr-party-'));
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
  data = new DataSource(
    {
      enemies: {
        [WALL]: enemyRec({ key: WALL, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }),
        [ELITE]: { ...enemyRec({ key: ELITE, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0 }), rank: 'ELITE' },
        [ARMORED]: enemyRec({ key: ARMORED, hp: 1e6, def: 100, res: 0, speed: 0, atk: 0 }),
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

const ELATION_ON = { [B('elation')]: { active: true, tier: 1, count: 3, layers: 0 } };

/** One player's battle. `units`: [uid, slug, row, col, form]. */
function battle(units, bonds = {}, opts = {}) {
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: units.map(([uid, slug, row, col, form = 'a']) => ({
          kind: 'chess',
          uid,
          chessId: chess(slug, form),
          row,
          col,
          dir: 'RIGHT',
        })),
        bonds,
      },
    ],
    ...opts,
  });
  h.step();
  return h;
}

function record(h, event, pick) {
  const seen = [];
  h.b.on(event, (ctx) => {
    const value = pick(ctx);
    if (value !== undefined) seen.push(value);
  });
  return seen;
}

test('the eight characters and Ten-Thousand Stars are translated into every language', () => {
  const load = (lang) => JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8')).files;
  const english = load('en');
  // "1" also counts units in some languages, so only the other values must agree.
  const numbers = (text) =>
    [...new Set(text.replace(/【.*?】/g, '').match(/\d+(\.\d+)?/g) ?? [])].filter((n) => n !== '1').sort();
  for (const lang of ['ja', 'ko', 'zh-TW']) {
    const files = load(lang);
    const same = (a, b, label) => {
      assert.ok(a, `${lang} ${label} is missing`);
      assert.notEqual(a, b, `${lang} ${label} is untranslated`);
      assert.deepEqual(numbers(a), numbers(b), `${lang} ${label} numbers`);
    };
    const bond = B('ten_thousand_stars');
    assert.ok(files.bonds[bond].name !== english.bonds[bond].name && files.bonds[bond].desc);
    for (const slug of Object.keys(CAST))
      for (const form of ['a', 'b']) {
        const id = chess(slug, form);
        const [own, en] = [files.chess[id], english.chess[id]];
        assert.ok(own?.name && own.skill.name, `${lang} ${id}`);
        same(own.skill.desc, en.skill.desc, `${id} skill`);
        same(own.trait.desc, en.trait.desc, `${id} talent`);
        for (const gid of built.data.chess[id].garrisonIds)
          same(files.garrisons[gid]?.desc, english.garrisons[gid].desc, gid);
      }
  }
});

test('all eight characters compose with their shared bonds, traits and English text', () => {
  const en = JSON.parse(contentSetFiles(built).get('i18n/en.json').body.toString('utf8')).files;
  for (const [slug, want] of Object.entries(CAST)) {
    for (const form of ['a', 'b']) {
      const rec = built.data.chess[chess(slug, form)];
      assert.equal(rec.tier, want.tier, slug);
      assert.equal(rec.position, want.position, slug);
      assert.equal(rec.stats.blockCnt, want.block, slug);
      assert.deepEqual(rec.bonds, want.bonds.map(B), slug);
      assert.equal(rec.dmgType, 'phys', slug);
      assert.ok(rec.basicCombat, slug);
      assert.ok(en.chess[chess(slug, form)]?.skill.name, slug);
      for (const id of rec.bonds) assert.ok(built.data.bonds[id], `${slug}: ${id}`);
      for (const id of rec.garrisonIds) {
        assert.ok(built.data.garrisons[id]?.desc, `${slug}: ${id}`);
        assert.ok(en.garrisons[id]?.desc, `${slug}: ${id}`);
      }
    }
  }
  assert.deepEqual(built.data.bonds[B('girls_band')].thresholds, [1, 4]);
  assert.deepEqual(built.data.bonds[B('ten_thousand_stars')].thresholds, [2, 3, 5]);
  for (const name of ['stellaron_hunters', 'little_giants'])
    assert.deepEqual(built.data.bonds[B(name)].thresholds, [2, 3]);
});

test('every kit loads and fights in the SES sandbox', async (t) => {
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
    battleId: 'party-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 60,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: Object.keys(CAST).map((slug, i) => ({
          kind: 'chess',
          uid: i + 1,
          chessId: chess(slug),
          row: 9 + (i % 4),
          col: 2 + 2 * Math.floor(i / 4),
          dir: 'RIGHT',
        })),
        bonds: ELATION_ON,
      },
    ],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 6, interval: 1, routeIndex: 0 }],
  });
  const casts = new Set();
  for (let i = 0; i < 40; i++) {
    const { snap } = await host.step(30);
    for (const row of snap.units) if (row[7] & UF.SKILL) casts.add(row[0]);
  }
  assert.ok(casts.size >= 2, 'timed skills start in the sandbox');
});

test('Sparxie gains 20 Punchline per cast, doubles it from her Energy and hits everyone in range', () => {
  const h = battle([['s', 'sparxie', 10, 3]], ELATION_ON);
  const s = h.unit('s');
  const enemies = [h.spawn(WALL, { pos: [10, 4] }), h.spawn(WALL, { pos: [10, 5] })];
  const team = h.b.elation.teams.get('p1');
  h.step(7);
  s.skill.setSpTotal(0);
  h.step(7);
  const before = [team.points, s.skill.spTotal];
  h.step(30 * 4);
  const energy = s.skill.spTotal - before[1];
  assert.ok(energy > 0.5);
  near(team.points - before[0], energy * 2, 'Energy counts twice', 0.25);
  const hits = record(h, 'damageApplied', (c) => (c.source === s && c.dmg.isSkill ? c.hpRemoved : undefined));
  s.skill.setSpTotal(0);
  h.step(7);
  const points = team.points;
  s.skill.gainSp(99, 'talent');
  h.runUntil(() => hits.length > 0, 3);
  // Read in the tick of the cast: later ticks add Energy again.
  near(team.points - points, 20 + s.skill.spCost * 2, 'cast Punchline');
  h.step(7);
  assert.equal(hits.length, enemies.length);
  for (const hit of hits) near(hit, s.s.atk, 'skill hit', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('Sparxie counts Energy that is gained and spent between two ticks', () => {
  const h = battle([['s', 'sparxie', 10, 3]], ELATION_ON);
  const s = h.unit('s');
  const team = h.b.elation.teams.get('p1');
  h.step(7);
  for (let i = 0; i < 3; i++) {
    s.skill.setSpTotal(0);
    const before = team.points;
    s.skill.gainSp(5, 'talent');
    s.skill.setSpTotal(0);
    near(team.points - before, 10, 'both shares arrive with the gain');
  }
  assert.deepEqual(h.b.errors, []);
});

test('Sparkle speeds up covered Little Giants tiles and weakens enemies without attacking', () => {
  const units = [
    ['s', 'sparkle', 10, 3],
    ['side', 'blade', 11, 3],
    ['corner', 'firefly', 11, 4],
  ];
  const off = battle(units);
  assert.equal(off.unit('side').s.aspd, 100, 'needs the active bond');
  const two = battle(units, { [B('little_giants')]: { active: true, tier: 1, count: 2, layers: 0 } });
  assert.equal(two.unit('side').s.aspd, 110);
  assert.equal(two.unit('corner').s.aspd, 100);
  const h = battle(units, { [B('little_giants')]: { active: true, tier: 2, count: 3, layers: 0 } });
  assert.equal(h.unit('corner').s.aspd, 110);

  const s = h.unit('s');
  const enemy = h.spawn(ARMORED, { pos: [10, 5] });
  const def = enemy.s.def;
  const atk = s.s.atk;
  const feared = record(h, 'statusApplied', (c) => (c.status === 'fear' ? 1 : undefined));
  s.skill.gainSp(99, 'talent');
  h.step(2);
  const attacks = s.stats.attacks;
  near(s.s.atk / atk, 1.5, 'ATK bonus', 0.01);
  h.step(30 * 11);
  assert.equal(s.stats.attacks, attacks, 'no attacks during the skill');
  near(enemy.s.def, def * 0.8, 'DEF down', 1e-3);
  assert.ok(feared.length <= 12);
  h.b.kill(s, null);
  assert.equal(h.unit('side').s.aspd, 100, 'the bonus leaves with her');
  assert.deepEqual(h.b.errors, []);
});

test('Sparkle also speeds up joint-defence allies covered by the shared Little Giants bond', () => {
  const player = (playerId, seat, units, bonds = {}) => ({
    playerId,
    seat,
    units: units.map(([uid, slug, row, col]) => ({
      kind: 'chess',
      uid,
      chessId: chess(slug),
      row,
      col,
      dir: 'RIGHT',
    })),
    bonds,
  });
  const h = makeBattle({
    data,
    stage: flatStage(),
    players: [
      player('p1', 0, [['s', 'sparkle', 10, 3]], {
        [B('little_giants')]: { active: true, tier: 1, count: 2, layers: 0 },
      }),
      player('p2', 1, [
        ['near', 'blade', 11, 3],
        ['far', 'firefly', 11, 5],
      ]),
    ],
  });
  h.step(2);
  assert.equal(h.unit('near').ownerId, 'p2');
  assert.ok(h.unit('near').findBuff('bond:littleGiants:damage'), 'the bond covers the ally');
  assert.equal(h.unit('near').s.aspd, 110);
  assert.equal(h.unit('far').s.aspd, 100);
  h.b.kill(h.unit('s'), null);
  h.step(2);
  assert.equal(h.unit('near').s.aspd, 100);
  assert.deepEqual(h.b.errors, []);
});

test('Kafka applies shock with basics and triggers it with a layer-scaled ratio', () => {
  for (const [form, layers, scale] of [
    ['a', 0, 1],
    ['a', 12, 1.02],
    ['b', 12, 1.04],
  ]) {
    const h = battle([['k', 'kafka', 10, 3, form]], { [B('damage_over_time')]: { active: false, tier: 0, layers } });
    const k = h.unit('k');
    const enemies = [4, 5, 6, 7].map((c) => h.spawn(WALL, { pos: [10, c] }));
    const dots = record(h, 'damageApplied', (c) =>
      c.dmg.tags?.includes('dot') || c.dmg.tags?.includes('shock') ? [c.target.id, c.hpRemoved] : undefined,
    );
    h.b.forceAttack(k, [enemies[0]]);
    h.step(12);
    dots.length = 0;
    k.skill.gainSp(99, 'talent');
    const before = enemies.map((e) => e.hp);
    h.step(1);
    assert.equal(enemies.filter((e, i) => e.hp < before[i]).length, 3, 'three targets');
    // Her own first basic may already have landed beside the forced one. Each instance triggers once.
    assert.ok(dots.length >= 1 && dots.every(([id]) => id === enemies[0].id));
    for (const [, amount] of dots) near(amount, k.s.atk * 0.5 * scale, `trigger at ${layers} layers`, 0.01);
    assert.equal(k.skill.maxCharges, 2);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Firefly holds Sanctuary, breaks enemies, resists Stun and caps her layers', () => {
  const bonds = {
    [B('break')]: { active: true, tier: 0, count: 0, layers: 0 },
    [B('stellaron_hunters')]: { active: true, tier: 1, count: 2, layers: 0 },
  };
  const h = battle([['f', 'firefly', 10, 3]], bonds);
  const f = h.unit('f');
  near(f.s.physTakenMul, 0.9, 'Sanctuary at full HP');
  f.hp = f.s.maxHp * 0.75;
  h.step(10);
  near(f.s.physTakenMul, 0.84, 'two steps lost');
  f.hp = 1;
  h.step(10);
  near(f.s.physTakenMul, 0.63, 'nine steps lost');
  f.hp = f.s.maxHp;

  const wall = h.spawn(WALL, { pos: [10, 4] });
  const elite = h.spawn(ELITE, { pos: [10, 5] });
  for (const e of [wall, elite]) e.toughnessMax = e.toughness = 1000;
  const hp = f.hp;
  f.skill.gainSp(99, 'talent');
  h.step(2);
  assert.equal(f.skill.active, true);
  near(f.hp / hp, 0.7, 'HP cost', 0.02);
  near(f.s.physTakenMul, 0.6, 'Sanctuary during the skill');
  assert.equal(f.s.blockCnt, 3);
  h.b.applyStatus(f, 'stun', { source: wall, duration: 3 });
  assert.ok(!f.s.flags.stun && f.canAct !== false, 'immune to Stun');

  let healed = 0;
  h.b.on('heal', (c) => (healed += c.target === f ? (c.amount ?? 1) : 0));
  for (let i = 0; i < 8; i++) {
    for (const e of [wall, elite]) {
      e.toughnessRecovering = false;
      e.toughness = 1;
    }
    h.b.forceAttack(f, [wall, elite]);
    h.step(4);
  }
  const player = h.b.getPlayer('p1');
  assert.equal(player.bonds[B('stellaron_hunters')].layers, 4, 'normal cap');
  assert.ok(healed > 0, 'heals on each Weakness Break');
  assert.deepEqual(h.b.errors, []);
});

test('Firefly reduces 10 Toughness per basic, 15 against elites, without the Break bond', () => {
  for (const [key, per] of [
    [WALL, 10],
    [ELITE, 15],
  ]) {
    const h = battle([['f', 'firefly', 10, 3]]);
    const f = h.unit('f');
    const enemy = h.spawn(key, { pos: [10, 4] });
    enemy.toughnessMax = enemy.toughness = 1000;
    h.step(60);
    assert.ok(f.stats.attacks >= 1);
    const lost = 1000 - enemy.toughness;
    assert.ok(lost > 0);
    assert.equal(lost % per, 0);
    assert.ok(lost / per <= f.stats.attacks);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Blade scales with the Quintet and survives five lethal effects, never a sixth', () => {
  const bonds = { [B('high_cloud_quintet')]: { active: true, tier: 1, count: 2, layers: 10 } };
  const plain = battle([['b', 'blade', 10, 3]]).unit('b').s.atk;
  near(battle([['b', 'blade', 10, 3]], bonds).unit('b').s.atk, plain * 1.03, 'normal ATK', 0.6);
  const elitePlain = battle([['b', 'blade', 10, 3, 'b']]).unit('b').s.atk;
  near(battle([['b', 'blade', 10, 3, 'b']], bonds).unit('b').s.atk, elitePlain * 1.05, 'elite ATK', 0.6);

  const h = battle([['b', 'blade', 10, 3]]);
  const b = h.unit('b');
  const enemy = h.spawn(WALL, { pos: [10, 4] });
  const casts = record(h, 'skillStart', (c) => (c.unit === b ? c.extra : undefined));
  const strikes = record(h, 'damageApplied', (c) => (c.source === b && c.dmg.isSkill ? c.hpRemoved : undefined));
  for (let i = 1; i <= 5; i++) {
    if (i % 2) h.b.dealDamage({ source: enemy, target: b, type: 'true', amount: 1e6 });
    else h.b.dealHPLose({ source: null, target: b, amount: 1e6 });
    assert.equal(b.alive, true, `revival ${i}`);
    near(b.hp, b.s.maxHp * 0.5, 'half HP');
    assert.equal(b.s.blockCnt, 5 - i);
    h.step(6);
    near(b.hp, b.s.maxHp * 0.5 + 200, 'skill heal');
  }
  assert.deepEqual(casts, [true, true, true, true, true]);
  assert.equal(strikes.length, 5);
  near(strikes[0], b.s.maxHp, '100% Max HP');
  h.b.dealDamage({ source: enemy, target: b, type: 'true', amount: 1e6 });
  assert.equal(b.alive, false);
  assert.deepEqual(h.b.errors, []);
});

test('Aventurine stacks a decaying Shield from attack damage in range only', () => {
  const h = battle([['a', 'aventurine', 10, 3]]);
  const a = h.unit('a');
  const shield = () => a.findBuff('plugin:hsr-aventurine:shield')?.shield ?? 0;
  const inside = h.spawn(WALL, { pos: [10, 5] });
  const outside = h.spawn(WALL, { pos: [12, 8] });
  h.step();
  const hit = (target, extra) => h.b.dealDamage({ source: a, target, type: 'phys', amount: 10, ...extra });
  hit(outside, { isAttack: true });
  hit(inside, { tags: ['dot'] });
  hit(inside, { isAttack: true, type: 'true' });
  assert.equal(shield(), 0);
  hit(inside, { isAttack: true });
  hit(inside, { isSkill: true });
  near(shield(), a.s.def * 0.02, 'once per 0.1s');
  for (let i = 0; i < 9; i++) {
    h.step(4);
    hit(inside, { isAttack: true });
  }
  assert.ok(shield() > 0);
  h.step(30 * 3);
  assert.ok(shield() < 50, 'the Shield decays');
  const def = a.s.def;
  a.skill.gainSp(99, 'talent');
  h.step(2);
  near(a.s.def, def * 2, 'DEF +100%');
  assert.equal(a.s.blockCnt, 7);
  assert.deepEqual(h.b.errors, []);
});

test('Yao Guang never attacks, blesses Elation allies and strikes enemies during her skill', () => {
  const h = battle([
    ['y', 'yao-guang', 10, 4],
    ['s', 'sparxie', 10, 5],
    ['k', 'kafka', 11, 4],
  ]);
  const y = h.unit('y');
  const key = 'plugin:hsr-yao-guang:elation-dmg';
  h.runUntil(() => !!h.unit('s').findBuff(key), 5);
  assert.ok(h.unit('s').findBuff(key), 'Sparxie is blessed');
  assert.equal(h.unit('k').findBuff(key), null, 'Kafka is no Elation member');
  const enemy = h.spawn(WALL, { pos: [9, 5] });
  const deal = (tags) => {
    const hp = enemy.hp;
    h.b.dealDamage({ source: h.unit('s'), target: enemy, type: 'phys', amount: 100, isAttack: true, tags });
    return hp - enemy.hp;
  };
  near(deal(['elation']), 1040 * (100 / h.unit('s').s.atk), 'Elation DMG +30%, also without an active bond');
  near(deal([]), 100, 'other damage unchanged');
  {
    const e = battle(
      [
        ['y', 'yao-guang', 10, 4],
        ['s', 'sparxie', 10, 5],
      ],
      ELATION_ON,
    );
    e.runUntil(() => !!e.unit('s').findBuff(key), 5);
    e.b.elation.teams.get('p1').points = 0;
    const target = e.spawn(WALL, { pos: [9, 5] });
    const hit = { target, type: 'phys', amount: e.unit('s').s.atk, isAttack: true, tags: ['elation'] };
    near(e.b.dealDamage({ source: e.unit('s'), ...hit }), 1040, 'bond formula +30%');
    e.b.removeBuff(e.unit('s'), key);
    near(e.b.dealDamage({ source: e.unit('s'), ...hit }), 800, 'bond formula');
    assert.deepEqual(e.b.errors, []);
  }
  const strikes = record(h, 'damageApplied', (c) => (c.source === y ? c.hpRemoved : undefined));
  h.step(30);
  assert.equal(strikes.length, 0);
  y.skill.gainSp(99, 'talent');
  h.step(30 * 11);
  assert.ok(strikes.length > 0, 'eyes collide during the skill');
  near(strikes[0], y.s.atk * 0.5, 'collision damage', 0.01);
  assert.ok(enemy.s.dmgTakenMul > 1);
  assert.equal(y.stats.attacks, 0);
  assert.deepEqual(h.b.errors, []);
});

test('Blade banks the Five Knights Synergy cast until an enemy is in range and keeps his cooldown', () => {
  const quintet = B('high_cloud_quintet');
  const h = battle([['b', 'blade', 10, 3]], { [quintet]: { active: true, tier: 1, count: 2, layers: 0 } });
  const u = h.unit('b');
  const casts = record(h, 'skillStart', (c) => (c.unit === u ? c.reason : undefined));
  for (let i = 0; i < 10; i++) {
    u.skill.activate('test', { extra: true });
    h.step(2);
  }
  assert.equal(h.b.getPlayer('p1').bonds[quintet].quintetCasts, 0, 'the tenth cast triggers the synergy');
  h.step(30);
  assert.equal(casts.length, 10, 'no enemy, so the extra cast waits');
  u.skill.setSpTotal(0);
  const ready = u.skill.cooldownUntil;
  const hits = record(h, 'damageApplied', (c) => (c.dmg.tags.includes('plugin:hsr-blade') ? c.hpRemoved : undefined));
  h.spawn(WALL, { pos: [10, 4] });
  h.step(3);
  assert.deepEqual(casts.slice(10), ['highCloudQuintet']);
  near(hits[0], u.s.maxHp * 1.2, 'skill damage with the 20% bond bonus', 0.01);
  assert.equal(u.skill.cooldownUntil, ready);
  h.step(30);
  assert.equal(casts.length, 11, 'spent once');
  assert.deepEqual(h.b.errors, []);
});

test('Silver Wolf turns shared Punchline into SP, then into skill time and extra attacks', () => {
  const h = battle([['w', 'silver-wolf-lv999', 10, 3]], ELATION_ON);
  const w = h.unit('w');
  h.spawn(WALL, { pos: [10, 4] });
  const team = h.b.elation.teams.get('p1');
  h.step(7);
  w.skill.setSpTotal(0);
  h.b.elation.gain(w, 20);
  h.step(7);
  assert.ok(w.skill.sp >= 20 && w.skill.sp < 21.5, `SP ${w.skill.sp}`);
  h.step(30);
  assert.ok(w.skill.sp < 24, 'her own recovery does not feed itself');
  assert.ok(team.points < 22, 'Energy from the talent generates no Punchline');
  w.skill.gainSp(99, 'talent');
  h.step(8);
  assert.equal(w.skill.active, true);
  const hits = record(h, 'damageApplied', (c) => (c.source === w ? [c.hpRemoved, c.dmg.tags] : undefined));
  const left = w.skill.timeLeft;
  const from = h.b.time;
  const attacks = w.stats.attacks;
  h.b.elation.gain(w, 25);
  h.step(7);
  near(w.skill.timeLeft, left + 2 - (h.b.time - from), 'two seconds longer', 0.05);
  assert.ok(w.stats.attacks >= attacks + 2);
  h.step(12);
  assert.ok(hits[0][1].includes('elation'));
  assert.deepEqual(h.b.errors, []);
});

test('Silver Wolf keeps Punchline gains that the end of Aha Instant clears', () => {
  const h = battle([['w', 'silver-wolf-lv999', 10, 3]], ELATION_ON);
  const w = h.unit('w');
  h.spawn(WALL, { pos: [10, 4] });
  const team = h.b.elation.teams.get('p1');
  const gainAndClear = (amount) => {
    h.b.emit('hsr:ahaMoment', { ownerId: 'p1', duration: 0.05 });
    h.b.elation.gain(w, amount);
    h.step(3);
    assert.ok(team.points < 1, 'the pool is cleared');
    h.step(5);
  };
  h.step(7);
  w.skill.setSpTotal(0);
  gainAndClear(20);
  assert.ok(w.skill.sp >= 20 && w.skill.sp < 21.5, `SP ${w.skill.sp}`);
  w.skill.gainSp(99, 'talent');
  h.step(8);
  assert.equal(w.skill.active, true);
  const left = w.skill.timeLeft;
  const from = h.b.time;
  gainAndClear(25);
  near(w.skill.timeLeft, left + 2 - (h.b.time - from), 'two seconds longer', 0.05);
  assert.deepEqual(h.b.errors, []);
});

test('Silver Wolf applies each Punchline gain by her skill state at that moment', () => {
  const h = battle(
    [
      ['w', 'silver-wolf-lv999', 10, 3],
      ['s', 'sparxie', 11, 2],
    ],
    ELATION_ON,
  );
  const w = h.unit('w');
  h.spawn(WALL, { pos: [10, 4] });
  const gains = record(h, 'hsr:punchlineGain', (c) => [c.ownerId, c.unit, c.amount]);
  h.step(7);
  w.skill.gainSp(99, 'talent');
  h.step(2);
  assert.equal(w.skill.active, true);
  // At every offset inside the old 0.2s polling window, 0.05s before the end.
  for (let offset = 0; offset < 6; offset++) {
    h.step(1);
    w.skill.timeLeft = 0.05;
    w.mem.silverWolf.punchline = 0;
    const attacks = w.stats.attacks;
    w.atkCd = 10;
    gains.length = 0;
    h.b.elation.gain(h.unit('s'), 5);
    assert.deepEqual(gains[0], ['p1', h.unit('s'), 10], "the event carries Sparxie's doubled gain");
    near(w.skill.timeLeft, 1.05, 'extended at once', 1e-6);
    h.step(3);
    assert.equal(w.skill.active, true, `offset ${offset}`);
    assert.equal(w.stats.attacks, attacks + 1, 'one extra attack');
  }
  // Once the skill is over, the same gain is Energy, even if it arrives on the tick after the end.
  w.skill.timeLeft = 0.01;
  h.step(1);
  assert.equal(w.skill.active, false);
  w.skill.setSpTotal(0);
  const team = h.b.elation.teams.get('p1');
  const points = team.points;
  h.b.elation.gain(w, 10);
  assert.equal(w.skill.active, false);
  h.step(7);
  assert.ok(w.skill.sp >= 10 && w.skill.sp < 12, `SP ${w.skill.sp}`);
  assert.ok(team.points - points < 12, 'that Energy generates no Punchline');
  assert.deepEqual(h.b.errors, []);
});

test('Silver Wolf deals 40% Elation DMG, 100% in Aha Instant, and ATK damage only outside the skill', () => {
  const h = battle([['w', 'silver-wolf-lv999', 10, 3]], ELATION_ON);
  const w = h.unit('w');
  const team = h.b.elation.teams.get('p1');
  h.spawn(WALL, { pos: [10, 4] });
  const hits = record(h, 'damageApplied', (c) => (c.source === w ? c.hpRemoved : undefined));
  const strike = () => {
    team.points = 0;
    hits.length = 0;
    h.b.forceAttack(w);
    h.step(12);
    return hits[0];
  };
  // Neither ATK nor ordinary boosts change Elation DMG.
  h.b.addBuff(w, { key: 'test:boost', mods: { atkPct: 1, dmgDealtMul: 2 } });
  const atk = w.s.atk;
  near(strike(), atk * 2, 'basic attack', 0.01);
  w.skill.gainSp(99, 'talent');
  h.step(2);
  assert.equal(w.skill.active, true);
  // Hits of hers can add a little Punchline between the reset and the impact.
  const skill = strike();
  assert.ok(skill >= 320 && skill < 330, `skill hit ${skill}`);
  h.b.emit('hsr:ahaMoment', { ownerId: 'p1', duration: 14 });
  const aha = strike();
  assert.ok(aha >= 800 && aha < 825, `Aha Instant hit ${aha}`);
  assert.deepEqual(h.b.errors, []);
});

test('Silver Wolf keeps 40% Elation DMG without an active Elation bond', () => {
  const h = battle([['w', 'silver-wolf-lv999', 10, 3]]);
  const w = h.unit('w');
  h.spawn(WALL, { pos: [10, 4] });
  w.skill.gainSp(99, 'talent');
  h.step(2);
  const hits = record(h, 'damageApplied', (c) => (c.source === w ? c.hpRemoved : undefined));
  h.b.forceAttack(w);
  h.step(12);
  near(hits.at(-1), 320, 'skill hit', 0.01);
  assert.deepEqual(h.b.errors, []);
});

test('a full-length battle with all eight stays inside the script budget', () => {
  const h = battle(
    Object.keys(CAST).map((slug, i) => [slug, slug, 9 + (i % 4), 3 + Math.floor(i / 4), 'b']),
    { [B('elation')]: { active: true, tier: 1, count: 4, layers: 40 } },
  );
  for (const row of [9, 10, 11, 12]) h.spawn(WALL, { pos: [row, 5] });
  for (let i = 0; i < 90; i++) {
    h.b.elation.gain(h.unit('silver-wolf-lv999'), 5);
    h.step(30);
  }
  // Blade recovers SP from damage taken and these enemies deal none.
  for (const slug of Object.keys(CAST).filter((id) => id !== 'blade'))
    assert.ok(h.unit(slug).skill.activations > 0, `${slug} cast`);
  assert.deepEqual(h.b.errors, []);
});

test('preparation traits: funds, layers, free refreshes and the extra promotion choice', (t) => {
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
  const put = (slug, form) => {
    const id = chess(slug, form);
    give(h.m, ps, id, 'board', legalTileFor(h.m, ps, id));
  };
  // Girls Band activates with one member and is the only active bond.
  put('sparxie');
  const girls = B('girls_band');
  assert.equal(ps.bonds[girls].active, true);
  put('aventurine');
  // Subtract what the match itself adds at prep end.
  ps.round.spent = 0;
  const idle = ps.layers[girls] ?? 0;
  h.m.dispatch(ps, 'onPrepEnd', {});
  const base = (ps.layers[girls] ?? 0) - idle;
  ps.round.spent = 7;
  const start = ps.layers[girls] ?? 0;
  h.m.dispatch(ps, 'onPrepEnd', {});
  assert.equal((ps.layers[girls] ?? 0) - start, base + 3, 'Aventurine: 7 funds / 2');
  ps.round.spent = 999;
  const mid = ps.layers[girls];
  h.m.dispatch(ps, 'onPrepEnd', {});
  assert.equal(ps.layers[girls] - mid, base + 13, 'capped at 16 for the whole round');

  const free = () => ps.shop.freeRefreshes;
  const refreshes = free();
  put('yao-guang');
  h.m.dispatch(ps, 'onPrepStart', {});
  assert.equal(free() - refreshes, 2);
  give(h.m, ps, chess('yao-guang', 'b'), 'hand');
  h.m.dispatch(ps, 'onPrepStart', {});
  assert.equal(free() - refreshes, 6, 'the elite also grants from the bench');

  const own = [B('elation'), B('little_giants'), B('dreamweave')];
  const held = own.map((id) => ps.layers[id] ?? 0);
  const active = own.map((id) => !!ps.bonds[id]?.active);
  ps.acquireChess(chess('sparkle'), { source: 'test' });
  assert.deepEqual(
    own.map((id, i) => (ps.layers[id] ?? 0) - held[i]),
    active.map((on) => (on ? 4 : 0)),
    'active bonds only',
  );
  assert.ok(active.includes(false));

  const offers = ps.offers.length;
  for (let i = 0; i < 3; i++) ps.acquireChess(chess('silver-wolf-lv999'), { source: 'test' });
  assert.equal(ps.offers.length - offers, 2, 'the normal reward and one more');
  for (let i = 0; i < 2; i++) ps.acquireChess(chess('sparxie'), { source: 'test' });
  assert.equal(ps.offers.length - offers, 3, 'other merges give one');
});

test('Galactic Voyager repeats the prep-end trait of Aventurine inside his round cap', (t) => {
  // The roster test supplies the other Voyagers. The plugin scripts are loaded once for the whole file.
  const { data, rules } = compose('trusted', ['currency-roster-test'], 'act3autochess@V3_1');
  const id = B('stellar_travelers');
  for (const [form, once] of [
    ['a', 3],
    ['b', 7],
  ]) {
    const h = makeMatch({
      data,
      rules,
      mode: 'solo',
      modeId: officialModeId(data.config, 'solo', 'NORMAL'),
      test: true,
      fake: true,
    }).start();
    t.after(() => h.m.dispose());
    h.toPrep(1, { band: h.m.gd.bandIds()[0] });
    const ps = h.ps('p_0');
    const put = (chessId) => give(h.m, ps, chessId, 'board', legalTileFor(h.m, ps, chessId));
    const total = () => Object.values(ps.layers).reduce((sum, n) => sum + n, 0);
    put(chess('aventurine', form));
    const uid = [...ps.board.values()][0].uid;
    const own = () => ps.find(uid).piece;
    // Layers his trait adds at one deadline, without what the bond and the others add.
    const gain = (spent) => {
      const run = (n) => {
        own().meta = {};
        ps.round.spent = n;
        const before = total();
        const ev = { round: h.m.round, voyager: { uids: [] } };
        h.m.dispatch(ps, 'onPrepEnd', ev);
        return [total() - before, ev.voyager.uids.includes(uid)];
      };
      const [idle, quiet] = run(0);
      assert.equal(quiet, false, 'nothing spent, no repeat to announce');
      const [all, announced] = run(spent);
      return [all - idle, announced];
    };
    put('chess_x_currency_roster_test_053_a'); // Fugue
    assert.equal(ps.bonds[id].tier, 1);
    assert.deepEqual(gain(7), [once, false], 'two members do not repeat');
    put('chess_x_currency_roster_test_055_a'); // Boothill
    assert.equal(ps.bonds[id].tier, 2);
    assert.deepEqual(gain(7), [once * 2, true], 'three members repeat once');
    assert.deepEqual(gain(999), [16, false], 'both triggers share the cap');
  }
});
