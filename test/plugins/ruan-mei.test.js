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
import { enemyRec, flatStage, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { UF } from '../../shared/constants.js';

const PLUGIN_ID = 'hsr-ruan-mei';
const CHESS_PREFIX = 'chess_x_hsr_ruan_mei_one_';
const GARRISON_ID = 'garrison_x_hsr_ruan_mei_break_aura';
const BOND_STELLAR = 'bond_x_currency_protocol_stellar_travelers';
const BOND_BREAK = 'bond_x_currency_protocol_break';
const DUMMY_ARMORED = 'enemy_rm_armored';
const ALLY_TEST = 'chess_rm_ally_test';

after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-ruan-mei-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  for (const id of ['currency-protocol', PLUGIN_ID]) {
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
  const built = buildContentSet({ registry, ids: ['currency-protocol', PLUGIN_ID] });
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

function makeRuanMeiData(baseData) {
  return new DataSource(
    {
      chess: {
        [ALLY_TEST]: {
          chessId: ALLY_TEST,
          charId: 'char_rm_ally_test',
          name: '测试友军',
          profession: 'SNIPER',
          subProfessionId: 'fastshot',
          position: 'RANGED',
          dmgType: 'phys',
          attackKind: 'ranged',
          projectile: 'arrow',
          canHitFly: true,
          stats: { maxHp: 2000, atk: 400, def: 100, res: 0, aspd: 100, bat: 1.0, cost: 10, blockCnt: 1 },
          rangeGrid: [
            [0, 0],
            [0, 1],
            [0, 2],
            [0, 3],
          ],
          skill: {
            skillId: 'sk_rm_ally_test',
            name: '测试技能',
            skillType: 'MANUAL',
            spType: 'INCREASE_WHEN_ATTACK',
            spCost: 50,
            initSp: 0,
            duration: 5,
          },
        },
      },
      enemies: {
        [DUMMY_ARMORED]: enemyRec({ key: DUMMY_ARMORED, hp: 200000, def: 400, res: 40, speed: 0, atk: 0 }),
      },
    },
    baseData,
  );
}

test('Ruan Mei composes media-free, translates i18n, pins Spine 4.1 lock, and runs in SES sandbox', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  assert.equal(sandboxSet.data.bonds[BOND_STELLAR]?.name, '星间旅人');
  assert.equal(sandboxSet.data.bonds[BOND_BREAK]?.name, '击破');

  const enOverlay = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  assert.match(enOverlay.files.garrisons[GARRISON_ID]?.desc, /\+12 ASPD and \+12% damage dealt/);

  for (const suffix of ['a', 'b']) {
    const rec = sandboxSet.data.chess[CHESS_PREFIX + suffix];
    assert.equal(rec.tier, 4);
    assert.equal(rec.position, 'RANGED');
    assert.equal(rec.profession, null);
    assert.ok(rec.basicCombat);
    assert.equal(rec.stats.blockCnt, 1);
    assert.equal(rec.rangeGrid.length, 12);
    assert.deepEqual(rec.bonds, [BOND_STELLAR, BOND_BREAK]);
    assert.deepEqual(rec.garrisonIds, [GARRISON_ID]);
    assert.equal(enOverlay.files.chess[CHESS_PREFIX + suffix]?.name, 'Ruan Mei');
  }

  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/hsr-ruan-mei/plugin.lock.json'), 'utf8'));
  const skelMeta = lock.spine?.['assets/spine/ruan-mei/ruan-mei.skel'];
  assert.ok(skelMeta, 'ruan-mei.skel metadata present in plugin.lock.json');
  assert.deepEqual(skelMeta.hits?.Attack, [0.28]);
  assert.ok(skelMeta.bounds?.height >= 350 && skelMeta.bounds?.height <= 500);

  const loaded = await loadContentSet(sandboxSet.cs, { fetch: makeFetch(sandboxSet), retryDelays: [] });
  assert.equal(loaded.canSim, true);
  assert.equal(loaded.scripts.length, 1);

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
    battleId: 'rm-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 15,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [{ kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 2, dir: 'RIGHT' }],
        bonds: {},
      },
    ],
    routes: [{ start: [9, 10], end: [9, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 }],
  };
  await host.start(spec);
  // initSp=14 -> reaches 26 SP at t=12s in SES sandbox!
  const { snap } = await host.step(30 * 13);
  const rmRow = snap.units.find((row) => Math.abs(row[1] - 2) < 0.2 && Math.abs(row[2] - 10) < 0.2);
  assert.ok(rmRow && (rmRow[7] & UF.SKILL) !== 0, 'Ruan Mei skill activates at 13s in SES sandbox');
});

test('Ruan Mei provides teamwide strongest-wins ASPD/dmg aura, slow, PEN field, Thanatoplum burst, and 6s cooldown', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));

  const data = makeRuanMeiData(new DataSource(built.data));
  const rangedStage = flatStage({
    rows: {
      9: '##ErrrrrrrSrrrrrrrS##',
      10: '##hhhhhhhrfrrrrrrrf##',
      11: '##hhhhhrrrfrrrrrrrf##',
      12: '##rrrrrrrrSrrrrrrrS##',
    },
  });

  const h = makeBattle({
    data,
    stage: rangedStage,
    units: [
      { uid: 'rmA', chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' },
      { uid: 'rmB', chessId: CHESS_PREFIX + 'b', row: 11, col: 4, dir: 'RIGHT' },
      { uid: 'allyIn', chessId: ALLY_TEST, row: 10, col: 5, dir: 'RIGHT' }, // in Ruan Mei's range
      { uid: 'allyFar', chessId: ALLY_TEST, row: 10, col: 8, dir: 'RIGHT' }, // outside range, still gets global aura
    ],
  });
  h.step();
  const rmA = h.unit('rmA');
  const rmB = h.unit('rmB');
  const allyIn = h.unit('allyIn');
  const allyFar = h.unit('allyFar');
  const enemy = h.spawn(DUMMY_ARMORED, { pos: [9, 6] }); // inside rmA range (dCol=+2, dRow=-1)

  // Global aura: strongest-source-wins +12 ASPD & +12% dmgDealtMul even with 2 copies deployed.
  assert.equal(allyIn.s.aspd, 112);
  assert.equal(allyFar.s.aspd, 112);
  assert.ok(Math.abs(allyIn.s.dmgDealtMul - 1.12) < 1e-9);
  assert.ok(Math.abs(allyFar.s.dmgDealtMul - 1.12) < 1e-9);

  // Killing one Ruan Mei preserves the global aura via rmA; killing rmA removes it cleanly.
  h.b.kill(rmB, null);
  assert.equal(allyFar.s.aspd, 112);

  // Basic attack inflicts 1.5s Slow (moveMul: 0.7).
  h.b.forceAttack(rmA, [enemy]);
  h.step(15);
  const slow = enemy.findBuff('plugin:hsr-ruan-mei:basic-slow');
  assert.ok(slow && Math.abs(slow.mods.moveMul - 0.7) < 1e-9, 'basic attack applies 1.5s Slow');
  h.step(40);
  assert.equal(enemy.findBuff('plugin:hsr-ruan-mei:basic-slow'), null, 'basic slow expires after 1.5s');

  // Skill activates at SP = 26 -> grants 25% DEF & RES ignore ONLY in range; triggers Thanatoplum Rebloom once per enemy per cast.
  const bursts = [];
  h.b.on('damageApplied', (c) => {
    if (c.target === enemy && c.dmg?.tags?.includes('thanatoplum')) bursts.push(c.hpRemoved);
  });
  rmA.skill.gainSp(26, 'talent');
  h.step(2);
  assert.equal(rmA.skill.active, true);
  assert.ok(Math.abs(allyIn.s.defIgnorePct - 0.25) < 1e-9);
  assert.ok(Math.abs(allyIn.s.resIgnorePct - 0.25) < 1e-9);
  assert.equal(allyFar.s.defIgnorePct, 0, 'ally outside field gets no DEF ignore');

  // Attacking enemy triggers Thanatoplum Rebloom once.
  h.b.forceAttack(allyIn, [enemy]);
  h.step(15);
  assert.equal(bursts.length, 1, 'Thanatoplum Rebloom triggers once on first hit in field');
  const bloom = enemy.findBuff('plugin:hsr-ruan-mei:thanatoplum');
  assert.ok(bloom && Math.abs(bloom.mods.moveMul - 0.65) < 1e-9 && Math.abs(bloom.mods.dmgTakenMul - 1.2) < 1e-9);

  // Second attack inside same cast must not re-trigger Thanatoplum Rebloom.
  h.b.forceAttack(allyIn, [enemy]);
  h.step(15);
  assert.equal(bursts.length, 1, 'Thanatoplum Rebloom triggers only once per enemy per cast');

  // Skill ends after 10s, removing PEN aura; 6s endCooldown enforced.
  h.runUntil(() => !rmA.skill.active, 11);
  assert.equal(allyIn.s.defIgnorePct, 0, 'PEN aura clears on skill end');
  rmA.skill.gainSp(26, 'talent');
  h.step(30 * 5); // 5s < 6s endCooldown
  assert.equal(rmA.skill.active, false, 'endCooldown blocks recast before 6s');
  h.step(35); // > 6s
  assert.equal(rmA.skill.active, true, 'skill recasts once 6s endCooldown expires');

  // Killing last Ruan Mei removes both field PEN and global aura.
  h.b.kill(rmA, null);
  assert.equal(allyIn.s.defIgnorePct, 0);
  assert.equal(allyIn.s.aspd, 100);
  assert.equal(allyFar.s.aspd, 100);
  assert.deepEqual(h.b.errors, []);
});
