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
import { enemyRec, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const PLUGIN_ID = 'hsr-castorice';
const CHESS_PREFIX = 'chess_x_hsr_castorice_one_';
const TOKEN_ID = 'token_x_hsr_castorice_pollux';
const GARRISON_SELF = 'garrison_x_hsr_castorice_gain_self';
const GARRISON_TOP = 'garrison_x_hsr_castorice_gain_top';
const BOND_RESTAURANT = 'bond_x_currency_protocol_grand_restaurant';
const BOND_SUMMON = 'bond_x_currency_protocol_summon';
const BOND_ENERGY = 'bond_x_currency_protocol_energy';
const DUMMY_STILL = 'enemy_cas_still';
const QUIET = { warn() {}, error() {}, info() {} };

after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted', ...others) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-castorice-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  const ids = ['currency-protocol', PLUGIN_ID, ...others];
  for (const id of ids) {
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
  const built = buildContentSet({ registry, ids });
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

function makeCastoriceData(baseData) {
  return new DataSource(
    {
      enemies: {
        [DUMMY_STILL]: enemyRec({ key: DUMMY_STILL, hp: 500000, def: 0, res: 20, speed: 0, atk: 0 }),
      },
    },
    baseData,
  );
}

test('Castorice composes media-free with Pollux, translates i18n, pins Spine 3.8 locks, and runs in SES sandbox', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  assert.equal(sandboxSet.data.bonds[BOND_RESTAURANT]?.name, '黄金大饭店');
  assert.equal(sandboxSet.data.bonds[BOND_SUMMON]?.name, '召唤');
  assert.equal(sandboxSet.data.tokens[TOKEN_ID]?.name, '死龙·玻吕刻斯');

  const enOverlay = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  assert.equal(enOverlay.files.tokens[TOKEN_ID]?.name, 'Dead Dragon: Pollux');
  assert.match(enOverlay.files.garrisons[GARRISON_SELF]?.desc, /Own bonds gain \+3 layers/);
  assert.match(enOverlay.files.garrisons[GARRISON_TOP]?.desc, /highest-layer active bond gains \+3 layers/);

  for (const suffix of ['a', 'b']) {
    const rec = sandboxSet.data.chess[CHESS_PREFIX + suffix];
    assert.equal(rec.tier, 3);
    assert.equal(rec.position, 'MELEE');
    assert.equal(rec.profession, null);
    assert.ok(rec.basicCombat);
    assert.equal(rec.stats.blockCnt, 2);
    assert.deepEqual(rec.bonds, [BOND_RESTAURANT, BOND_SUMMON]);
    assert.deepEqual(
      rec.garrisonIds,
      [GARRISON_SELF, GARRISON_TOP].map((id) => (suffix === 'b' ? id + '_elite' : id)),
    );
    assert.equal(enOverlay.files.chess[CHESS_PREFIX + suffix]?.name, 'Castorice');
  }

  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/hsr-castorice/plugin.lock.json'), 'utf8'));
  const casMeta = lock.spine?.['assets/spine/castorice/castorice.skel'];
  const polMeta = lock.spine?.['assets/spine/pollux/pollux.skel'];
  assert.ok(casMeta && polMeta, 'both castorice.skel and pollux.skel metadata present in plugin.lock.json');
  assert.deepEqual(casMeta.hits?.Attack, [0.28]);
  assert.deepEqual(polMeta.hits?.Attack, [0.28]);
  assert.ok(casMeta.bounds?.height >= 350 && casMeta.bounds?.height <= 500);
  assert.ok(polMeta.bounds?.height >= 260 && polMeta.bounds?.height <= 460);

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
    battleId: 'cas-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 13,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [{ kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 3, dir: 'RIGHT' }],
        bonds: {},
      },
    ],
    routes: [{ start: [9, 10], end: [9, 3], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 }],
  };
  await host.start(spec);
  // initSp=10 -> spCost=20 at t=10s summons Pollux in SES sandbox!
  const { snap } = await host.step(30 * 11);
  const polluxRow = snap.units.find((u) => u[4] === 3600);
  assert.ok(polluxRow, 'Castorice skill summons Pollux onto adjacent open melee tile in SES sandbox');
});

test('Castorice dual SERVER_GAIN traits add +3 to own bonds and +3 to highest active bond', (t) => {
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

  ps.layers = { [BOND_ENERGY]: 10 };
  ps.bondCountBonus = { [BOND_ENERGY]: 10 };
  ps.recompute();
  assert.equal(ps.bonds[BOND_ENERGY].active, true);

  const piece = give(h.m, ps, CHESS_PREFIX + 'a', 'hand');
  h.m.dispatcher.triggerGarrisons(ps, piece, 'SERVER_GAIN');
  assert.equal(ps.layers[BOND_RESTAURANT], 3, '黄金大饭店 gains +3 layers');
  assert.equal(ps.layers[BOND_SUMMON], 3, '召唤 gains +3 layers');
  assert.equal(ps.layers[BOND_ENERGY], 13, 'highest active bond gains +3 layers');
});

test('Mydei repeats the complete Castorice acquisition trait in order in either form', (t) => {
  const built = copyMediaFree(t, 'trusted', 'hsr-mydei', 'hsr-hyacine');
  for (const [mydeiForm, form, manual, restaurant = true] of [
    ['a', 'a', false, false],
    ['a', 'a', false],
    ['b', 'b', false],
    ['b', 'b', true],
  ]) {
    const reg = createRegistry({ log: QUIET });
    const h = makeMatch({ mode: 'solo', seed: 42, data: built.data, registry: reg, fake: true }).start().toPrep(1);
    t.after(() => h.m.dispose());
    const ps = h.ps('p_0');
    for (const p of [...ps.board.values(), ...ps.hand.filter(Boolean)]) if (p.kind === 'chess') ps.returnCopies(p);
    ps.board.clear();
    ps.hand.fill(null);
    ps.temp.fill(null);
    ps.offers.length = 0;
    const amount = form === 'a' ? 3 : 6;
    const energy = amount + 2;
    ps.layers = { [BOND_RESTAURANT]: 1, [BOND_ENERGY]: energy };
    ps.bondCountBonus = { [BOND_RESTAURANT]: restaurant ? 10 : 0, [BOND_ENERGY]: 10 };
    ps.recompute();
    assert.ok(ps.bonds[BOND_ENERGY].active);
    assert.equal(!!ps.bonds[BOND_RESTAURANT]?.active, restaurant);

    const mydei = ps.acquireChess('chess_x_hsr_mydei_one_' + mydeiForm, { fromPool: false });
    assert.ok(mydei);
    const trait = built.data.garrisons['garrison_x_hsr_mydei_' + (mydeiForm === 'a' ? 'normal' : 'elite')];
    assert.equal(trait.bb.count, 1);
    assert.equal(ps.counters['mydei:pending'], restaurant ? 2 : 1);

    // Force a nested single-effect acquisition during the first native garrison.
    // It must neither steal nor share the compound trait's reserved repeat.
    let nestedPending = null;
    if (!manual && form === 'a') {
      const original = reg.get('garrison:SERVER_ADD_BOND');
      for (const slot of ps.shop.slots.slice(0, 3)) slot.sold = true;
      reg.garrison('SERVER_ADD_BOND', {
        run(ctx, ev) {
          original.run(ctx, ev);
          if (ctx.source.garrisonId === GARRISON_SELF && nestedPending === null) {
            nestedPending = ps.counters['mydei:pending'];
            ps.acquireChess('chess_x_hsr_hyacine_one_a', { fromPool: false });
          }
        },
      });
    }

    if (manual) {
      const cas = give(h.m, ps, CHESS_PREFIX + form, 'hand');
      assert.equal(h.m.dispatcher.triggerGarrisons(ps, cas, 'SERVER_GAIN'), 2);
    } else assert.ok(ps.acquireChess(CHESS_PREFIX + form, { fromPool: false }));
    const remaining = restaurant && form !== 'a' ? 1 : 0;
    assert.equal(ps.counters['mydei:pending'], remaining);
    // Complete passes (base, optional Restaurant, Mydei): Energy stays ahead of Restaurant. Self, self, top, top incorrectly picks Restaurant.
    const first = restaurant ? 3 : 2;
    assert.equal(ps.layers[BOND_RESTAURANT], 1 + first * amount);
    assert.equal(ps.layers[BOND_SUMMON], first * amount);
    assert.equal(ps.layers[BOND_ENERGY], energy + first * amount);
    if (!manual && form === 'a') {
      assert.equal(nestedPending, restaurant ? 1 : 0);
      assert.equal(
        ps.gardens.bond_x_currency_protocol_chimera_garden.overlays.filter(Boolean).length,
        restaurant ? 3 : 1,
      );
    }
    assert.ok(ps.acquireChess(CHESS_PREFIX + form, { fromPool: false }));
    const total = (restaurant ? 5 : 3) + remaining;
    assert.equal(ps.counters['mydei:pending'], 0);
    assert.equal(ps.layers[BOND_RESTAURANT], 1 + total * amount);
    assert.equal(ps.layers[BOND_SUMMON], total * amount);
    assert.equal(ps.layers[BOND_ENERGY], energy + total * amount);
  }
});

test('Castorice accumulates Newbud on ally HP loss, drains non-lethally to summon Pollux, heals/bursts/retreats cleanly', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));

  const data = makeCastoriceData(new DataSource(built.data));
  const h = makeBattle({
    data,
    units: [
      { uid: 'cas', chessId: CHESS_PREFIX + 'a', row: 10, col: 2, dir: 'RIGHT' },
      { uid: 'tank', chessId: 'chess_char_1_01_a', row: 10, col: 4, dir: 'RIGHT' },
    ],
  });
  h.step();
  const cas = h.unit('cas');
  const tank = h.unit('tank');
  const e1 = h.spawn(DUMMY_STILL, { pos: [10, 3] });

  // Ally HP loss raises Newbud and restores 0.5 SP.
  const spBefore = cas.skill.sp;
  h.b.dealHPLose({ source: null, credit: null, target: tank, amount: Math.round(tank.s.maxHp * 0.25), type: 'true' });
  assert.equal(cas.mem.castorice.stacks.count, 10);
  assert.ok(Math.abs(cas.skill.sp - (spBefore + 0.5)) < 1e-6);

  // Set tank near 1 HP to verify non-lethal drain.
  tank.hp = 1;
  cas.skill.gainSp(20, 'talent');
  h.step(3);
  assert.equal(tank.alive && tank.hp === 1, true, '15% HP drain never kills an ally at 1 HP');
  const pollux = cas.mem.castorice.pollux;
  assert.ok(pollux && pollux.alive && pollux.defId === TOKEN_ID, 'Pollux summoned on open melee tile');
  assert.ok(e1.hp < e1.s.maxHp, 'Pollux Nether Breath deals AoE Arts damage on summon');

  // Recasting while Pollux is injured heals Pollux to full HP.
  pollux.hp = 500;
  tank.hp = 1000;
  h.step(30 * 6); // pass 6s endCooldown
  cas.skill.gainSp(20, 'talent');
  h.step(3);
  assert.equal(pollux.hp, pollux.s.maxHp, 'Recast restores Pollux to full Max HP');
  assert.ok(tank.hp < 1000, 'Skill drains 15% current HP from living allied operators');

  // Killing Pollux triggers radius-2 deathburst and heals nearby allies.
  const enemyHpBefore = e1.hp;
  const tankHpBefore = tank.hp;
  h.b.kill(pollux, null);
  assert.ok(e1.hp < enemyHpBefore, 'Pollux defeat deals deathburst Arts damage to nearby enemies');
  assert.ok(tank.hp > tankHpBefore, 'Pollux defeat heals nearby friendly units');

  // Summon Pollux once more and defeat Castorice -> Pollux retreats cleanly without errors.
  h.step(30 * 6);
  cas.skill.gainSp(20, 'talent');
  h.step(3);
  const pollux2 = cas.mem.castorice.pollux;
  assert.ok(pollux2?.alive);
  h.b.kill(cas, null);
  assert.equal(pollux2.alive, false, 'Pollux retreats when Castorice dies');
  assert.deepEqual(h.b.errors, []);
});

test('Summon counts Pollux direct Nether Breath immediately and does not recount the first basic hit', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));
  const h = makeBattle({
    data: makeCastoriceData(new DataSource(built.data)),
    units: [{ uid: 'cas', chessId: CHESS_PREFIX + 'a', row: 10, col: 2, dir: 'RIGHT' }],
    bonds: { [BOND_SUMMON]: { active: true, tier: 2, count: 3, layers: 0 } },
    autoFinish: false,
  });
  h.step();
  const cas = h.unit('cas');
  cas.atkCd = 100; // Isolate Pollux: Castorice must not add her own basic hit.
  const enemy = h.spawn(DUMMY_STILL, { pos: [10, 3] });
  const hits = [];
  let countAtBreath, countAtFirstBasic;
  h.b.on(
    'damageApplied',
    ({ source, target, dmg }) => {
      if (source?.defId !== TOKEN_ID || target !== enemy) return;
      hits.push(dmg);
      if (dmg.tags?.includes('breath')) countAtBreath = target.mem.summonCount?.slice();
      if (dmg.isAttack && countAtFirstBasic == null) countAtFirstBasic = target.mem.summonCount?.slice();
    },
    { priority: -100 },
  );
  cas.skill.gainSp(20, 'talent');
  h.step(3);
  const pollux = cas.mem.castorice.pollux;
  assert.ok(pollux?.alive);
  assert.ok(hits[0]?.isSkill && hits[0].attackType === 'BUFF' && hits[0].tags?.includes('breath'));
  assert.deepEqual(countAtBreath, [1, 6], 'count updates during the Nether Breath damage event itself');
  assert.deepEqual(enemy.mem.summonCount, [1, 6]);
  if (!hits.some((dmg) => dmg.isAttack)) assert.equal(h.b.forceAttack(pollux, [enemy]), true);
  assert.ok(hits.some((dmg) => dmg.isAttack));
  assert.deepEqual(countAtFirstBasic, [1, 6], 'the first basic hit does not add Pollux twice');
  assert.deepEqual(enemy.mem.summonCount, [1, 6]);
  const other = h.spawn(DUMMY_STILL, { pos: [10, 4] });
  h.b.dealDamage({
    source: pollux,
    target: other,
    type: 'arts',
    amount: 10,
    attackType: 'BUFF',
    isSkill: true,
    tags: ['dot'],
  });
  assert.equal(other.mem.summonCount, undefined, 'periodic skill damage cannot add a count');
  h.b.dealDamage({ source: pollux, target: other, type: 'arts', amount: 10, attackType: 'BUFF', isAttack: true });
  assert.equal(other.mem.summonCount, undefined, 'generic BUFF damage cannot add a count');
  assert.deepEqual(h.b.errors, []);
});
