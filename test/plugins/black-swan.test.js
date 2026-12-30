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

const PLUGIN_ID = 'hsr-black-swan';
const CHESS_PREFIX = 'chess_x_hsr_black_swan_one_';
const GARRISON_ID = 'garrison_x_hsr_black_swan_gain_layers';
const BOND_DOT = 'bond_x_currency_protocol_damage_over_time';
const BOND_DREAMWEAVE = 'bond_x_currency_protocol_dreamweave';
const DUMMY_STILL = 'enemy_bs_still';
const QUIET = { warn() {}, error() {}, info() {} };

after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-black-swan-ci-'));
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

function makeBlackSwanData(baseData) {
  return new DataSource(
    {
      enemies: {
        [DUMMY_STILL]: enemyRec({ key: DUMMY_STILL, hp: 200000, def: 0, res: 20, speed: 0, atk: 0 }),
      },
    },
    baseData,
  );
}

test('Black Swan composes media-free, translates i18n, pins Spine lock, and runs in SES sandbox', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  assert.equal(sandboxSet.data.bonds[BOND_DOT]?.name, '持续伤害');
  assert.equal(sandboxSet.data.bonds[BOND_DREAMWEAVE]?.name, '梦境交织');

  const enOverlay = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  assert.match(enOverlay.files.garrisons[GARRISON_ID]?.desc, /Own bonds gain \+2 layers/);

  for (const suffix of ['a', 'b']) {
    const rec = sandboxSet.data.chess[CHESS_PREFIX + suffix];
    assert.equal(rec.tier, 1);
    assert.equal(rec.position, 'RANGED');
    assert.equal(rec.profession, null);
    assert.ok(rec.basicCombat);
    assert.equal(rec.stats.blockCnt, 1);
    assert.equal(rec.rangeGrid.length, 10);
    assert.deepEqual(rec.bonds, [BOND_DOT, BOND_DREAMWEAVE]);
    assert.deepEqual(rec.garrisonIds, [GARRISON_ID + (suffix === 'b' ? '_elite' : '')]);
    assert.equal(enOverlay.files.chess[CHESS_PREFIX + suffix]?.name, 'Black Swan');
    assert.equal(enOverlay.files.chess[CHESS_PREFIX + suffix]?.skill?.name, "Bliss of Otherworld's Embrace");
  }

  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/hsr-black-swan/plugin.lock.json'), 'utf8'));
  const skelMeta = lock.spine?.['assets/spine/black-swan/black-swan.skel'];
  assert.ok(skelMeta, 'black-swan.skel metadata present in plugin.lock.json');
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
    battleId: 'bs-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 14,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [{ kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 3, dir: 'RIGHT' }],
        bonds: {},
      },
    ],
    routes: [{ start: [9, 6], end: [9, 4], motion: 'WALK' }],
    spawns: [
      { time: 0, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 },
      { time: 9.5, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 },
    ],
  };
  await host.start(spec);
  const { snap: atStart } = await host.step(30);
  const bsStart = atStart.units.find((row) => Math.abs(row[1] - 3) < 0.2 && Math.abs(row[2] - 10) < 0.2);
  assert.ok(bsStart, 'Black Swan deployed at (row 10, col 3) in SES sandbox');
  assert.ok(Math.abs(bsStart[5] - 15) < 1e-6, `initSp=14 -> 15 SP after 1s, got ${bsStart[5]}`);

  const { ev, snap: afterSkill } = await host.step(30 * 11);
  const skillEv = ev.find((e) => Array.isArray(e) && e[0] === 'skill' && e[1] === bsStart[0]);
  const bsAfter = afterSkill.units.find((row) => row[0] === bsStart[0]);
  assert.ok(
    skillEv || (bsAfter && bsAfter[5] < 10),
    `Black Swan casts skill in SES sandbox once SP reaches 24 (sp=${bsAfter?.[5]})`,
  );
});

test('Black Swan gain trait adds +2 layers to her own bonds on acquisition (even unactivated)', (t) => {
  const built = copyMediaFree(t, 'trusted');
  const reg = createRegistry({ log: QUIET });
  const h = makeMatch({ mode: 'solo', seed: 42, data: built.data, registry: reg, fake: true }).start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  for (const p of [...ps.board.values(), ...ps.hand.filter(Boolean)]) if (p.kind === 'chess') ps.returnCopies(p);
  ps.board.clear();
  ps.hand.fill(null);
  ps.temp.fill(null);
  ps.offers.length = 0;
  ps.layers = {};

  const piece = give(h.m, ps, CHESS_PREFIX + 'a', 'hand');
  h.m.dispatcher.triggerGarrisons(ps, piece, 'SERVER_GAIN');
  assert.equal(ps.layers[BOND_DOT] || 0, 2, '持续伤害 gains +2 layers on acquisition');
  assert.equal(ps.layers[BOND_DREAMWEAVE] || 0, 2, '梦境交织 gains +2 layers on acquisition');
});

test('Black Swan basic attack applies 3s 20% Vulnerability and skill deals 5s 100% ATK Arts DoT with 6s endCooldown', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));

  const data = makeBlackSwanData(new DataSource(built.data));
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
    units: [{ uid: 'bs', chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' }],
  });
  h.step();
  const bs = h.unit('bs');
  const eIn = h.spawn(DUMMY_STILL, { pos: [9, 6] }); // dCol=+2, dRow=-1 (in range)
  const eOut = h.spawn(DUMMY_STILL, { pos: [12, 6] }); // dRow=+2 (out of range)
  let casts = 0;
  h.b.on('skillStart', ({ unit }) => {
    if (unit === bs) casts += 1;
  });
  const dotHits = [],
    impacts = [];
  h.b.on('damageApplied', (c) => {
    if (c.dmg?.tags?.includes('arcanaImpact')) impacts.push([c.target.id, c.hpRemoved]);
    if (c.target === eIn && c.dmg?.tags?.includes('arcana')) dotHits.push(c.hpRemoved);
  });

  // Basic attack applies 3s 20% Vulnerability; pause auto-attacks briefly so the 3s expiry is observable.
  bs.base.bat = 10;
  bs.markDirty();
  h.b.forceAttack(bs, [eIn]);
  h.step(15);
  const vuln = eIn.findBuff('plugin:hsr-black-swan:vuln');
  assert.ok(vuln, 'basic attack inflicts Vulnerability buff');
  assert.ok(Math.abs(vuln.mods.dmgTakenMul - 1.2) < 1e-9);
  h.step(95); // > 3s -> Vulnerability expires
  assert.equal(eIn.findBuff('plugin:hsr-black-swan:vuln'), null, 'Vulnerability expires after 3s');
  bs.base.bat = 1.6;
  bs.markDirty();

  // Skill activates at SP = 24, deals 5 ticks of 100% ATK Arts DoT to enemies in range only.
  bs.skill.gainSp(24, 'talent');
  h.step(5);
  assert.equal(casts, 1);
  assert.deepEqual(impacts, [[eIn.id, 288]]);
  assert.ok(eIn.findBuff('plugin:hsr-black-swan:arcana'), 'in-range enemy receives Arcana DoT marker');
  assert.equal(eOut.findBuff('plugin:hsr-black-swan:arcana'), null, 'out-of-range enemy does not receive Arcana');

  const outHpBefore = eOut.hp;
  h.step(30 * 5 + 5);
  assert.equal(dotHits.length, 5, 'Arcana DoT settles 5 times across 5 seconds');
  const expectedPerSec = 360 * 1.0 * 0.8; // 288 Arts damage vs 20 RES
  for (const dmg of dotHits) {
    assert.ok(Math.abs(dmg - expectedPerSec) < 2, `expected ~${expectedPerSec} Arts DoT, got ${dmg}`);
  }
  assert.equal(eOut.hp, outHpBefore, 'out-of-range enemy takes 0 DoT damage');

  // 6s post-skill cooldown (endCooldown: 6): immediate full SP cannot re-cast until 6s pass.
  bs.skill.gainSp(24, 'talent');
  h.step(10); // ~5.5s elapsed since cast
  assert.equal(casts, 1, 'endCooldown blocks recast before 6s have elapsed');
  h.step(20); // >6s elapsed
  assert.equal(casts, 2, 'skill recasts once 6s endCooldown expires');
  assert.deepEqual(h.b.errors, []);
});
