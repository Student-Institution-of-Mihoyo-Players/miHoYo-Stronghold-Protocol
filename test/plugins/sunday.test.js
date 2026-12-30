import { after, test } from 'node:test';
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
import { loadContentSet } from '../../public/js/content.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { createRegistry } from '../../server/match/effectsMeta.js';
import { makeMatch, give } from '../match/harness.js';
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const CHESS_PREFIX = 'chess_x_hsr_sunday_one_';
const GARRISON_ID = 'garrison_x_hsr_sunday_prep_layers';
const BOND_EXPRESS = 'bond_x_currency_protocol_express_rail';
const BOND_PHANTASMOON = 'bond_x_currency_protocol_phantasmoon_games';
const BOND_ENERGY = 'bond_x_currency_protocol_energy';
const DUMMY_STILL = 'enemy_sunday_still';
const DUMMY_WALK = 'enemy_sunday_walk';
const ALLY_TEST = 'chess_sunday_ally_test';
const QUIET = { warn() {}, error() {}, info() {} };

after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-sunday-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  for (const id of ['currency-protocol', 'hsr-sunday']) {
    const src = path.join(ROOT, 'plugins', id);
    const dst = path.join(pluginsDir, id);
    fs.mkdirSync(dst, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(src, 'plugin.json'), 'utf8'));
    delete manifest.assets;
    manifest.permissions = (manifest.permissions || []).filter((p) => p !== 'assets.add');
    const files = new Set([
      ...(manifest.data ?? []),
      ...(manifest.operators ?? []),
      ...Object.values(manifest.i18n ?? {}),
      ...Object.values(manifest.entry ?? {}),
    ]);
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(dst, rel)), { recursive: true });
      fs.copyFileSync(path.join(src, rel), path.join(dst, rel));
    }
    fs.writeFileSync(path.join(dst, 'plugin.json'), JSON.stringify(manifest, null, 2));
    assert.equal(fs.existsSync(path.join(dst, 'assets')), false);
    if (manifest.class === 'script') {
      const packed = packPlugin(dst);
      assert.ok(packed.wrote, JSON.stringify(packed.build));
      pins[id] = nodeSha256(fs.readFileSync(path.join(dst, 'plugin.lock.json')));
    }
  }
  if (scriptMode === 'trusted') {
    fs.writeFileSync(
      path.join(pluginsDir, 'config.json'),
      JSON.stringify({ trusted: pins, classes: { script: true } }),
    );
  }
  const registry = createPluginRegistry(
    {
      publicDir: path.join(ROOT, 'public'),
      dataDir: path.join(ROOT, 'data'),
      packsDir: path.join(dir, 'packs'),
      pluginsDir,
    },
    { scriptMode, scriptHost: '127.0.0.1' },
  );
  const built = buildContentSet({ registry, ids: ['currency-protocol', 'hsr-sunday'] });
  assert.deepEqual(built.problems, []);
  return built;
}

function makeFetch(built) {
  const served = contentSetFiles(built);
  return async (url) => {
    const body = url.startsWith('/cs/')
      ? served.get(url.split('/').slice(3).join('/'))?.body
      : fs.readFileSync(path.join(ROOT, url.split('?')[0].replace(/^\//, '')));
    return { ok: !!body, arrayBuffer: async () => new Uint8Array(body).buffer };
  };
}

function testAllyRecord() {
  return {
    chessId: ALLY_TEST,
    charId: 'char_sunday_ally_test',
    name: '测试友军',
    profession: 'SNIPER',
    subProfessionId: 'fastshot',
    position: 'RANGED',
    dmgType: 'phys',
    attackKind: 'ranged',
    projectile: 'arrow',
    canHitFly: true,
    stats: {
      maxHp: 2000,
      atk: 200,
      def: 100,
      res: 0,
      aspd: 100,
      bat: 1.0,
      cost: 10,
      blockCnt: 1,
      spRecovery: 0,
    },
    rangeGrid: [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
    ],
    skill: {
      skillId: 'sk_sunday_ally_test',
      name: '测试技能',
      skillType: 'MANUAL',
      spType: 'INCREASE_WHEN_ATTACK',
      spCost: 50,
      initSp: 0,
      duration: 5,
    },
  };
}

function makeSundayData(baseData) {
  return new DataSource(
    {
      chess: { [ALLY_TEST]: testAllyRecord() },
      enemies: {
        [DUMMY_STILL]: enemyRec({ key: DUMMY_STILL, hp: 200000, def: 0, res: 20, speed: 0, atk: 0 }),
        // MOVE_SCALE is 0.5 tiles/sec per speed unit, so speed=2 moves 1.0 tile (meter) per second.
        [DUMMY_WALK]: enemyRec({ key: DUMMY_WALK, hp: 200000, def: 0, res: 20, speed: 2, atk: 0 }),
      },
    },
    baseData,
  );
}

test('Sunday composes media-free with shared bonds, translates i18n, and executes in SES sandbox Worker', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  assert.equal(sandboxSet.data.bonds[BOND_EXPRESS]?.name, '开拓银轨');
  assert.equal(sandboxSet.data.bonds[BOND_PHANTASMOON]?.name, '幻月游戏');
  assert.deepEqual(sandboxSet.data.bonds[BOND_PHANTASMOON].thresholds, [2, 3]);
  assert.equal(sandboxSet.data.bonds[BOND_PHANTASMOON].countsHand, true);
  assert.equal(sandboxSet.data.bonds[BOND_ENERGY]?.name, '能量');
  assert.deepEqual(sandboxSet.data.bonds[BOND_ENERGY].thresholds, [2, 3]);

  const enOverlay = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  assert.equal(enOverlay.files.bonds[BOND_PHANTASMOON]?.name, 'Phantasmoon Games');
  assert.equal(enOverlay.files.bonds[BOND_ENERGY]?.name, 'Energy');
  assert.match(enOverlay.files.bonds[BOND_ENERGY].desc, /^<2 members>.*\n<40 layers>.*\n<3 members>/);
  assert.match(enOverlay.files.bonds[BOND_ENERGY].desc, /Energy Regeneration Rate/);
  assert.match(sandboxSet.data.bonds[BOND_ENERGY].desc, /不受能量恢复效率加成影响/);
  for (const [lang, labels, rate] of [
    ['ja', ['<2人>', '<40層>', '<3人>'], 'EP回復効率'],
    ['ko', ['<2명>', '<40중첩>', '<3명>'], '에너지 회복효율'],
    ['zh-TW', ['<2人口>', '<40層>', '<3人口>'], '能量恢復效率'],
  ]) {
    const overlay = JSON.parse(contentSetFiles(sandboxSet).get(`i18n/${lang}.json`).body.toString('utf8'));
    const { name, desc } = overlay.files.bonds[BOND_ENERGY];
    assert.ok(name && desc.includes(rate), lang);
    assert.deepEqual(
      desc.split('\n').map((line) => line.match(/^<[^>]+>/)?.[0]),
      labels,
      lang,
    );
  }
  assert.match(enOverlay.files.garrisons[GARRISON_ID]?.desc, /At start of Prep.*one tile ahead.*gain \+1 layer/);

  for (const suffix of ['a', 'b']) {
    const rec = sandboxSet.data.chess[CHESS_PREFIX + suffix];
    assert.equal(rec.tier, 2);
    assert.equal(rec.position, 'RANGED');
    assert.equal(rec.profession, null);
    assert.ok(rec.basicCombat);
    assert.equal(rec.stats.blockCnt, 1);
    assert.equal(rec.rangeGrid.length, 12);
    assert.deepEqual(rec.bonds, [BOND_EXPRESS, BOND_PHANTASMOON, BOND_ENERGY]);
    assert.deepEqual(rec.garrisonIds, [GARRISON_ID + (suffix === 'b' ? '_elite' : '')]);
    assert.equal(enOverlay.files.chess[CHESS_PREFIX + suffix]?.name, 'Sunday');
    assert.equal(enOverlay.files.chess[CHESS_PREFIX + suffix]?.skill?.name, 'Benison of Paper and Rites');
  }

  const loaded = await loadContentSet(sandboxSet.cs, { fetch: makeFetch(sandboxSet), retryDelays: [] });
  assert.equal(loaded.canSim, true);
  assert.equal(loaded.scripts.length, 1);

  // Guard committed lock metadata so the Spine 4.1 rig stays calibrated to Arknights battle chibi scale.
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/hsr-sunday/plugin.lock.json'), 'utf8'));
  const skelMeta = lock.spine?.['assets/spine/sunday/sunday.skel'];
  assert.ok(skelMeta, 'sunday.skel metadata present in plugin.lock.json');
  assert.deepEqual(skelMeta.hits?.Attack, [0.28]);
  assert.ok(
    skelMeta.bounds?.height >= 350 && skelMeta.bounds?.height <= 500,
    `sunday.skel bounds height must match Arknights chibi scale [350, 500], got ${skelMeta.bounds?.height}`,
  );

  const host = new WorkerSimHost({
    loadTimeoutMs: WORKER_LOAD_MS,
    workerFactory: () => {
      const worker = new Worker(new URL('../helpers/simWorkerNode.mjs', import.meta.url));
      const port = { postMessage: (m) => worker.postMessage(m), terminate: () => worker.terminate() };
      worker.on('message', (data) => port.onmessage?.({ data }));
      worker.on('error', (e) => port.onerror?.(e));
      return port;
    },
  });
  t.after(() => host.stop());
  await host.load(sandboxSet.cs, {
    cs: sandboxSet.cs,
    data: Object.fromEntries(loaded.values),
    bounds: loaded.bounds,
    scripts: loaded.scripts,
    hashInput: sandboxSet.index,
  });

  const spec = {
    v: 1,
    seed: 7,
    kind: 'normal',
    fieldId: 'n:p1',
    battleId: 'sunday-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 12,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [
          { kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 3, dir: 'RIGHT' },
          { kind: 'chess', uid: 2, chessId: 'chess_char_1_01_a', row: 10, col: 4, dir: 'RIGHT' },
        ],
        bonds: {},
      },
    ],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 }],
  };
  await host.start(spec);
  // Start SP = 2, after 1s reaches 3 SP; at 5s it reaches 7 SP and casts Benison of Paper and Rites.
  const { snap: atStart } = await host.step(30);
  const sundayStart = atStart.units.find((row) => Math.abs(row[1] - 3) < 0.2 && Math.abs(row[2] - 10) < 0.2);
  assert.ok(sundayStart, 'Sunday should be deployed at (row 10, col 3) in SES sandbox');
  assert.ok(Math.abs(sundayStart[5] - 3) < 1e-6, `initSp=2 -> 3 SP after 1s, got ${sundayStart[5]}`);

  await host.step(135);
  const cast = host.battle.drainEvents().some((e) => e[0] === 'skill' && e[1] === sundayStart[0] && e[2] === 1);
  assert.ok(cast, 'Sunday should cast in the SES sandbox by t=5.5s');
});

test('Sunday prep trait grants +1 layer to active bonds of self and front ally on Prep start', (t) => {
  const built = copyMediaFree(t, 'trusted');
  const reg = createRegistry({ log: QUIET });
  const h = makeMatch({ mode: 'solo', seed: 42, data: built.data, registry: reg, fake: true }).start();
  h.toPrep(1);
  const m = h.m;
  const ps = h.ps('p_0');
  for (const p of [...ps.board.values(), ...ps.hand.filter(Boolean)]) if (p.kind === 'chess') ps.returnCopies(p);
  ps.board.clear();
  ps.hand.fill(null);
  ps.temp.fill(null);
  ps.offers.length = 0;
  ps.layers = {};
  ps.bandId = null;

  // Sunday at (10, 4) facing RIGHT; an official operator at (10, 5) in front; decoy behind at (10, 3).
  const sunday = give(m, ps, CHESS_PREFIX + 'a', 'board', [10, 4]);
  sunday.dir = 'RIGHT';
  const frontId = 'chess_char_1_01_a';
  const frontRec = built.data.chess[frontId];
  const frontBond = frontRec.bonds[0];
  give(m, ps, frontId, 'board', [10, 5]);
  const behindId = Object.values(built.data.chess).find(
    (c) => c.visible && !c.isGolden && !c.bonds.includes(frontBond) && c.chessId !== CHESS_PREFIX + 'a',
  ).chessId;
  const behindBond = built.data.chess[behindId].bonds[0];
  give(m, ps, behindId, 'board', [10, 3]);

  // Activate Trailblaze Silver Rail, Energy, frontBond, and behindBond; leave Phantasmoon Games inactive.
  ps.bondCountBonus[BOND_EXPRESS] = 20;
  ps.bondCountBonus[BOND_ENERGY] = 20;
  ps.bondCountBonus[frontBond] = 20;
  ps.bondCountBonus[behindBond] = 20;
  ps.recompute();
  assert.equal(ps.bonds[BOND_PHANTASMOON].active, false);

  m.dispatch(ps, 'onPrepStart', { round: m.round });
  assert.equal(ps.layers[BOND_EXPRESS] || 0, 1, 'active self bond gains +1');
  assert.equal(ps.layers[BOND_ENERGY] || 0, 1, 'active self bond gains +1');
  assert.equal(ps.layers[BOND_PHANTASMOON] || 0, 0, 'inactive bond gains 0');
  assert.equal(ps.layers[frontBond] || 0, 1, 'active bond of ally one tile ahead gains +1');
  assert.equal(ps.layers[behindBond] || 0, 0, 'ally behind does not gain layers');

  // At tier one the deployed Sunday supplies the layer, while the bond pays the milestone.
  ps.bondCountBonus[BOND_PHANTASMOON] = 1;
  ps.addLayers(BOND_PHANTASMOON, 9);
  const funds = ps.funds;
  m.dispatch(ps, 'onPrepStart', { round: m.round });
  assert.equal(ps.layers[BOND_PHANTASMOON], 10);
  assert.equal(ps.funds, funds + 1);

  // At tier two via virtual count bonuses, Phantasmoon Games grants only 1 layer for deployed Sunday alongside Sunday's trait (+1).
  ps.bondCountBonus[BOND_PHANTASMOON] = 2;
  ps.recompute();
  assert.equal(ps.bonds[BOND_PHANTASMOON].count, 3);
  assert.equal(ps.bonds[BOND_PHANTASMOON].tier, 2);
  m.dispatch(ps, 'onPrepStart', { round: m.round });
  assert.equal(ps.layers[BOND_PHANTASMOON], 12);

  // Harmony (+1 to core bonds with a deployed member) unlocks tier two without adding to preparation layer generation.
  ps.bondCountBonus[BOND_PHANTASMOON] = 1;
  ps.bondCountBonus.maniShip = 1;
  ps.recompute();
  assert.equal(ps.bonds[BOND_PHANTASMOON].harmony, 1);
  assert.equal(ps.bonds[BOND_PHANTASMOON].count, 3);
  assert.equal(ps.bonds[BOND_PHANTASMOON].tier, 2);
  m.dispatch(ps, 'onPrepStart', { round: m.round });
  assert.equal(ps.layers[BOND_PHANTASMOON], 14);
  delete ps.bondCountBonus.maniShip;
  ps.recompute();

  // When Sunday is in hand instead of on board, SERVER_ADD_BOND_POSITION must not fire,
  // while Sunday on the regular Bench still supplies 1 Phantasmoon Games layer at tier two.
  ps.board.clear();
  ps.layers = {};
  give(m, ps, CHESS_PREFIX + 'a', 'hand');
  ps.bondCountBonus[BOND_PHANTASMOON] = 2;
  ps.recompute();
  assert.equal(ps.bonds[BOND_PHANTASMOON].tier, 2);
  m.dispatch(ps, 'onPrepStart', { round: m.round });
  assert.equal(ps.layers[BOND_EXPRESS] || 0, 0, 'in-hand Sunday does not grant board-position layers');
  assert.equal(
    ps.layers[BOND_PHANTASMOON],
    1,
    'regular-Bench Sunday contributes 1 tier-two layer without virtual bonuses',
  );
});

test('Sunday basic attack, Benison of Paper and Rites, endCooldown, multi-copy, and Thorns talent', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));

  const data = makeSundayData(new DataSource(built.data));
  const rangedStage = flatStage({
    rows: {
      9: '##ErrrrrrrSrrrrrrrS##',
      10: '##hhhhhhhrfrrrrrrrf##',
      11: '##hhhhhrrrfrrrrrrrf##',
      12: '##rrrrrrrrSrrrrrrrS##',
    },
  });

  // 1) Basic attack: single-target 100% ATK Arts damage, no splash, 3x4 range (1 behind, self, 2 ahead).
  {
    const h = makeBattle({
      data,
      stage: rangedStage,
      units: [{ uid: 'sun', chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' }],
    });
    h.step();
    const sun = h.unit('sun');
    assert.equal(sun.base.atk, 340);
    const e1 = h.spawn(DUMMY_STILL, { pos: [9, 6] }); // +2 ahead, dRow=-1 (in range)
    const e2 = h.spawn(DUMMY_STILL, { pos: [9, 6] }); // stacked on same tile to verify 0 splash
    const e1Hits = [];
    const e2Hits = [];
    h.b.on('damageApplied', (c) => {
      if (c.source === sun && c.target === e1) e1Hits.push([c.dmg.type, c.hpRemoved]);
      if (c.source === sun && c.target === e2) e2Hits.push([c.dmg.type, c.hpRemoved]);
    });
    h.b.forceAttack(sun, [e1]);
    h.step(15); // let ranged projectile land
    assert.ok(e1Hits.length >= 1, 'basic attack projectile landed');
    assert.equal(e1Hits[0][0], 'arts', 'basic attack deals Arts damage');
    assert.ok(Math.abs(e1Hits[0][1] - 340 * 0.8) < 1e-6, `100% ATK Arts damage against 20 RES (got ${e1Hits[0][1]})`);
    assert.equal(e2Hits.length, 0, 'basic attack has zero splash');

    // Behind tile (col 3) is inside the 3x4 range grid.
    const behindEnemy = h.spawn(DUMMY_STILL, { pos: [9, 3] });
    h.step();
    const inRange = h.b.enemiesInKeys(sun.rangeKeys, sun, sun.profile);
    assert.ok(inRange.includes(behindEnemy), '1 tile behind (dRow=-1, dCol=-1) is in attack range');
    assert.deepEqual(h.b.errors, []);
  }

  // 2) Skill: instantly restores 10% energy and grants +20% damage for 4s to every ally in range, Sunday included.
  {
    const h = makeBattle({
      data,
      stage: rangedStage,
      units: [
        { uid: 'sunA', chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' },
        { uid: 'allyIn', chessId: ALLY_TEST, row: 10, col: 6, dir: 'RIGHT' }, // dCol=+2 (in range)
        { uid: 'allyOut', chessId: ALLY_TEST, row: 10, col: 7, dir: 'RIGHT' }, // dCol=+3 (out of range)
      ],
    });
    h.step();
    const sunA = h.unit('sunA');
    const allyIn = h.unit('allyIn');
    const allyOut = h.unit('allyOut');
    const target = h.spawn(DUMMY_STILL, { pos: [9, 6] });
    const boosted = (unit) => Math.abs(unit.s.dmgDealtMul - 1.2) < 1e-9;
    const casts = [];
    h.b.on('skillStart', ({ unit }) => {
      if (unit === sunA) casts.push(h.b.time);
    });
    assert.deepEqual([sunA.skill.spCost, sunA.skill.duration], [7, 0]);

    const allyHits = [];
    h.b.on('damageApplied', (c) => {
      if (c.source === allyIn && c.target === target) allyHits.push(c.hpRemoved);
    });
    h.b.forceAttack(allyIn, [target]);
    h.step(15);
    assert.ok(Math.abs(allyHits[0] - 200) < 1e-6, `unbuffed ally deals 200 (got ${allyHits[0]})`);

    // SP charged on attack: pause both allies so only Benison moves their energy.
    for (const ally of [allyIn, allyOut]) h.b.addBuff(ally, { key: 'test:pause', flags: { disarm: true } });
    h.step(15);
    const spIn = allyIn.skill.sp;
    const spOut = allyOut.skill.sp;
    assert.ok(
      h.runUntil(() => casts.length > 0, 6),
      'casts from 2 SP after about 5s',
    );
    assert.ok(Math.abs(casts[0] - 5) < 0.2, `first cast at about 5s (got ${casts[0]})`);
    assert.equal(sunA.skill.active, false, 'the skill is instant');
    assert.ok(boosted(allyIn) && boosted(sunA), 'allies in range, Sunday included, deal 20% more damage');
    assert.equal(allyOut.s.dmgDealtMul, 1, 'ally outside range does not get the buff');
    assert.ok(Math.abs(allyIn.skill.sp - spIn - 5) < 1e-9, '10% of a 50-energy skill');
    assert.equal(allyOut.skill.sp, spOut);

    allyHits.length = 0;
    h.b.forceAttack(allyIn, [target]);
    h.step(15);
    assert.ok(Math.abs(allyHits[0] - 240) < 1e-6, `buffed ally deals 240 (got ${allyHits[0]})`);

    // He keeps attacking after the cast, and the buff runs out 4s after it.
    const attacks = sunA.stats.attacks;
    h.step(30 * 3);
    assert.ok(boosted(allyIn), 'buff still running at 3.5s');
    assert.ok(sunA.stats.attacks > attacks, 'the skill does not stop his attacks');
    sunA.skill.setSpTotal(7);
    h.step(10);
    assert.equal(casts.length, 1, 'full energy waits for the 4s cooldown');
    assert.ok(h.runUntil(() => casts.length > 1, 1));
    assert.ok(Math.abs(casts[1] - casts[0] - 4) < 0.1, `casts again after 4s (got ${casts[1] - casts[0]})`);
    h.b.retreat(sunA);
    h.step(30 * 3);
    assert.ok(boosted(allyIn), 'a granted buff outlives his retreat');
    h.step(35);
    assert.equal(allyIn.s.dmgDealtMul, 1, 'and still ends after 4s');
    assert.deepEqual(h.b.errors, []);
  }

  // 3) Two Sundays refresh one damage bonus, while each cast restores its own energy.
  {
    const h = makeBattle({
      data,
      stage: rangedStage,
      units: [
        { uid: 'sunA', chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' },
        { uid: 'sunB', chessId: CHESS_PREFIX + 'b', row: 11, col: 4, dir: 'RIGHT' },
        { uid: 'ally', chessId: ALLY_TEST, row: 10, col: 5, dir: 'RIGHT' },
      ],
    });
    h.step();
    const ally = h.unit('ally');
    assert.equal(h.unit('sunB').base.atk, 420, 'elite Sunday ATK');
    h.b.addBuff(ally, { key: 'test:pause', flags: { disarm: true } });
    const before = ally.skill.sp;
    const casts = new Set();
    h.b.on('skillStart', ({ unit }) => casts.add(unit.uid));
    assert.ok(h.runUntil(() => casts.has('sunA') && casts.has('sunB'), 8));
    h.step();
    assert.ok(Math.abs(ally.s.dmgDealtMul - 1.2) < 1e-9, 'two Sundays do not stack the damage bonus');
    assert.ok(Math.abs(ally.skill.sp - before - 10) < 1e-9, 'each cast restores 10%');
    assert.deepEqual(h.b.errors, []);
  }

  // 4) Talent【荆棘】: 5s displacement damage (50% ATK * tiles moved/sec, true) on train impact.
  {
    const h = makeBattle({
      data,
      stage: rangedStage,
      units: [{ uid: 'sun', chessId: CHESS_PREFIX + 'a', row: 10, col: 2, dir: 'RIGHT' }],
    });
    h.step();
    const sun = h.unit('sun');

    // Stationary enemy impacted via train-tagged damageApplied takes 0 Thorns damage.
    const still = h.spawn(DUMMY_STILL, { pos: [12, 8] });
    h.b.dealDamage({
      source: sun,
      target: still,
      amount: 10,
      type: 'true',
      tags: ['express_rail_train'],
    });
    assert.ok(still.findBuff('plugin:hsr-sunday:thorns'), 'train-tagged damage inflicts Thorns');
    const stillHp = still.hp;
    h.step(30 * 5 + 5);
    assert.equal(still.hp, stillHp, 'stationary enemy takes 0 Thorns displacement damage');
    assert.equal(still.findBuff('plugin:hsr-sunday:thorns'), null, 'Thorns expires after 5s');

    // Walking enemy (speed = 1 tile/s, 20 RES) impacted via hsr:trainImpact takes 50% * 340 * 1 = 170 true damage/s for 5s.
    const walker = h.spawn(DUMMY_WALK, {
      route: [
        [12, 9],
        [12, 2],
      ],
    });
    // Ignore foreign player's train impact.
    h.b.emit('hsr:trainImpact', { enemy: walker, ownerId: 'p_other' });
    assert.equal(walker.findBuff('plugin:hsr-sunday:thorns'), null, 'other player train impact ignored');

    const thornHits = [];
    h.b.on('damageApplied', (c) => {
      if (c.target === walker && c.dmg?.tags?.includes('thorns')) thornHits.push(c.hpRemoved);
    });
    // A damage reduction on the enemy must not lower Thorns either.
    h.b.addBuff(walker, { key: 'test:guard', mods: { artsTakenMul: 0.5, dmgTakenMul: 0.5 } });
    h.b.emit('hsr:trainImpact', { enemy: walker, ownerId: 'p1' });
    assert.ok(walker.findBuff('plugin:hsr-sunday:thorns'), 'hsr:trainImpact inflicts Thorns');
    h.step(30 * 5 + 5);
    assert.equal(thornHits.length, 5, 'Thorns settles 5 times over 5 seconds');
    const expectedPerSec = 340 * 0.5 * 1.0; // true damage ignores the 20 RES
    for (const dmg of thornHits) {
      assert.ok(Math.abs(dmg - expectedPerSec) < 2, `expected ~${expectedPerSec} Thorns dmg, got ${dmg}`);
    }
    assert.equal(walker.findBuff('plugin:hsr-sunday:thorns'), null, 'Thorns buff removed after 5s');

    // Refreshing Thorns at t=2.5s extends total active window cleanly.
    const walker2 = h.spawn(DUMMY_WALK, {
      route: [
        [12, 9],
        [12, 2],
      ],
    });
    const refreshHits = [];
    h.b.on('damageApplied', (c) => {
      if (c.target === walker2 && c.dmg?.tags?.includes('thorns')) refreshHits.push(c.hpRemoved);
    });
    h.b.emit('hsr:trainImpact', { enemy: walker2, ownerId: 'p1' });
    h.step(75); // 2.5s -> 2 hits so far
    assert.equal(refreshHits.length, 2);
    h.b.emit('hsr:trainImpact', { enemy: walker2, ownerId: 'p1' });
    h.step(30 * 5 + 5); // 5 more seconds -> 5 more hits (total 7)
    assert.equal(refreshHits.length, 7, 'refreshing Thorns extends duration cleanly without losing displacement');
    assert.deepEqual(h.b.errors, []);
  }

  // AoE ATK must reapply the real Thorns talent to the recipient, not copy its callbacks.
  {
    const bond = 'bond_x_currency_protocol_area_attack';
    const bondedData = new DataSource({ chess: { [ALLY_TEST]: { ...testAllyRecord(), bonds: [bond] } } }, data);
    const h = makeBattle({
      data: bondedData,
      stage: rangedStage,
      autoFinish: false,
      bonds: { [bond]: { active: true, tier: 3, count: 5, layers: 0 } },
      units: [
        { uid: 'sun', chessId: CHESS_PREFIX + 'a', row: 10, col: 2, dir: 'RIGHT' },
        { uid: 'attacker', chessId: ALLY_TEST, row: 10, col: 3, dir: 'RIGHT' },
      ],
    });
    h.step();
    const b = h.b,
      sun = h.unit('sun'),
      attacker = h.unit('attacker');
    sun.atkCd = attacker.atkCd = 100;
    const a = h.spawn(DUMMY_WALK, {
      route: [
        [12, 9],
        [12, 2],
      ],
    });
    const recipient = h.spawn(DUMMY_WALK, {
      route: [
        [12, 8],
        [12, 2],
      ],
    });
    const key = 'plugin:hsr-sunday:thorns';
    b.emit('hsr:trainImpact', { enemy: a, ownerId: 'p1' });
    const chance = b.rng.chance.bind(b.rng);
    b.rng.chance = (p) => p === 0.2 || chance(p);
    b.rng.pick = (values) => values[0];
    b.dealDamage({ source: attacker, target: a, amount: 10, type: 'phys', isAttack: true });
    assert.equal(a.findBuff(key).timeLeft, 6.25);
    assert.equal(
      recipient.findBuff(key)?.timeLeft,
      6.25,
      'copy retains duration instead of receiving the 25% boost again',
    );
    const hits = new Map([
      [a, []],
      [recipient, []],
    ]);
    b.on('damageApplied', (c) => {
      if (c.dmg.tags.includes('thorns')) hits.get(c.target)?.push(c.hpRemoved);
    });
    h.step(30);
    for (const target of [a, recipient]) {
      assert.equal(hits.get(target).length, 1, 'both moving enemies independently settle Thorns');
      assert.ok(hits.get(target)[0] > 0);
    }
    b.removeBuff(recipient, key);
    h.step(30);
    assert.equal(hits.get(recipient).length, 1, 'cleansing recipient stops only its Thorns');
    assert.equal(hits.get(a).length, 2, 'original tracker survives recipient cleanse');
    b.dealDamage({ source: attacker, target: a, amount: 10, type: 'phys', isAttack: true });
    assert.ok(recipient.findBuff(key));
    b.removeBuff(a, key);
    h.step(30);
    assert.equal(hits.get(a).length, 2);
    assert.equal(hits.get(recipient).length, 2, 'copy survives cleansing original enemy');
    h.step(30 * 5);
    assert.equal(recipient.findBuff(key), null);
    assert.deepEqual(b.errors, []);
  }

  // Real Silver Rail vehicles, with two distinct stand-ins completing Sunday's bond.
  const ids = ['rail_one', 'rail_two'];
  const chess = Object.fromEntries(
    ids.map((id) => [
      id,
      {
        ...testAllyRecord(),
        chessId: id,
        charId: id,
        baseId: id,
        bonds: [BOND_EXPRESS],
      },
    ]),
  );
  for (const [departure, anchorCol, expected] of [
    // Benison runs from 5s to 9s and from 12s to 16s; each vehicle checks it on its own impact.
    [1, 5, [4500, 900, 1080]],
    [5, 5, [5400, 1080, 900]],
    [5, 7, [4500, 900, 900]],
    [10, 5, [4500, 1080, 1080]],
  ]) {
    const units = [CHESS_PREFIX + 'a', ...ids].map((chessId, i) => ({
      uid: 'rail' + i,
      chessId,
      row: 10,
      col: 4 + i,
      dir: 'RIGHT',
    }));
    if (departure === 5) units.push({ uid: 'extra', chessId: CHESS_PREFIX + 'b', row: 9, col: 4, dir: 'RIGHT' });
    const h = makeBattle({
      data: new DataSource({ chess }, data),
      stage: rangedStage,
      autoFinish: false,
      players: [
        {
          playerId: 'p1',
          side: 'L',
          units,
          bonds: { [BOND_EXPRESS]: { count: 3, tier: 1, active: true, layers: 50 } },
          spaceAnchors: [{ row: 9, col: anchorCol, dir: 'RIGHT' }],
        },
      ],
    });
    h.step();
    h.b.silverRailSchedule[0].next = departure;
    const enemy = h.spawn(DUMMY_STILL, { pos: [9, 5] });
    const hits = [],
      thorns = [];
    h.b.on('damageApplied', (c) => {
      if (c.target !== enemy) return;
      if (c.dmg.tags?.includes('bond:trailblazeSilverRail')) hits.push(c.hpRemoved);
      if (c.dmg.tags?.includes('thorns')) thorns.push(c.hpRemoved);
    });
    h.runUntil(() => hits.length > 0, departure + 2);
    assert.ok(enemy.findBuff('plugin:hsr-sunday:thorns'));
    h.step(30 * 5 + 2);
    assert.deepEqual(hits, expected);
    assert.ok(
      thorns.some((d) => d > 0),
      'engine knockback counts as movement for Thorns',
    );
    assert.equal(enemy.findBuff('plugin:hsr-sunday:thorns'), null, 'carriages do not refresh Thorns');
    assert.deepEqual(h.b.errors, []);
  }
});
