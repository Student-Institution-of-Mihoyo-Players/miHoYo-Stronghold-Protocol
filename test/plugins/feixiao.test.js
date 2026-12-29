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
import { enemyRec, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const PLUGIN_ID = 'hsr-feixiao';
const CHESS_PREFIX = 'chess_x_hsr_feixiao_one_';
const GARRISON_ID = 'garrison_x_hsr_feixiao_equip_bat';
const BOND_FOLLOW = 'bond_x_currency_protocol_follow_up';
const BOND_XIANZHOU = 'bond_x_currency_protocol_xianzhou_fleet';
const DUMMY_STILL = 'enemy_fx_still';

after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-feixiao-ci-'));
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

function makeFeixiaoData(baseData) {
  return new DataSource(
    {
      enemies: {
        [DUMMY_STILL]: enemyRec({ key: DUMMY_STILL, hp: 500000, def: 0, res: 0, speed: 0, atk: 0 }),
      },
    },
    baseData,
  );
}

test('Feixiao composes media-free, translates i18n, pins Spine lock, and runs in SES sandbox', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  assert.equal(sandboxSet.data.bonds[BOND_FOLLOW]?.name, '追击');
  assert.equal(sandboxSet.data.bonds[BOND_XIANZHOU]?.name, '仙舟舰队');

  const enOverlay = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  assert.match(enOverlay.files.garrisons[GARRISON_ID]?.desc, /attack interval by 20%/);

  for (const suffix of ['a', 'b']) {
    const rec = sandboxSet.data.chess[CHESS_PREFIX + suffix];
    assert.equal(rec.tier, 3);
    assert.equal(rec.position, 'MELEE');
    assert.equal(rec.profession, null);
    assert.ok(rec.basicCombat);
    assert.equal(rec.stats.blockCnt, 2);
    assert.equal(rec.rangeGrid.length, 10);
    assert.deepEqual(rec.bonds, [BOND_FOLLOW, BOND_XIANZHOU]);
    assert.deepEqual(rec.garrisonIds, [GARRISON_ID + (suffix === 'b' ? '_elite' : '')]);
    assert.equal(enOverlay.files.chess[CHESS_PREFIX + suffix]?.name, 'Feixiao');
    assert.equal(enOverlay.files.chess[CHESS_PREFIX + suffix]?.skill?.name, 'Terrasplit');
  }

  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/hsr-feixiao/plugin.lock.json'), 'utf8'));
  const skelMeta = lock.spine?.['assets/spine/feixiao/feixiao.skel'];
  assert.ok(skelMeta, 'feixiao.skel metadata present in plugin.lock.json');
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
    battleId: 'fx-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 10,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [{ kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' }],
        bonds: {},
      },
    ],
    routes: [{ start: [9, 6], end: [9, 5], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 }],
  };
  await host.start(spec);
  const { snap: atStart } = await host.step(30);
  const fxUnit = atStart.units.find((row) => Math.abs(row[1] - 4) < 0.2 && Math.abs(row[2] - 10) < 0.2);
  assert.ok(fxUnit, 'Feixiao deployed at (row 10, col 4) in SES sandbox');
  assert.ok(fxUnit[5] >= 26, `attack-recovery SP starts at 26+ (got ${fxUnit[5]})`);
});

test('Feixiao equipment interval trait, Flying Aureus talent, and Terrasplit ammo skill work in trusted combat', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));

  const data = makeFeixiaoData(new DataSource(built.data));

  // 1) Equipment trait: 0 items -> 1.3s interval; 2 items -> -40% interval (0.78s).
  {
    const h = makeBattle({
      data,
      units: [
        { uid: 'elite', chessId: CHESS_PREFIX + 'b', row: 9, col: 3, dir: 'RIGHT', items: ['item_1'] },
        { uid: 'fx0', chessId: CHESS_PREFIX + 'a', row: 10, col: 3, dir: 'RIGHT' },
        { uid: 'fx2', chessId: CHESS_PREFIX + 'a', row: 11, col: 3, dir: 'RIGHT', items: ['item_1', 'item_2'] },
      ],
    });
    h.step();
    const elite = h.unit('elite');
    assert.ok(Math.abs(elite.s.interval - elite.base.bat * 0.7) < 1e-6);
    const fx0 = h.unit('fx0');
    const fx2 = h.unit('fx2');
    assert.ok(Math.abs(fx0.s.interval - 1.3) < 1e-6, `0 items interval 1.3s (got ${fx0.s.interval})`);
    assert.ok(Math.abs(fx2.s.interval - 1.3 * 0.6) < 1e-6, `2 items interval 0.78s (got ${fx2.s.interval})`);
    assert.deepEqual(h.b.errors, []);
  }

  // 2) Talent【飞黄】& Skill【凿破大荒】: in-range non-true dmg gives +0.5 SP & +1 stack; true/out-of-range ignored.
  {
    const h = makeBattle({
      data,
      units: [
        { uid: 'fx', chessId: CHESS_PREFIX + 'a', row: 10, col: 3, dir: 'RIGHT' },
        { uid: 'helper', chessId: 'chess_char_1_01_a', row: 10, col: 2, dir: 'RIGHT' },
      ],
    });
    h.step();
    const fx = h.unit('fx');
    const helper = h.unit('helper');
    const eIn = h.spawn(DUMMY_STILL, { pos: [10, 5] }); // dCol = +2 (in range)
    const eOut = h.spawn(DUMMY_STILL, { pos: [10, 8] }); // dCol = +5 (out of range)

    const sp0 = fx.skill.sp;
    assert.deepEqual(h.b.snapshot().traitStacks, [[fx.id, 'feihuang', 0, 999]]);

    // True damage inside range -> 0 SP, 0 stacks.
    h.b.dealDamage({ source: helper, target: eIn, amount: 100, type: 'true' });
    assert.equal(fx.skill.sp, sp0, 'True damage does not grant SP');
    assert.equal(fx.mem.feixiao.stacks.count, 0, 'True damage does not grant Flying Aureus');

    // Non-true damage outside range -> 0 SP, 0 stacks.
    h.b.dealDamage({ source: helper, target: eOut, amount: 100, type: 'arts', calculation: 'precomputed' });
    assert.equal(fx.skill.sp, sp0, 'Out-of-range damage does not grant SP');
    assert.equal(fx.mem.feixiao.stacks.count, 0, 'Out-of-range damage does not grant stacks');

    // 10 hits of Arts damage inside range -> +5 SP and 10 Flying Aureus stacks.
    for (let i = 0; i < 10; i++) {
      h.b.dealDamage({ source: helper, target: eIn, amount: 100, type: 'arts', calculation: 'precomputed' });
    }
    assert.ok(Math.abs(fx.skill.sp - (sp0 + 5)) < 1e-6, '10 non-true in-range hits restore 5 SP');
    assert.equal(fx.mem.feixiao.stacks.count, 10, '10 Flying Aureus stacks accumulated');
    assert.deepEqual(h.b.snapshot().traitStacks, [[fx.id, 'feihuang', 10, 999]]);

    // Fill remaining SP cleanly to trigger Terrasplit (init 26 + 5 = 31; add 35 -> 66).
    let casts = 0;
    h.b.on('skillStart', ({ unit }) => {
      if (unit === fx) casts += 1;
    });
    fx.skill.gainSp(35, 'talent');
    h.b.forceAttack(fx, [eIn]);
    const stacksBeforeActivate = fx.mem.feixiao.stacks.count;
    h.step(5);
    assert.equal(casts, 1, 'Terrasplit activated');
    const ampBuff = fx.findBuff('plugin:hsr-feixiao:terrasplit-amp');
    const consumed = ampBuff?.data?.consumed;
    assert.equal(consumed, stacksBeforeActivate, 'Terrasplit consumed all Flying Aureus stacks on activation');
    assert.ok(fx.mem.feixiao.stacks.count <= 2, 'Only hits after activation accumulate fresh Flying Aureus stacks');

    // Record empowered damage vs base damage (100% + 2% * consumed).
    const hitAmounts = [];
    h.b.on('damageApplied', (c) => {
      if (c.source === fx && c.target === eIn) hitAmounts.push(c.hpRemoved);
    });
    for (let i = 0; i < 5; i++) {
      h.b.forceAttack(fx, [eIn]);
      h.step(2);
    }
    assert.equal(fx.skill.active, false, 'Terrasplit ends after all 6 ammo strikes');
    // Note first attack fired on activation step + 5 attacks above = 6 empowered hits; next attack returns to base ATK (590).
    h.b.forceAttack(fx, [eIn]);
    h.step(2);
    const empowered = hitAmounts[0];
    const postSkill = hitAmounts[hitAmounts.length - 1];
    // No Lord distance penalty, including on Terrasplit's empowered attacks.
    const expectedEmpowered = 590 * (2 + 0.02 * consumed);
    const expectedPost = 590;
    assert.ok(
      Math.abs(empowered - expectedEmpowered) < 2,
      `Empowered strike expected ~${expectedEmpowered} (${2 + 0.02 * consumed}x), got ${empowered}`,
    );
    assert.ok(
      Math.abs(postSkill - expectedPost) < 2,
      `Post-ammo strike returns to base ${expectedPost}, got ${postSkill}`,
    );

    // 6s endCooldown enforced after Terrasplit ends.
    fx.skill.gainSp(66, 'talent');
    h.step(30 * 4); // 4s elapsed (< 6s)
    h.b.forceAttack(fx, [eIn]);
    h.step(2);
    assert.equal(casts, 1, 'endCooldown prevents recast before 6s have elapsed');
    h.step(70); // > 6s elapsed
    h.b.forceAttack(fx, [eIn]);
    h.step(2);
    assert.equal(casts, 2, 'skill recasts once 6s endCooldown expires');
    assert.deepEqual(h.b.errors, []);
  }
});
