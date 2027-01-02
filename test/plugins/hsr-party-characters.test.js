// Sparxie, Sparkle, Kafka, Firefly, Blade, Aventurine, Yao Guang and Silver Wolf LV.999, composed without media.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { resultDigest } from '../../server/sim/spec.js';
import { ROOT } from '../../server/data.js';
import { createPluginRegistry } from '../../server/plugins/registry.js';
import { packPlugin } from '../../server/plugins/pack.js';
import { nodeSha256 } from '../../server/plugins/identity.js';
import { buildContentSet, contentSetFiles } from '../../server/plugins/contentSet.js';
import { DataSource } from '../../server/sim/simdata.js';
import { REGULATION_KITS } from '../../server/sim/content/enemies/regulation.js';
import { setGameData } from '../../server/sim/content/support/index.js';
import { resetExtensions } from '../../server/sim/content/extensions.js';
import { budgetUsed, charge } from '../../server/sim/content/dsl/budget.js';
import { loadScripts } from '../../shared/plugins/scriptLoad.js';
import { installOfficialBounds } from '../../shared/plugins/officialBounds.js';
import { GEO, UF } from '../../shared/constants.js';
import { officialModeId } from '../../shared/versions.js';
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { give, legalTileFor, makeMatch } from '../match/harness.js';
import { validateClientResult } from '../../server/match/fields.js';
import { rehearsalCap, RehearsalRun } from '../../server/sim/rehearsal.js';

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
const ADDITIONAL = ['topaz', 'jing-yuan', 'fugue', 'boothill', 'cerydra', 'pearl'];
const TIER_FIVE = ['clara', 'xueyi', 'jade', 'phainon', 'ashveil', 'aha', 'pom-pom-king'];
const IDS = [
  ...TIER_FIVE.map((s) => 'hsr-' + s),
  'currency-protocol',
  ...ADDITIONAL.map((s) => 'hsr-' + s),
  ...Object.keys(CAST).map((slug) => `hsr-${slug}`),
];
const WALL = 'enemy_party_wall';
const ELITE = 'enemy_party_elite';
const FLY = 'enemy_party_fly';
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
        [FLY]: enemyRec({ key: FLY, hp: 1e6, def: 0, res: 0, speed: 0, atk: 0, motion: 'FLY' }),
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
        units: [...Object.keys(CAST), ...ADDITIONAL, ...TIER_FIVE].map((slug, i) => ({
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
  for (const id of ['hsr-boothill', 'hsr-cerydra', 'hsr-pearl']) {
    const result = await host.rpc('budget', [id]);
    assert.ok(!result.disabled, id);
    assert.deepEqual(result.errors, []);
    t.diagnostic('SES ' + id + ': ' + result.used + '/8000');
  }

  // Exercise the real token kit and shared battle dispatch through the production SES worker.
  // Both sides have a durable ground target on the lower boss lane.
  const players = ['L', 'R'].map((side, seat) => ({
    playerId: side,
    seat,
    side,
    units: [
      { uid: side + 'topaz', kind: 'chess', chessId: chess('topaz'), row: 12, col: 4, dir: 'RIGHT' },
      { uid: side + 'jing', kind: 'chess', chessId: chess('jing-yuan'), row: 12, col: 5, dir: 'RIGHT' },
      {
        uid: side + 'lord',
        kind: 'token',
        tokenId: 'token_x_hsr_jing_yuan_lightning_lord',
        ownerUid: side + 'jing',
        row: 12,
        col: 6,
        dir: 'RIGHT',
      },
    ],
    bonds: {},
  }));
  await host.start({
    v: 1,
    seed: 11,
    kind: 'boss',
    fieldId: 'b:paired',
    battleId: 'party-paired-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 2, r1: 5, c0: 0, c1: 20 },
    timeLimit: 100,
    players,
    routes: [{ start: [5, 10], end: [2, 2], motion: 'WALK' }],
    spawns: [6, 14].map((col) => ({
      time: 0,
      enemyKey: 'enemy_1001_bigbo',
      routeIndex: 0,
      pos: [5, col],
    })),
    enemyOverrides: { enemy_1001_bigbo: { stats: { maxHp: 1e6, moveSpeed: 0, atk: 0, def: 0, res: 0 } } },
  });
  const attacks = new Map();
  const resumed = new Set();
  for (let i = 0; i < 90; i++) {
    const { ev, snap } = await host.step(30);
    for (const e of ev) if (e[0] === 'atk') attacks.set(e[1], (attacks.get(e[1]) ?? 0) + 1);
    for (const u of host.battle.fieldMeta().units.filter((u) => u.defId === chess('topaz'))) {
      const row = snap.units.find((row) => row[0] === u.id);
      if (i > 20 && row?.[5] > 0 && !(row[7] & UF.SKILL)) resumed.add(u.id);
    }
  }
  const tokens = host.battle
    .fieldMeta()
    .units.filter((u) => [NUMBY, 'token_x_hsr_jing_yuan_lightning_lord'].includes(u.defId));
  assert.equal(tokens.filter((u) => u.defId === NUMBY).length, 2);
  assert.equal(tokens.filter((u) => u.defId !== NUMBY).length, 2);
  for (const token of tokens) assert.ok(attacks.get(token.id) >= 3, token.defId);
  assert.equal(resumed.size, 2, 'both Topaz copies regain SP outside a cast');
  for (const id of ['hsr-topaz', 'hsr-jing-yuan']) {
    const result = await host.rpc('budget', [id]);
    assert.ok(!result.disabled, id);
    assert.deepEqual(result.errors, []);
    t.diagnostic('SES ' + id + ': ' + result.used + '/8000');
  }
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
    put(chess('fugue')); // Fugue
    assert.equal(ps.bonds[id].tier, 1);
    assert.deepEqual(gain(7), [once, false], 'two members do not repeat');
    put(chess('boothill')); // Boothill
    assert.equal(ps.bonds[id].tier, 2);
    assert.deepEqual(gain(7), [once * 2, true], 'three members repeat once');
    assert.deepEqual(gain(999), [16, false], 'both triggers share the cap');
  }
});
const NUMBY = 'token_x_hsr_topaz_numby';
function spawnNumbyFixture(h, t, row, col) {
  // Invoke the real first-cast summon path so the pet gets its production scoped attack kit.
  // These fixtures exercise the ordinary patrol before enabling any enhanced charges.
  const remaining = t.mem.topaz.remaining;
  t.kit.skill.onStart({ battle: h.b, unit: t });
  t.mem.topaz.remaining = remaining;
  const pet = t.mem.topaz.pet;
  assert.ok(pet?.alive);
  assert.equal(pet.defId, NUMBY);
  if (pet.tileR !== row || pet.tileC !== col) assert.ok(h.b.relocate(pet, row, col));
  return pet;
}
function withNumby(form = 'a', extra = [], stage = flatStage()) {
  const h = battle(
    [],
    {},
    {
      stage,
      players: [
        {
          playerId: 'p1',
          seat: 0,
          bonds: {},
          units: [{ uid: 't', kind: 'chess', chessId: chess('topaz', form), row: 10, col: 4, dir: 'RIGHT' }, ...extra],
        },
      ],
    },
  );
  spawnNumbyFixture(h, h.unit('t'), 10, 5);
  return h;
}
test('Topaz deploys one Numby, transfers debt and expends three enhanced charges', () => {
  const h = withNumby();
  const t = h.unit('t'),
    b = h.b,
    pet = t.mem.topaz.pet;
  assert.ok(pet?.alive, JSON.stringify(b.errors));
  assert.equal(pet.s.atk, 153);
  const a = h.spawn(WALL, { pos: [pet.tileR, pet.tileC] }),
    other = h.spawn(WALL, { pos: [10, 6] });
  const deal = (source, target) => b.dealDamage({ source, target, type: 'phys', amount: 100 });
  assert.equal(deal(t, a), 100);
  assert.ok(Math.abs(deal(pet, a) - 130) < 0.01);
  deal(t, other);
  assert.equal(deal(pet, a), 100);
  assert.ok(Math.abs(deal(t, other) - 115) < 0.01);
  b.kill(pet);
  t.skill.gainSp(19, 'test');
  assert.ok(t.skill.activate('manual'));
  const replacement = t.mem.topaz.pet;
  assert.ok(replacement.alive && replacement !== pet);
  assert.equal(replacement.s.blockCnt, 0);
  h.run(0.6);
  assert.equal(t.mem.topaz.remaining, 2);
  assert.equal(t.skill.spTotal, 0);
  assert.equal(t.skill.active, true);
  h.runUntil(() => replacement.stats.attacks === 2, 2);
  assert.equal(t.mem.topaz.remaining, 1);
  assert.equal(t.skill.spTotal, 0);
  h.runUntil(() => replacement.stats.attacks === 3, 2);
  near(t.skill.cooldownUntil - b.time, 10, 'cooldown starts after the last charge', 0.06);
  h.run(0.2);
  assert.equal(replacement.stats.attacks, 3);
  assert.ok(t.skill.spTotal > 0);
  assert.equal(t.skill.active, false);
  assert.deepEqual(b.errors, []);
});

test('shared Topaz debt dispatch preserves per-player marks on the same enemy', () => {
  const h = battle(
    [],
    {},
    {
      kind: 'boss',
      players: ['L', 'R'].map((side, seat) => ({
        playerId: side,
        seat,
        side,
        bonds: {},
        units: [{ uid: side, kind: 'chess', chessId: chess('topaz'), row: 11, col: 4, dir: 'RIGHT' }],
      })),
    },
  );
  const left = h.unit('L'),
    right = h.unit('R');
  const a = h.spawn(WALL, { pos: [4, 5] }),
    b = h.spawn(WALL, { pos: [4, 15] });
  const dmg = (source, target) => h.b.dealDamage({ source, target, type: 'phys', amount: 100 });
  near(dmg(left, a), 100, 'first mark');
  near(dmg(right, a), 115, 'the earlier mark amplifies the second mark');
  near(dmg(left, a), 100 * 1.15 * 1.15, 'both owners amplify the shared victim');
  dmg(right, b);
  near(dmg(left, a), 115, 'right player retargeting leaves the left mark');
  near(dmg(right, b), 115, 'right player now marks the other victim');
  h.b.retreat(right, { permanent: true });
  h.step();
  const before = budgetUsed(h.b, 'hsr-topaz');
  near(dmg(right, b), 100, 'permanently removed owner no longer marks or amplifies a projectile hit');
  assert.equal(budgetUsed(h.b, 'hsr-topaz'), before, 'removed owner and obsolete target leave the event scopes');
  assert.deepEqual(h.b.errors, []);
});

test('Numby first appears when Topaz activates the skill', () => {
  const h = battle([['t', 'topaz', 10, 4]]),
    t = h.unit('t');
  h.run(17);
  assert.equal(t.mem.topaz.pet, null);
  h.run(3);
  assert.ok(t.mem.topaz.pet?.alive);
  assert.equal(t.mem.topaz.remaining, 3);
  assert.ok(t.rangeKeys.includes(t.mem.topaz.pet.y * GEO.COLS + t.mem.topaz.pet.x));
});
test('Numby in either form never blocks a passing enemy on its own tile', () => {
  for (const form of ['a', 'b']) {
    const h = withNumby(form),
      t = h.unit('t'),
      pet = t.mem.topaz.pet;
    assert.equal(t.s.blockCnt, 1);
    assert.equal(pet.s.blockCnt, 0);
    const enemy = h.spawn(WALL, { pos: [pet.tileR, pet.tileC] });
    assert.equal(h.b._checkBlock(enemy), false);
    assert.ok(!enemy.blockedBy);
    assert.equal(pet.blocking.length, 0);
  }
});
test('Numby shares a tile without adding Block or releasing the ally’s enemy', () => {
  const h = withNumby('a', [{ uid: 'f', kind: 'chess', chessId: chess('fugue'), row: 10, col: 6, dir: 'RIGHT' }]),
    pet = h.unit('t').mem.topaz.pet;
  h.run(3.45);
  assert.equal(pet.x, 6);
  assert.equal(h.b.unitAt(10, 6)?.uid, 'f');
  const [a, b, c] = Array.from({ length: 3 }, () => h.spawn(WALL, { pos: [10, 6] }));
  for (const e of [a, b, c]) h.b._checkBlock(e);
  assert.equal(a.blockedBy?.uid, 'f');
  assert.ok(!b.blockedBy);
  assert.equal(pet.blocking.length, 0);
  assert.ok(!c.blockedBy);
  assert.ok(h.b.relocate(pet, 10, 5));
  assert.equal(a.blockedBy?.uid, 'f');
  assert.ok(!b.blockedBy);
  assert.equal(h.b.unitAt(10, 6)?.uid, 'f');
});
test('Numby crosses non-buildable roads but stops at walls', () => {
  const h = withNumby('a', [], flatStage({ rows: { 10: '##hrrrR#rrfrrrrrrrf##' } })),
    pet = h.unit('t').mem.topaz.pet;
  h.run(3.45);
  assert.equal(pet.x, 6);
  assert.equal(h.b.grid.canStand(10, 6), false);
  assert.equal(h.b.relocate(pet, 10, 7), false);
});
test('Numby patrols back and forth inside Topaz range and interrupts patrol to dash', () => {
  const h = withNumby();
  const t = h.unit('t'),
    pet = t.mem.topaz.pet;
  assert.deepEqual([pet.y, pet.x], [10, 5]);
  const visibleX = () => h.b.snapshot().units.find((row) => row[0] === pet.id)[1];
  h.run(1.7);
  near(visibleX(), 5.5, 'halfway across patrol tile', 0.02);
  h.run(1.75);
  assert.deepEqual([pet.y, pet.x], [10, 6]);
  h.run(3.4);
  assert.deepEqual([pet.y, pet.x], [10, 5]);
  assert.equal(pet.stats.attacks, 0);
  h.spawn(WALL, { pos: [10, 6] });
  h.run(0.15);
  assert.equal(pet.stats.attacks, 1);
  assert.equal(pet.x, 7);
  assert.ok(visibleX() > 5 && visibleX() < 7);
  h.run(0.3);
  assert.ok(visibleX() > 5 && visibleX() < 7);
  h.run(0.25);
  assert.equal(pet.x, 5);
  assert.deepEqual(h.b.errors, []);
});
test('Topaz shares her range with Numby and waits for three dashes even without targets', () => {
  const h = withNumby();
  const t = h.unit('t'),
    pet = t.mem.topaz.pet;
  assert.deepEqual([pet.y, pet.x], [10, 5]);
  const outside = h.spawn(WALL, { pos: [10, 7] });
  t.skill.gainSp(19, 'test');
  h.run(2);
  assert.equal(pet.stats.attacks, 0);
  assert.equal(t.skill.active, false);
  const target = h.spawn(WALL, { pos: [10, 6] });
  h.run(0.15);
  assert.equal(pet.stats.attacks, 1, JSON.stringify(h.b.errors));
  assert.equal(pet.x, 7);
  assert.equal(t.mem.topaz.remaining, 2);
  assert.equal(1e6 - outside.hp, 306);
  assert.ok(target.s.flags.stun && outside.s.flags.stun);
  assert.deepEqual([target.x, outside.x], [6, 7]);
  assert.ok(target.hp < 1e6);
  h.run(0.5);
  assert.equal(pet.x, 5);
  assert.equal(t.skill.spTotal, 0);
  h.run(0.3);
  assert.ok(target.s.flags.stun && outside.s.flags.stun);
  h.run(0.2);
  assert.ok(!target.s.flags.stun && !outside.s.flags.stun);
  assert.deepEqual([target.x, outside.x], [6, 7]);
  assert.deepEqual(h.b.errors, []);
});
const trioStage = (id) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'data/versions/act3autochess-v3_1/stages.json'), 'utf8'))[id];

function withLord(form = 'a', stage = flatStage(), bonds = {}) {
  const h = battle(
    [],
    {},
    {
      stage,
      players: [
        {
          playerId: 'p1',
          seat: 0,
          units: [
            { uid: 1, kind: 'chess', chessId: chess('jing-yuan', form), row: 10, col: 3, dir: 'RIGHT' },
            {
              uid: 2,
              kind: 'token',
              tokenId: 'token_x_hsr_jing_yuan_lightning_lord',
              ownerUid: 1,
              row: 10,
              col: 5,
              dir: 'RIGHT',
            },
          ],
          bonds,
        },
      ],
    },
  );
  return h;
}
test('Jing Yuan redeploys only a fallen Lightning-Lord before granting three hits', () => {
  const h = withLord(),
    j = h.unit(1),
    lord = h.b.allyUnits.find((u) => u.ownerUnit === j);
  h.b.kill(lord);
  j.skill.gainSp(30, 'test');
  h.run(0.2);
  const live = () => h.b.allyUnits.filter((u) => u.ownerUnit === j && u.alive);
  assert.equal(live().length, 1, JSON.stringify(h.b.errors));
  const [next] = live();
  assert.deepEqual([next.tileR, next.tileC, next.dir], [10, 5, 'RIGHT']);
  assert.equal(j.mem.traitStacks[0].count, 3);
  assert.ok(j.skill.active);
  h.run(2);
  assert.equal(j.skill.spTotal, 0);
  h.spawn(WALL, { pos: [10, 6] });
  h.run(1);
  assert.equal(next.stats.attacks, 3);
  assert.ok(!j.skill.active);
  assert.equal(live().length, 1);
  const bench = battle([['j', 'jing-yuan', 10, 3]]);
  bench.unit('j').skill.gainSp(30, 'test');
  bench.run(0.2);
  assert.ok(!bench.unit('j').skill.active);
});
test('Lightning-Lord redeploys on a legal fenced tile, but waits while that tile is occupied', () => {
  const h = withLord('a', trioStage('act3autochess_m02'));
  const j = h.unit(1);
  const lord = h.b.allyUnits.find((u) => u.ownerUnit === j);
  assert.ok(lord?.alive);
  assert.equal(h.b.grid.canStand(10, 5), true);
  assert.equal(h.b.grid.groundPassable(10, 5), false);
  h.b.kill(lord);
  const blocker = h.b.spawnDevice('test_reservation', 10, 5);
  assert.ok(blocker);
  j.skill.gainSp(30, 'test');
  h.run(1);
  assert.equal(j.skill.spTotal, 30);
  assert.equal(j.skill.active, false);
  assert.equal(h.hooksOf('skillStart').filter((ctx) => ctx.unit === j).length, 0);
  h.b.retreat(blocker, { permanent: true });
  h.run(0.2);
  const next = h.b.allyUnits.find((u) => u.ownerUnit === j && u.alive);
  assert.ok(next && next !== lord);
  assert.deepEqual([next.tileR, next.tileC, next.dir], [10, 5, 'RIGHT']);
  assert.equal(j.mem.traitStacks[0].count, 3);
  assert.ok(j.skill.active);
  assert.deepEqual(h.b.errors, []);
});
test('Jing Yuan restores the unchanged High-Cloud Quintet ASPD bonus after redeployment in both forms', () => {
  for (const [form, expected] of [
    ['a', 110],
    ['b', 115],
  ]) {
    const h = withLord(form, flatStage(), { [B('high_cloud_quintet')]: { layers: 30 } });
    const j = h.unit(1);
    h.run(0.2);
    assert.equal(j.s.aspd, expected);
    for (let i = 0; i < 2; i++) {
      h.b.kill(j);
      assert.equal(j.s.aspd, 100);
      assert.ok(h.b.redeploy(j));
      h.run(0.2);
      assert.equal(j.s.aspd, expected);
    }
    assert.deepEqual(h.b.errors, []);
  }
});
test('Numby walks around a fence to a reachable launch tile and spends all three charges', () => {
  const h = battle([['t', 'topaz', 11, 5]], {}, { stage: trioStage('act3autochess_m05') });
  const t = h.unit('t');
  const pet = spawnNumbyFixture(h, t, 10, 5);
  assert.ok(pet?.alive);
  assert.equal(h.b.grid.groundPassable(11, 6), false);
  const target = h.spawn(WALL, { pos: [11, 7] });
  t.skill.gainSp(19, 'test');
  h.run(0.3);
  assert.equal(t.skill.active, true);
  assert.equal(pet.stats.attacks, 0);
  assert.equal(t.mem.topaz.remaining, 3);
  h.runUntil(() => pet.tileR === 11 && pet.tileC === 5, 5);
  assert.deepEqual([pet.tileR, pet.tileC], [11, 5]);
  assert.equal(pet.stats.attacks, 0);
  h.runUntil(() => pet.stats.attacks >= 1, 10);
  assert.ok(target.hp < 1e6);
  assert.equal(t.mem.topaz.remaining, 2);
  h.runUntil(() => pet.stats.attacks >= 3, 15);
  assert.equal(t.mem.topaz.remaining, 0);
  assert.equal(t.skill.active, false);
  h.run(0.2);
  assert.ok(t.skill.spTotal > 0);
  assert.deepEqual(h.b.errors, []);
});

test('Numby spawns on the reachable side of a fence separating the entire range', () => {
  const h = battle([['t', 'topaz', 10, 5]], {}, { stage: trioStage('act3autochess_m05') });
  const t = h.unit('t');
  assert.equal(h.b.grid.groundPassable(10, 6), false);
  h.spawn(WALL, { pos: [10, 7] });
  t.skill.gainSp(19, 'test');
  h.run(0.2);
  const pet = t.mem.topaz.pet;
  assert.ok(pet?.alive);
  assert.ok(pet.tileC >= 7, 'Numby must spawn across the fence');
  assert.ok(h.runUntil(() => !t.skill.active, 32));
  assert.equal(t.mem.topaz.remaining, 0);
  h.run(0.2);
  assert.ok(t.skill.spTotal > 0);
  assert.deepEqual(h.b.errors, []);
});

test('Numby preserves the original spawn choice without targetable ground enemies', () => {
  for (const flying of [false, true]) {
    const h = battle([['t', 'topaz', 10, 5]], {}, { stage: trioStage('act3autochess_m05') });
    const t = h.unit('t');
    if (flying) h.spawn(FLY, { pos: [10, 7] });
    t.skill.gainSp(19, 'test');
    h.run(0.2);
    const pet = t.mem.topaz.pet;
    assert.ok(pet?.alive);
    assert.deepEqual([pet.tileR, pet.tileC], [9, 5]);
    assert.equal(pet.stats.attacks, 0);
    assert.equal(t.mem.topaz.remaining, 3);
    assert.deepEqual(h.b.errors, []);
  }
});

test('a cast authorizes only ground hits at the Lightning-Lord attack interval, in both forms', () => {
  for (const [form, damage] of [
    ['a', 178],
    ['b', 223],
  ]) {
    const h = withLord(form);
    const j = h.unit(1);
    const lord = h.b.allyUnits.find((u) => u.ownerUnit === j);
    const sky = h.spawn(FLY, { pos: [11, 6] });
    h.run(0.5);
    j.skill.gainSp(30, 'test');
    h.run(0.5);
    assert.ok(!j.skill.active);
    assert.equal(lord.stats.attacks, 0);
    const ground = h.spawn(WALL, { pos: [11, 6] });
    if (form === 'b') h.b.addBuff(lord, { key: 'test:aspd', mods: { aspd: 100 } });
    near(lord.s.interval, form === 'a' ? 0.2 : 0.1, 'effective interval');
    h.b.applyStatus(lord, 'stun', { duration: 1, source: ground });
    h.run(0.6);
    assert.ok(j.skill.active);
    assert.equal(j.mem.traitStacks[0].count, 3);
    assert.equal(lord.stats.attacks, 0);
    const attacks = record(h, 'attack', ({ attacker }) => (attacker === lord ? h.b.time : undefined));
    h.run(1);
    assert.equal(lord.stats.attacks, 3);
    assert.equal(attacks.length, 3);
    near(attacks[1] - attacks[0], lord.s.interval, 'Lord cadence');
    near(attacks[2] - attacks[1], lord.s.interval, 'Lord cadence');
    near(1e6 - ground.hp, damage * 3, 'Lord physical damage', 0.01);
    assert.equal(sky.hp, 1e6);
    assert.equal(j.mem.traitStacks[0].count, 0);
    assert.ok(!j.skill.active);
    h.run(5);
    assert.equal(lord.stats.attacks, 3);
    assert.deepEqual(h.b.errors, []);
  }
});

test('paired boss battle keeps both copies of Topaz and Jing Yuan functional through the 150-second overtime threshold', (t) => {
  const players = ['L', 'R'].map((side, seat) => {
    const units = ['topaz', 'jing-yuan', 'fugue', 'kafka', 'firefly', 'blade'].map((slug, i) => ({
      uid: side + slug,
      kind: 'chess',
      chessId: chess(slug),
      row: i < 4 ? 9 + i : 9 + i - 4,
      col: i < 4 ? 4 : 5,
      dir: 'RIGHT',
    }));
    units.push({
      uid: side + 'lord',
      kind: 'token',
      tokenId: 'token_x_hsr_jing_yuan_lightning_lord',
      ownerUid: side + 'jing-yuan',
      row: 11,
      col: 5,
      dir: 'RIGHT',
    });
    return { playerId: side, seat, side, units, bonds: {} };
  });
  const h = battle([], {}, { kind: 'boss', players });
  for (const col of [5, 15]) for (let row = 2; row <= 5; row++) h.spawn(WALL, { pos: [row, col] });
  const topazes = players.map((p) => h.unit(p.side + 'topaz'));
  const jings = players.map((p) => h.unit(p.side + 'jing-yuan'));
  const topazEnds = new Map(topazes.map((u) => [u, 0]));
  const bad = [];
  h.b.on('skillEnd', ({ unit, reason }) => {
    if (topazEnds.has(unit) && reason === 'spent') topazEnds.set(unit, topazEnds.get(unit) + 1);
  });
  h.b.on(
    'attack',
    ({ attacker }) => {
      if (jings.includes(attacker.ownerUnit) && !attacker.ownerUnit.skill.active) bad.push(h.b.time);
    },
    { priority: 1000 },
  );
  h.run(90);
  assert.deepEqual(h.b.errors, []);
  t.diagnostic(
    '90s: Topaz ' + budgetUsed(h.b, 'hsr-topaz') + '/8000; Jing Yuan ' + budgetUsed(h.b, 'hsr-jing-yuan') + '/8000',
  );
  h.run(60);
  t.diagnostic(
    'Topaz actions: ' +
      budgetUsed(h.b, 'hsr-topaz') +
      '/8000; Jing Yuan actions: ' +
      budgetUsed(h.b, 'hsr-jing-yuan') +
      '/8000',
  );
  assert.deepEqual(h.b.errors, []);
  assert.deepEqual(bad, []);
  for (const u of topazes)
    assert.ok(topazEnds.get(u) >= 2, `expected at least two completed casts; got ${topazEnds.get(u)}`);
  for (const u of jings) {
    const lord = h.b.allyUnits.find((a) => a.ownerUnit === u && a.alive);
    assert.ok(lord?.stats.attacks > 0, 'Lightning-Lord participates during casts');
  }
});

test('Lightning-Lord stays idle after the plugin budget is disabled during an active cast', () => {
  const h = withLord();
  const j = h.unit(1);
  const lord = h.b.allyUnits.find((u) => u.ownerUnit === j);
  h.spawn(WALL, { pos: [10, 6] });
  h.run(0.5);
  j.skill.gainSp(30, 'test');
  assert.ok(j.skill.activate('manual'));
  const attacks = lord.stats.attacks;
  const remaining = j.mem.traitStacks[0].count;
  while (charge(h.b, j, 'hsr-jing-yuan') === true) {
    // Exhaust the real guard, deliberately, rather than replacing the plugin hooks.
  }
  h.run(2);
  assert.equal(lord.stats.attacks, attacks);
  assert.equal(j.mem.traitStacks[0].count, remaining);
});

test('Jing Yuan retains banked hits when Lightning-Lord falls before the cast', () => {
  const h = withLord();
  const j = h.unit(1);
  const lord = h.b.allyUnits.find((u) => u.ownerUnit === j);
  const enemy = h.spawn(WALL, { pos: [10, 6] });
  for (let i = 0; i < 24; i++) h.b.forceAttack(j, [enemy]);
  assert.equal(j.mem.traitStacks[0].count, 12);
  assert.ok(!j.skill.active);
  h.b.kill(lord);
  h.run(1);
  assert.equal(j.mem.traitStacks[0].count, 12);
  j.skill.gainSp(30, 'test');
  assert.ok(j.skill.activate('manual'));
  const next = h.b.allyUnits.find((u) => u.ownerUnit === j && u.alive);
  assert.ok(next && next !== lord);
  assert.equal(j.mem.traitStacks[0].count, 15);
  h.run(2);
  assert.ok(j.skill.active);
  assert.equal(j.skill.spTotal, 0);
  h.run(2);
  assert.equal(next.stats.attacks, 15);
  assert.equal(j.mem.traitStacks[0].count, 0);
  assert.ok(!j.skill.active);
  assert.deepEqual(h.b.errors, []);
});
test('Lightning-Lord dying mid-cast ends the skill, unlocks SP and carries unused hits to the next cast', () => {
  const h = withLord();
  const j = h.unit(1);
  const lord = h.b.allyUnits.find((u) => u.ownerUnit === j);
  const enemy = h.spawn(WALL, { pos: [10, 6] });
  h.run(0.5);
  for (let i = 0; i < 24; i++) h.b.forceAttack(j, [enemy]);
  j.skill.gainSp(30, 'test');
  assert.ok(j.skill.activate('manual'));
  assert.equal(j.mem.traitStacks[0].count, 15);
  h.runUntil(() => lord.stats.attacks === 5, 2);
  assert.equal(lord.stats.attacks, 5);
  assert.ok(j.skill.active);
  assert.equal(j.skill.spTotal, 0);
  h.b.kill(lord);
  assert.ok(!j.skill.active);
  assert.equal(j.mem.traitStacks[0].count, 10);
  h.run(1);
  assert.ok(j.skill.spTotal > 0);
  assert.equal(j.mem.traitStacks[0].count, 10);
  h.runUntil(() => j.skill.active, 35);
  assert.ok(j.skill.active);
  const next = h.b.allyUnits.find((u) => u.ownerUnit === j && u.alive);
  assert.ok(next && next !== lord);
  assert.equal(j.mem.traitStacks[0].count + next.stats.attacks, 13);
  h.run(3);
  assert.equal(next.stats.attacks, 13);
  assert.equal(j.mem.traitStacks[0].count, 0);
  assert.ok(!j.skill.active);
  assert.deepEqual(h.b.errors, []);
});
test('Jing Yuan keeps building hits with basic attacks while Lightning-Lord is down', () => {
  const h = withLord();
  const j = h.unit(1);
  const lord = h.b.allyUnits.find((u) => u.ownerUnit === j);
  const enemy = h.spawn(WALL, { pos: [10, 6] });
  h.run(0.5);
  j.skill.gainSp(30, 'test');
  assert.ok(j.skill.activate('manual'));
  h.runUntil(() => lord.stats.attacks === 1, 2);
  h.b.kill(lord);
  assert.equal(j.mem.traitStacks[0].count, 2);
  const target = h.spawn(WALL, { pos: [10, 4] });
  for (let i = 1; i <= 6; i++) {
    h.runUntil(() => j.stats.attacks === i, 4);
    assert.equal(j.stats.attacks, i);
    assert.ok(!j.skill.active);
    assert.ok(!h.b.allyUnits.some((u) => u.ownerUnit === j && u.alive));
    assert.equal(j.mem.traitStacks[0].count, 2 + Math.floor(i / 2));
  }
  h.b.kill(target);
  assert.ok(enemy.alive);
  h.runUntil(() => j.skill.active, 35);
  const next = h.b.allyUnits.find((u) => u.ownerUnit === j && u.alive);
  assert.ok(next && next !== lord);
  assert.equal(j.mem.traitStacks[0].count + next.stats.attacks, 8);
  h.run(2);
  assert.equal(next.stats.attacks, 8);
  assert.equal(j.mem.traitStacks[0].count, 0);
  assert.deepEqual(h.b.errors, []);
});
test('Jing Yuan stores uncapped hits and locks SP until Lightning-Lord spends the pool', () => {
  const h = withLord();
  const j = h.unit(1),
    lord = h.b.allyUnits.find((u) => u.ownerUnit === j);
  assert.ok(lord?.alive, JSON.stringify(h.b.errors));
  const enemy = h.spawn(WALL, { pos: [10, 6] });
  h.run(0.5);
  assert.equal(lord.stats.attacks, 0);
  const before = j.skill.spTotal;
  for (let i = 0; i < 22; i++) h.b.forceAttack(j, [enemy]);
  assert.equal(j.mem.traitStacks[0].count, 11);
  near(j.skill.spTotal, before + 2, 'SP for both the tenth and eleventh hit');
  j.skill.gainSp(30, 'test');
  assert.ok(j.skill.activate('manual'));
  assert.equal(j.mem.traitStacks[0].count, 14);
  h.b.forceAttack(j, [enemy]);
  h.b.forceAttack(j, [enemy]);
  assert.equal(j.mem.traitStacks[0].count, 15);
  assert.equal(h.b.snapshot().traitStacks[0][2], 15);
  h.b.kill(enemy);
  h.run(1);
  assert.equal(j.mem.traitStacks[0].count, 15);
  assert.equal(j.skill.spTotal, 0);
  h.spawn(WALL, { pos: [10, 6] });
  h.run(2.4);
  assert.equal(j.skill.active, true);
  assert.equal(j.skill.spTotal, 0);
  assert.equal(j.mem.traitStacks[0].count, 15 - lord.stats.attacks);
  h.run(1);
  assert.equal(lord.stats.attacks, 15);
  assert.ok(j.skill.spTotal > 0);
  assert.equal(j.skill.active, false);
  assert.deepEqual(h.b.errors, []);
});
test('Fugue lowers DEF only inside the active field without repeating the opening stun', () => {
  const h = battle([['f', 'fugue', 10, 3]]),
    f = h.unit('f');
  const first = h.spawn(ARMORED, { pos: [10, 5] });
  h.run(0.5);
  f.skill.gainSp(36, 'test');
  assert.ok(f.skill.activate('manual'));
  assert.equal(first.s.def, 90);
  assert.ok(first.s.flags.stun);
  const late = h.spawn(ARMORED, { pos: [10, 4] });
  h.run(0.2);
  assert.equal(late.s.def, 90);
  assert.ok(!late.s.flags.stun);
  late.x = 8;
  h.run(0.2);
  assert.equal(late.s.def, 100);
  h.run(15.7);
  assert.equal(first.s.def, 100);
  assert.ok(!f.skill.active);
  assert.deepEqual(h.b.errors, []);
});
test('Fugue buffs only the ally ahead and applies a single area reduction', () => {
  const h = battle([
    ['f', 'fugue', 10, 3],
    ['ally', 'firefly', 10, 4],
  ]);
  const f = h.unit('f'),
    ally = h.unit('ally'),
    enemy = h.spawn(WALL, { pos: [10, 5] });
  h.step();
  const before = enemy.toughness;
  h.b.reduceToughness(ally, enemy, 10);
  assert.equal(before - enemy.toughness, 15);
  f.skill.gainSp(36, 'test');
  assert.ok(f.skill.activate('manual'));
  assert.equal(before - enemy.toughness, 115);
  h.b.retreat(f);
  h.b.reduceToughness(ally, enemy, 10);
  assert.equal(before - enemy.toughness, 125);
  assert.deepEqual(h.b.errors, []);
});
test('Topaz promotion and Fugue sale apply to the correct player and payment period', (t) => {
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
  const funds = ps.funds;
  h.m.dispatch(ps, 'onMerge', { kind: 'chess', piece: { kind: 'chess', id: chess('topaz', 'b') } });
  assert.equal(ps.funds, funds + 2);
  for (const id of ['summon', 'ten_thousand_stars']) assert.equal(ps.layers[B(id)], 4);
  const copy = give(h.m, ps, chess('topaz'), 'hand');
  assert.ok(ps.promote(copy));
  assert.equal(ps.funds, funds + 4);
  for (const id of ['summon', 'ten_thousand_stars']) assert.equal(ps.layers[B(id)], 8);
  const pending = ps.pendingFunds;
  h.m.dispatch(ps, 'onSold', { piece: { kind: 'chess', id: chess('fugue') }, gain: 0 });
  assert.equal(ps.pendingFunds, pending + 1);
  h.m.dispatch(ps, 'onSold', { piece: { kind: 'chess', id: chess('fugue', 'b') }, gain: 0 });
  assert.equal(ps.pendingFunds, pending + 3);
});

test('Both forms grant Lightning-Lord in preparation and reserve Numby for combat', (t) => {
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
  for (const form of ['a', 'b']) {
    const id = chess('jing-yuan', form);
    const owner = give(h.m, ps, id, 'board', legalTileFor(h.m, ps, id));
    ps.grantTokensFor(owner);
    const tokens = ps.hand.filter((p) => p?.kind === 'token' && p.ownerUid === owner.uid);
    assert.deepEqual(
      tokens.map((p) => [p.id, p.count]),
      [['token_x_hsr_jing_yuan_lightning_lord', 1]],
    );
    const [row, col] = legalTileFor(h.m, ps, id);
    const topaz = give(h.m, ps, chess('topaz', form), 'board', [row, col]);
    ps.grantTokensFor(topaz);
    const pets = ps.hand.filter((p) => p?.ownerUid === topaz.uid);
    assert.equal(pets.length, 0);
    assert.equal(h.m.prepMapChars(ps).filter((u) => u.ownerUid === topaz.uid).length, 0);
    ps.removeTokensOf(topaz.uid);
    ps.board.delete([row, col].join(','));
    const field = withNumby(form);
    const pet = field.unit('t').mem.topaz.pet;
    assert.equal(pet.s.atk, form === 'a' ? 153 : 195);
    assert.equal(pet.s.maxHp, form === 'a' ? 500 : 632);
    assert.deepEqual(field.b.errors, []);
  }
});

test('Boothill resolves duels on ally Break or death only once and caps inspiration', () => {
  const h = battle(
      [
        ['b', 'boothill', 10, 4],
        ['f', 'fugue', 10, 5],
      ],
      { [B('stellar_travelers')]: { tier: 1, active: true, count: 2, layers: 0 } },
    ),
    b = h.unit('b'),
    f = h.unit('f');
  h.b.flags.layerGainsEnabled = true;
  b.atkCd = f.atkCd = 999;
  const e = h.spawn(WALL, { pos: [10, 6] });
  h.step();
  e.toughness = e.toughnessMax = 100;
  b.skill.setSpTotal(25);
  assert.ok(b.skill.activate());
  assert.equal(b.mem.duel, e);
  assert.equal(f.mem.boothillStacks, 1);
  near(h.b.dealDamage({ source: b, target: e, type: 'phys', amount: 100 }), 150, 'duel damage');
  h.b.forceAttack(b, [e]);
  h.runUntil(() => e.toughness < 100, 2);
  near(e.toughness, 85, 'duel toughness');
  h.b.reduceToughness(f, e, 100);
  assert.equal(b.skill.active, false);
  assert.equal(b.skill.spTotal, 15);
  assert.equal(f.mem.boothillStacks, 2);
  assert.ok(b.skill.activate('test', { extra: true }));
  h.b.kill(e, f);
  assert.equal(b.skill.active, false);
  assert.equal(b.mem.boothillStacks, 4);
  h.spawn(WALL, { pos: [10, 6] });
  h.step();
  assert.ok(b.skill.activate('test', { extra: true }));
  b.skill.end();
  assert.equal(b.mem.boothillStacks, 5);
  assert.equal(h.b.getPlayer('p1').bonds[B('stellar_travelers')].layers, 1);
});
test('Boothill registers one persistent recipient-scoped Break Effect listener only on a successful cast', () => {
  const h = battle([
    ['b', 'boothill', 10, 4],
    ['f', 'fugue', 10, 5],
  ]);
  const b = h.unit('b'),
    f = h.unit('f');
  b.atkCd = f.atkCd = 999;
  const existing = h.b._hooks['hsr:beforeToughness'].length;
  const deploy = h.b._deploy.bind(h.b);
  h.b._deploy = () => false;
  assert.equal(h.b.spawnOperator('p1', chess('boothill'), 11, 5), null);
  h.b._deploy = deploy;
  assert.equal(h.b._hooks['hsr:beforeToughness'].length, existing, 'failed deployment leaves no listener');
  const e = h.spawn(WALL, { pos: [10, 6] });
  h.step();
  assert.ok(b.skill.activate('test', { extra: true }));
  assert.equal(h.b._hooks['hsr:beforeToughness'].length, existing + 1);
  b.skill.end();
  const effect = () => h.b.emit('hsr:beforeToughness', { source: f, target: e, efficiency: 0, effect: 0 }).effect;
  assert.equal(effect(), 20);
  h.b.kill(b, e);
  assert.equal(effect(), 20, 'existing stacks remain after Boothill dies');
  assert.equal(h.b._hooks['hsr:beforeToughness'].length, existing + 1);
});
test('Cerydra grants adjacent merit and recasts without spending SP or resetting cooldown', () => {
  const h = battle([
    ['c', 'cerydra', 10, 4],
    ['p', 'pearl', 9, 5],
    ['f', 'fugue', 10, 6],
  ]);
  const c = h.unit('c'),
    p = h.unit('p');
  assert.ok(c.skill.activate('test', { extra: true }));
  near(p.s.atk, 286, 'adjacent attack');
  assert.equal(p.mem.merit, 1);
  assert.equal(h.unit('f').mem.merit, undefined);
  c.skill.end();
  near(p.s.atk, 260, 'expired attack');
  p.mem.merit = 5;
  p.skill.activate('test', { extra: true });
  p.skill.end();
  assert.equal(p.mem.merit, 6);
  p.skill.activate('test', { extra: true });
  p.skill.end();
  const cd = p.skill.cooldownUntil;
  const casts = record(h, 'skillStart', (ctx) => (ctx.unit === p ? ctx.extra : undefined));
  h.step(2);
  assert.deepEqual(casts, [true]);
  assert.equal(p.mem.merit, 0);
  assert.equal(p.skill.spSpent, 0);
  assert.ok(p.skill.spTotal >= 2);
  p.skill.end();
  assert.equal(p.skill.cooldownUntil, cd);
  assert.equal(p.mem.merit, 0, 'the free cast does not grant Merit on completion');
});

test('Cerydra recasts once even with 12 Merit and excludes only her recast from Combo attacks stacks', () => {
  const h = battle(
    [
      ['c', 'cerydra', 10, 4],
      ['p', 'pearl', 9, 5],
    ],
    { [B('combo')]: { active: true, tier: 2, count: 3, layers: 0 } },
  );
  const c = h.unit('c'),
    p = h.unit('p');
  const base = c.s.atk;
  p.mem.merit = 12;
  assert.ok(p.skill.activate('test', { extra: true }));
  near(c.s.atk, base * 1.04, 'other extra casts still trigger ATK stacks');
  p.skill.end();
  h.step(2);
  near(c.s.atk, base * 1.04, 'Cerydra recast does not trigger an ATK stack');
  assert.equal(p.mem.merit, 6);
  const activations = p.skill.activations;
  p.skill.end();
  h.step(2);
  assert.equal(p.mem.merit, 6);
  assert.equal(p.skill.activations, activations, 'no recursive recast');
});

test('Cerydra guards instant recasts across two neighboring Cerydras', () => {
  const h = battle([
    ['c1', 'cerydra', 10, 4],
    ['c2', 'cerydra', 10, 6],
    ['s', 'sparxie', 10, 5],
  ]);
  const s = h.unit('s');
  s.mem.merit = 12;
  assert.ok(s.skill.activate('test', { extra: true }));
  const n = s.skill.activations;
  h.step(3);
  assert.equal(s.skill.activations, n + 1, 'only one free instant recast');
  assert.equal(s.mem.merit, 6, 'the competing queued recast is refunded');
});

test('Pearl absorbs before shields, counts net energy and Punchline loss and restores block', () => {
  const h = battle(
      [
        ['p', 'pearl', 10, 4],
        ['f', 'fugue', 10, 5],
      ],
      ELATION_ON,
    ),
    p = h.unit('p'),
    f = h.unit('f');
  f.skill.loseSp(4);
  assert.equal(p.mem.resistance, 80);
  const shield = h.b.addBuff(f, { key: 'test', shield: 100, source: f });
  h.b.dealDamage({ source: null, target: f, amount: 100, type: 'true' });
  near(shield.shield, 60, 'shield only pays remainder');
  near(p.mem.resistance, 20, 'remaining resistance');
  p.hp = 1000;
  p.skill.setSpTotal(10);
  assert.ok(p.skill.activate());
  near(p.hp, 1690, 'heal');
  near(p.s.def, 364, 'def');
  const mob = Array.from({ length: 5 }, () => h.spawn(WALL, { pos: [10, 4] }));
  for (const enemy of mob) assert.ok(h.b._checkBlock(enemy));
  let released = 0;
  const original = h.b._stealthSwitch.bind(h.b);
  h.b._stealthSwitch = (enemy) => {
    if (mob.includes(enemy)) released++;
    return original(enemy);
  };
  h.step(6);
  assert.equal(p.blocking.length, 5);
  assert.ok(mob.every((enemy) => enemy.blockedBy === p));
  assert.equal(released, 0, 'no transient per-tick unblocking');
  near(p.mem.resistance, 220, 'spent energy');
  p.skill.end();
  h.step(2);
  assert.equal(p.blocking.length, 3);
  assert.equal(released, 2);
  assert.equal(p.s.blockCnt, 3);
  assert.equal(h.b._checkBlock(h.spawn(WALL, { pos: [10, 4] })), false);
  const team = h.b.elation.teams.get('p1');
  team.points = 4;
  team.until = h.b.time + 0.01;
  h.step(2);
  near(p.mem.resistance, 300, 'lost Punchline');
});

test('Pearl consumes Resistance only after mitigation and cancellation, before numeric shields', () => {
  const h = battle([
    ['p', 'pearl', 10, 4],
    ['f', 'fugue', 10, 5],
  ]);
  const p = h.unit('p'),
    f = h.unit('f');
  f.skill.loseSp(4);
  assert.equal(p.mem.resistance, 80);
  const barrier = h.b.addBuff(f, { key: 'test:value', shield: 100 });
  h.b.addBuff(f, { key: 'test:mul', mods: { dmgTakenMul: 0.5 } });
  h.b.addBuff(f, { key: 'test:flat', damageReduction: { phys: 10 } });
  const hit = (amount = 100) =>
    h.b.dealDamage({ source: null, target: f, amount, type: 'phys', calculation: 'resolved' });
  const dodge = h.b.addBuff(f, { key: 'test:dodge', mods: { dodgePhys: 1 } });
  assert.equal(hit(), 0);
  assert.equal(p.mem.resistance, 80);
  assert.equal(barrier.shield, 100);
  h.b.removeBuff(f, dodge);
  h.b.addBuff(f, { key: 'test:count', shieldHits: 1 });
  assert.equal(hit(), 0);
  assert.equal(p.mem.resistance, 80);
  assert.equal(barrier.shield, 100);
  assert.equal(hit(), 0);
  near(p.mem.resistance, 56, '60% of 40 mitigated damage');
  near(barrier.shield, 84, 'numeric shield receives the remaining 16');
  f.isBoss = true;
  h.b.kind = 'boss';
  assert.equal(hit(1e6), 0);
  near(p.mem.resistance, 56, 'boss damage limit cancels before Resistance');
  near(barrier.shield, 84, 'boss damage limit does not consume shield');
});

test('Pearl copies share the 60% Resistance cap and preserve ordinary settlement with no pool', () => {
  const h = battle([
    ['p1', 'pearl', 10, 4],
    ['p2', 'pearl', 11, 4],
    ['f', 'fugue', 10, 5],
  ]);
  const p1 = h.unit('p1'),
    p2 = h.unit('p2'),
    f = h.unit('f');
  f.skill.loseSp(4);
  const barrier = h.b.addBuff(f, { key: 'test:barrier', shield: 100 });
  const hit = () => h.b.dealDamage({ source: null, target: f, amount: 100, type: 'true' });
  hit();
  assert.equal(p1.mem.resistance + p2.mem.resistance, 100);
  assert.equal(barrier.shield, 60);
  hit();
  assert.equal(p1.mem.resistance + p2.mem.resistance, 40);
  assert.equal(barrier.shield, 20);
  hit();
  assert.equal(p1.mem.resistance + p2.mem.resistance, 0);
  // Empty pools no longer activate the special order; a high-priority value shield can block before a later dodge.
  const ordinary = h.b.addBuff(f, { key: 'test:ordinary', shield: 200, injuryPriority: 1000 });
  h.b.addBuff(f, { key: 'test:dodge', mods: { dodgePhys: 1 } });
  assert.equal(h.b.dealDamage({ source: null, target: f, amount: 100, type: 'phys', calculation: 'resolved' }), 0);
  assert.equal(ordinary.shield, 100);
});

test('Pearl counts actual enemy headshot SP loss at full charge', () => {
  const h = battle([
    ['p', 'pearl', 10, 4],
    ['f', 'fugue', 10, 5],
  ]);
  const p = h.unit('p'),
    f = h.unit('f');
  f.skill.setSpTotal(f.skill.spCost * f.skill.maxCharges);
  const before = f.skill.spTotal;
  const e = h.spawn(WALL, { pos: [10, 6] });
  const headshot = REGULATION_KITS.enemy_1219_mtrbty({})[0];
  headshot.dealt({ target: f }, h.b, e, {});
  assert.equal(f.skill.spTotal, before - 1);
  assert.equal(p.mem.resistance, 20);
});

test('Pearl grants refreshes on acquisition and Cerydra raises only active bonds at prep end', (t) => {
  for (const [form, n] of [
    ['a', 1],
    ['b', 2],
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
    const ps = h.ps('p_0'),
      before = ps.shop.freeRefreshes;
    const piece = give(h.m, ps, chess('pearl', form), 'hand');
    h.m.dispatch(ps, 'onGain', { piece });
    assert.equal(ps.shop.freeRefreshes - before, n);
    for (const id of [chess('cerydra', form), chess('sparkle')]) give(h.m, ps, id, 'board', legalTileFor(h.m, ps, id));
    const bond = B('little_giants'),
      start = ps.layers[bond] ?? 0;
    assert.ok(ps.bonds[bond].active);
    h.m.dispatcher.triggerGarrisons(
      ps,
      [...ps.board.values()].find((x) => x.id === chess('cerydra', form)),
      'SERVER_PREP_FIN',
    );
    assert.equal(ps.layers[bond] - start, n);
    assert.equal(ps.layers[B('combo')] ?? 0, 0);
  }
});

test('Tier V archive forms compose with their own skills, assets and traits', () => {
  for (const [i, slug] of TIER_FIVE.entries()) {
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins', 'hsr-' + slug, 'plugin.lock.json'), 'utf8'));
    const [rig] = Object.values(lock.spine);
    assert.deepEqual(rig.hits, { Attack: [0.6], Skill: [0.567] }, slug);
    assert.equal(rig.animations.Skill, 2.5, slug);
    for (const clip of ['Idle', 'AimRange', 'Start', 'Attack', 'Skill', 'Die'])
      assert.ok(rig.animations[clip], slug + '/' + clip);
    for (const art of ['avatar.webp', 'portrait.webp', 'illust.webp'])
      assert.ok(
        Object.keys(lock.files).some((file) => file.endsWith('/' + art)),
        slug + '/' + art,
      );
    for (const form of ['a', 'b']) {
      const rec = built.data.chess[chess(slug, form)];
      assert.equal(rec.tier, 5);
      assert.equal(rec.stats.blockCnt, [5, 2, 1, 1, 1, 1, 2][i]);
      assert.equal(
        rec.stats.maxHp,
        (form === 'a' ? [4200, 2200, 2100, 2200, 1200, 1400, 1900] : [5290, 2750, 2650, 2770, 1510, 1750, 2375])[i],
      );
      assert.ok(built.data.garrisons[rec.garrisonIds[0]].desc);
      assert.equal(rec.skill.spCost, [10, 30, 30, 100, 30, 67, 25][i]);
    }
  }
});

test('Clara counts only non-True damage to allies, spends 100 stacks and fires four times', () => {
  const h = battle([['c', 'clara', 10, 4]]);
  const c = h.unit('c'),
    e = h.spawn(WALL, { pos: [10, 5] });
  for (let i = 0; i < 101; i++) h.b.dealDamage({ source: e, target: c, type: 'arts', amount: 1 });
  assert.equal(c.mem.claraCharge, 100);
  c.skill.gainSp(99, 'talent');
  h.step(2);
  assert.equal(c.mem.claraCharge, 0);
  assert.equal(c.s.atkScaleMul, 3);
  h.b.dealDamage({ source: e, target: c, type: 'true', amount: 10 });
  assert.equal(c.mem.claraCharge, 0);
  h.step(190);
  assert.equal(c.skill.active, false);
  assert.deepEqual(h.b.errors, []);
});

test('Xueyi holds the countdown once, roots enemies and releases them', () => {
  const h = battle([
    ['x', 'xueyi', 10, 4],
    ['y', 'xueyi', 11, 4],
  ]);
  const e = h.spawn(WALL, { pos: [10, 5] });
  const limit = h.b.timeLimit;
  for (const id of ['x', 'y']) h.unit(id).skill.gainSp(99, 'talent');
  h.step(4);
  assert.ok(e.s.flags.noMove);
  h.step(95);
  assert.ok(!e.s.flags.noMove);
  near(h.b.timeLimit - limit, 3, 'shared lock', 0.05);
  assert.deepEqual(h.b.errors, []);
});

test('Jade drains the ally ahead and echoes exactly one True hit to the healthiest mark', () => {
  const h = battle([
    ['j', 'jade', 10, 4],
    ['c', 'clara', 10, 5],
  ]);
  const j = h.unit('j'),
    c = h.unit('c'),
    a = h.spawn(WALL, { pos: [10, 6] }),
    b = h.spawn(WALL, { pos: [10, 7] });
  j.skill.gainSp(99, 'talent');
  h.step(35);
  assert.ok(c.hp < c.s.maxHp && c.s.aspd > 100);
  a.hp = 90000;
  const before = b.hp;
  h.b.dealDamage({ source: c, target: a, type: 'arts', amount: 100 });
  near(before - b.hp, 20, 'echo');
  assert.deepEqual(h.b.errors, []);
});

test('Phainon converts only characters in the initial grid and meteors strike five times', () => {
  const h = battle([
    ['p', 'phainon', 10, 4],
    ['c', 'clara', 10, 5],
    ['out', 'jade', 10, 2],
  ]);
  const p = h.unit('p'),
    c = h.unit('c');
  h.spawn(WALL, { pos: [10, 6] });
  const hits = record(h, 'damageApplied', (ctx) => (ctx.dmg.tags.includes('phainon:meteor') ? 1 : undefined));
  p.skill.gainSp(150, 'talent');
  h.step(3);
  assert.equal(c.deployed, false);
  assert.ok(h.unit('out').deployed);
  assert.equal(p.s.blockCnt, 6);
  h.step(152);
  assert.equal(hits.length, 5);
  assert.deepEqual(h.b.errors, []);
});

test('Ashveil buffs allies in range and applies defense reduction on skill hits', () => {
  const h = battle([
    ['a', 'ashveil', 10, 4],
    ['c', 'clara', 10, 5],
  ]);
  const a = h.unit('a'),
    e = h.spawn(ARMORED, { pos: [10, 6] });
  a.skill.gainSp(50, 'talent');
  h.step(60);
  near(h.unit('c').s.atk, 312, 'aura');
  near(e.s.def, 70, 'defense');
  assert.deepEqual(h.b.errors, []);
});

test('Aha starts a Moment and settles its recorded Elation damage once', () => {
  const h = battle([['a', 'aha', 10, 4]], ELATION_ON);
  const a = h.unit('a'),
    e = h.spawn(WALL, { pos: [10, 9] });
  a.skill.gainSp(99, 'talent');
  h.step(2);
  const team = h.b.elation.teams.get('p1');
  assert.ok(team.until > 0 && team.points >= 67);
  h.b.emit('hsr:ahaMoment', { ownerId: 'p1', duration: 0.1 });
  const value = h.b.dealDamage({ source: a, target: e, type: 'phys', amount: a.s.atk, isAttack: true });
  const before = e.hp;
  h.step(4);
  near(before - e.hp, value * 0.1, 'finale');
  assert.deepEqual(h.b.errors, []);
});

test('Pom-Pom King reuses live Silver Rail train mechanics, tracks and car count without resetting schedule', () => {
  const h = makeBattle({
    data,
    stage: flatStage(),
    timeLimit: 120,
    players: [
      {
        playerId: 'p1',
        side: 'L',
        units: [
          { kind: 'chess', uid: 'p', chessId: chess('pom-pom-king', 'a'), row: 10, col: 4, dir: 'RIGHT' },
          { kind: 'chess', uid: 'p2', chessId: chess('pom-pom-king', 'b'), row: 9, col: 4, dir: 'RIGHT' },
          { kind: 'chess', uid: 'c', chessId: chess('clara', 'a'), row: 10, col: 5, dir: 'RIGHT' },
        ],
        bonds: { [B('express_rail')]: { active: true, count: 5, tier: 2, layers: 10 } },
        spaceAnchors: [{ row: 10, col: 6, dir: 'RIGHT' }],
      },
    ],
  });
  h.step();
  const p = h.unit('p'),
    c = h.unit('c'),
    e = h.spawn(WALL, { pos: [10, 7] });
  const impacts = record(h, 'hsr:trainImpact', (ctx) => ctx.enemy.id);
  const dmg = record(h, 'damageApplied', (ctx) =>
    ctx.dmg.tags?.includes('bond:trailblazeSilverRail') ? ctx.amount : undefined,
  );
  // Seed a stronger native track at the same tile to verify non-stacking strongest-only behavior.
  const nativeTrack = { row: 10, col: 9, directions: ['RIGHT'], taken: 0.25, slow: 0.2 };
  h.b.silverRailTracks = new Map([[10 * 100 + 9, nativeTrack]]);
  // Simulate a scheduled departure remaining untouched.
  const sched = { playerId: 'p1', next: 24, remaining: 0, announced: false, carCount: 3, credit: p, lanes: [] };
  h.b.silverRailSchedule = [sched];
  c.hp = 1000;
  const x0 = e.x;
  p.skill.gainSp(99, 'talent');
  h.step(75);
  assert.deepEqual(impacts, [e.id]);
  const fx = h.events.filter((ev) => ev[1] === 'silverRailTrain');
  assert.equal(fx.length, 1);
  // Two Pom-Pom King forms share one baseId -> 1 distinct Silver Rail member when no native state exists.
  assert.equal(fx[0][4].carCount, 1);
  // Live Silver Rail damage at 10 layers: 4000 + 10*10 = 4100.
  assert.equal(dmg[0], 4100);
  // Engine knockback is 2 tiles (live Silver Rail).
  near(e.x - x0, 2, 'engine knockback', 0.15);
  assert.ok(c.hp >= 1320);
  h.step(90);
  // Live Silver Rail ATK buff at 10 layers: +11% for 10s (not +36% for 15s).
  const atkBuff = p.findBuff('bond:trailblazeSilverRail:attack');
  assert.ok(atkBuff);
  near(atkBuff.mods.atkPct, 0.11, 'atkPct');
  assert.ok(atkBuff.duration <= 10 + 1e-6);
  // Native Silver Rail track buff (not separate king:track), and no stacking.
  assert.equal(e.findBuff('king:track'), null);
  const railBuff = e.findBuff('bond:trailblazeSilverRail:ground');
  assert.ok(railBuff);
  near(railBuff.mods.dmgTakenMul, 1.15, 'silverRailTaken at 10 layers');
  near(railBuff.mods.moveMul, 0.89, 'silverRailSlow at 10 layers');
  assert.equal(sched.next, 24, 'scheduled departure was not reset');
  // Re-verify non-stacking when native + Pom-Pom tracks both exist on the same tile: strongest wins.
  const e2 = h.spawn(WALL, { pos: [10, 7] });
  h.b.silverRailTracks.set(10 * 100 + 7, { row: 10, col: 7, directions: ['RIGHT'], taken: 0.3, slow: 0.25 });
  h.step(10);
  const strongBuff = e2.findBuff('bond:trailblazeSilverRail:ground');
  assert.ok(strongBuff);
  near(strongBuff.mods.dmgTakenMul, 1.3, 'strongest track wins without stacking');
  near(strongBuff.mods.moveMul, 0.75, 'strongest slow wins without stacking');
  assert.deepEqual(h.b.errors, []);
});

test('Aha settles an active Instant before granting 67 new Punchline at both tiers', () => {
  for (const [tier, count, expected] of [
    [1, 3, 67],
    [2, 5, 82],
  ]) {
    const h = battle([['a', 'aha', 10, 4]], { [B('elation')]: { active: true, tier, count, layers: 0 } });
    const a = h.unit('a'),
      e = h.spawn(WALL, { pos: [10, 9] });
    const team = h.b.elation.teams.get('p1');
    h.b.emit('hsr:ahaMoment', { ownerId: 'p1', duration: 14 });
    team.points = 0;
    h.b.elation.gain(a, 30);
    assert.equal(team.points, 30);
    const hit = h.b.dealDamage({ source: a, target: e, type: 'phys', amount: a.s.atk, isAttack: true });
    const hpBefore = e.hp;
    a.skill.gainSp(99, 'talent');
    // Freeze natural SP gain on the step so only Aha's 67 Punchline is added.
    team.points = 30;
    h.step(2);
    near(team.points, expected, `tier ${tier} overlapping Instant punchline`, 0.1);
    assert.ok(team.until > h.b.time, 'new Instant is active');
    near(hpBefore - e.hp, hit * 0.1, `tier ${tier} previous Instant finale settled`);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Xueyi and Jade do not cast on out-of-range blocked enemies, but cast once an enemy enters range', () => {
  for (const slug of ['xueyi', 'jade']) {
    const h = battle([['u', slug, 10, 4]]);
    const u = h.unit('u');
    // Spawn behind the facing-RIGHT unit at [10, 3], outside rangeKeys, and simulate blocking.
    const behind = h.spawn(WALL, { pos: [10, 3] });
    behind.blockedBy = u;
    u.blocking.push(behind);
    u.skill.gainSp(99, 'talent');
    const casts = record(h, 'skillStart', (ctx) => (ctx.unit === u ? 1 : undefined));
    h.step(15);
    assert.equal(casts.length, 0, `${slug} must not cast on out-of-range blocked target`);
    // Moving an enemy into actual rangeKeys triggers the skill cleanly.
    h.spawn(WALL, { pos: [10, 5] });
    h.step(5);
    assert.equal(casts.length, 1, `${slug} casts once an enemy is in rangeKeys`);
    assert.deepEqual(h.b.errors, []);
  }
});

test('Xueyi multiple non-overlapping casts sync result validation, match deadlines and bot rehearsal', (t) => {
  // Run the server job in scheduled slices so reports can arrive before its first tick.
  const h = makeMatch({
    data: built.data,
    rules: built.rules,
    mode: 'solo',
    modeId: officialModeId(built.data.config, 'solo', 'NORMAL'),
    clientCombat: true,
    pace: 'paced',
    headlessSliceMs: 8,
    verify: 'all',
    instant: false,
    test: true,
    fake: false,
  }).start();
  t.after(() => h.m.dispose());
  h.toPrep(1, { band: h.m.gd.bandIds()[0] });
  const ps = h.ps('p_0');
  const id = chess('xueyi', 'a');
  const tile = legalTileFor(h.m, ps, id);
  give(h.m, ps, id, 'board', tile);
  const dummyEnemy = 'enemy_1001_bigbo';
  h.m.wave = {
    templateId: 'xueyi_long',
    timeLimit: 60,
    routes: [{ start: [tile[0], tile[1] + 1], end: [tile[0], tile[1]], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: dummyEnemy, count: 1, interval: 1, routeIndex: 0 }],
    overrides: { [dummyEnemy]: { stats: { maxHp: 1e8, moveSpeed: 0, atk: 0, def: 99999, res: 99 } } },
  };
  h.m.startCombat();
  const baseDeadline = h.m.deadline;
  assert.ok(baseDeadline > 0);
  const f = h.m.fields[0];
  assert.equal(f.mode, 'server');
  assert.equal(f.authority, null);
  h.m._onProgress(ps, { battleId: f.battleId, gt: 0, timeExtended: 23 });
  h.m._onResult(ps, { battleId: f.battleId, result: { time: 0, timeExtended: 23, perPlayer: {} } });
  assert.equal(h.m.deadline, baseDeadline);
  assert.equal(f.timeExtended, 0);
  assert.equal(f.done, false);
  h.sched.advance(25_000);
  assert.ok(h.m.deadline > baseDeadline, 'server casts advanced the match deadline');
  h.sched.advance(95_000);
  assert.equal(f.done, true);
  assert.equal(f.resultSource, 'server');
  assert.equal(h.m.verifyStats.rejected, 0);
  assert.equal(h.m.verifyStats.takeovers, 0);
  assert.ok(f.result.time >= 66, `expected >= 66s battle, got ${f.result.time}`);
  assert.ok(f.result.timeExtended >= 6, `expected >= 6s extension, got ${f.result.timeExtended}`);
  assert.ok(f.timeExtended >= 6, 'field tracked synchronized countdown extension');
  assert.notEqual(
    resultDigest(f.result).hash,
    resultDigest({ ...f.result, timeExtended: f.result.timeExtended + 1 }).hash,
  );
  assert.equal(
    validateClientResult(f.spec, f.result, { gd: h.m.gd }).reason,
    'countdown locks require server authority',
  );
  // Forged extensions must still be rejected.
  const noXueyiSpec = { ...f.spec, players: [{ ...f.spec.players[0], units: [] }] };
  assert.equal(validateClientResult(noXueyiSpec, { ...f.result, time: 66, timeExtended: 6 }, { gd: h.m.gd }).ok, false);
  assert.equal(validateClientResult(f.spec, { ...f.result, time: 200, timeExtended: 150 }, { gd: h.m.gd }).ok, false);

  // 2) Server-run combat deadline also advances as Xueyi extends battle.timeLimit.
  const srv = makeMatch({
    data: built.data,
    rules: built.rules,
    mode: 'solo',
    modeId: officialModeId(built.data.config, 'solo', 'NORMAL'),
    clientCombat: false,
    instant: false,
    test: true,
    fake: false,
  }).start();
  t.after(() => srv.m.dispose());
  srv.toPrep(1, { band: srv.m.gd.bandIds()[0] });
  const ps2 = srv.ps('p_0');
  const tile2 = legalTileFor(srv.m, ps2, id);
  give(srv.m, ps2, id, 'board', tile2);
  srv.m.wave = {
    templateId: 'xueyi_srv',
    timeLimit: 60,
    routes: [{ start: [tile2[0], tile2[1] + 1], end: [tile2[0], tile2[1]], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: dummyEnemy, count: 1, interval: 1, routeIndex: 0 }],
    overrides: { [dummyEnemy]: { stats: { maxHp: 1e8, moveSpeed: 0, atk: 0, def: 99999, res: 99 } } },
  };
  srv.m.startCombat();
  const sf = srv.m.fields[0];
  const srvBaseDeadline = srv.m.deadline;
  srv.sched.advance(25_000); // ~50 game seconds: at least two 3s casts have occurred
  assert.ok(srv.m.deadline > srvBaseDeadline, 'server-run match deadline advanced during Xueyi casts');
  srv.sched.advance(60_000);
  assert.equal(sf.battle.finished, true);
  assert.ok(sf.battle.time >= 66);

  // 3) Bot rehearsal lets an extended Xueyi battle finish naturally beyond rehearsalCap(60) = 65s.
  let rehBattle = null;
  const run = new RehearsalRun(
    [
      () => {
        const b = makeBattle({
          data,
          stage: flatStage(),
          timeLimit: 60,
          players: [
            {
              playerId: 'p1',
              side: 'L',
              units: [{ kind: 'chess', uid: 'x', chessId: id, row: 10, col: 4, dir: 'RIGHT' }],
              bonds: {},
            },
          ],
          routes: [{ start: [10, 5], end: [10, 4], motion: 'WALK' }],
          enemies: [{ key: WALL, pos: [10, 5] }],
        }).b;
        rehBattle = b;
        return b;
      },
    ],
    'p1',
    rehearsalCap(60),
  );
  assert.equal(run.run(), true);
  assert.equal(run.completed, 1, 'rehearsal candidate completed without premature cap cutoff');
  assert.ok(rehBattle.time >= 66, `rehearsal ran full extended duration (${rehBattle.time}s)`);
});

test('all seven Tier V characters are translated into ja, ko and zh-TW', () => {
  const load = (lang) => JSON.parse(contentSetFiles(built).get(`i18n/${lang}.json`).body.toString('utf8')).files;
  const english = load('en');
  for (const lang of ['ja', 'ko', 'zh-TW']) {
    const files = load(lang);
    for (const slug of TIER_FIVE) {
      for (const form of ['a', 'b']) {
        const id = chess(slug, form);
        const [own, en] = [files.chess[id], english.chess[id]];
        assert.ok(own?.name && own.skill?.name && own.skill?.desc && own.trait?.desc, `${lang} ${id}`);
        assert.notEqual(own.skill.desc, en.skill.desc, `${lang} ${id} skill`);
        assert.notEqual(own.trait.desc, en.trait.desc, `${lang} ${id} trait`);
        for (const gid of built.data.chess[id].garrisonIds) {
          assert.ok(files.garrisons[gid]?.desc, `${lang} ${gid}`);
          assert.notEqual(files.garrisons[gid].desc, english.garrisons[gid].desc, `${lang} ${gid}`);
        }
      }
    }
  }
});

function tierFivePrep(t) {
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
  function deploy(slug, form = 'a') {
    const id = chess(slug, form);
    const tile = legalTileFor(h.m, ps, id);
    const piece = give(h.m, ps, id, 'board', tile);
    return { piece, tile };
  }
  return { h, ps, deploy, start: () => h.m.dispatch(ps, 'onPrepStart', {}) };
}

test('Tier V Coreflame consumes melee and ranged bench pieces and passes scaled stats into combat', (t) => {
  const { h, ps, deploy } = tierFivePrep(t);
  const {
    piece,
    tile: [row, col],
  } = deploy('phainon', 'b');
  const donor = give(h.m, ps, chess('clara'), 'hand');
  assert.ok(ps.move(donor.uid, { area: 'board', row, col }, 'RIGHT').ok);
  assert.equal(ps.find(donor.uid), null);
  const rangedDonor = give(h.m, ps, chess('jade'), 'hand');
  assert.ok(ps.move(rangedDonor.uid, { area: 'board', row, col }, 'RIGHT').ok);
  assert.equal(ps.find(rangedDonor.uid), null);
  const input = ps.battleInput();
  const p = input.units.find((u) => u.uid === piece.uid);
  near(p.coreflame.atkFlat, 156, 'atkFlat');
  near(p.coreflame.hpFlat, 630, 'hpFlat');
  near(p.coreflame.defFlat, 46.8, 'defFlat');
  near(p.coreflame.blockCnt, 1.2, 'blockCnt');
  const field = makeBattle({ data, stage: flatStage(), players: [input] });
  field.step();
  assert.equal(field.unit(piece.uid).s.blockCnt, 2);
  assert.deepEqual(field.b.errors, []);
});

test('Tier V Jade makes exactly one purchase free and the Rail unlock grants one King', (t) => {
  const { ps, deploy, start } = tierFivePrep(t);
  deploy('jade');
  start();
  const slot = { kind: 'chess', id: chess('blade'), basePrice: 4, sold: false, frozen: false };
  ps.shop.slots[0] = slot;
  ps.funds = 0;
  assert.equal(ps.priceOf(slot), 0);
  assert.ok(ps.buy(0).ok);
  assert.equal(ps.priceOf({ ...slot, sold: false }), 4);
  const id = chess('pom-pom-king');
  const copies = () => ps.allChess().filter((p) => p.id === id).length;
  const before = copies();
  ps.addLayers(B('express_rail'), 99);
  assert.equal(ps._shopUnlocked(id), false);
  ps.addLayers(B('express_rail'), 1);
  assert.equal(ps._shopUnlocked(id), true);
  ps.addLayers(B('express_rail'), 10);
  assert.equal(copies(), before + 1);
  deploy('pom-pom-king', 'b');
  start();
  assert.equal(ps.counters['silverRail:components'], 2);
});

test('Tier V elite Clara grants without a full row and elite Aha guarantees a special Miracle', (t) => {
  const { ps, deploy, start } = tierFivePrep(t);
  deploy('clara', 'b');
  const before = ps.round.gainedChess;
  start();
  assert.equal(ps.round.gainedChess, before + 1);
  ps.acquireChess(chess('aha', 'b'));
  assert.ok(ps.refresh().ok);
  assert.ok(ps.privateView().shop.slots.some((s) => s?.miracle?.grade === 'aha'));
});
