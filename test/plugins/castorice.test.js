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
    timeLimit: 25,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [
          { kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 3, dir: 'RIGHT' },
          { kind: 'token', uid: 2, tokenId: TOKEN_ID, ownerUid: 1, row: 10, col: 4, dir: 'RIGHT' },
        ],
        bonds: {},
      },
    ],
    routes: [{ start: [9, 10], end: [9, 3], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1007_slime', count: 1, routeIndex: 0, pos: [10, 5] }],
    enemyOverrides: { enemy_1007_slime: { stats: { maxHp: 1000000, def: 0, moveSpeed: 0, atk: 0 } } },
  };
  await host.start(spec);
  const dragon = async (seconds) => (await host.step(30 * seconds)).snap.units.find((u) => u[4] === 1900);
  const placed = await dragon(1.5);
  assert.ok(placed && placed[3] < 1900, 'the placed Pollux fights and loses HP');
  assert.equal(await dragon(6), undefined, 'and falls');
  assert.ok(await dragon(14), 'the skill (initSp 9 -> spCost 29 at 20s) redeploys it');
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

async function castoriceField(t, { units, bonds } = {}) {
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
    units: [
      { uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 2, dir: 'RIGHT' },
      ...(units ?? [{ kind: 'token', uid: 2, tokenId: TOKEN_ID, ownerUid: 1, row: 10, col: 3, dir: 'RIGHT' }]),
    ],
    ...(bonds && { bonds }),
    autoFinish: false,
  });
  h.step();
  h.unit(1).atkCd = 1e6;
  return { h, cas: h.unit(1), dragon: () => h.b.allyUnits.find((u) => u.defId === TOKEN_ID && u.alive) };
}

test('Pollux breathes on four enemies, loses more HP every second and ends with six strikes', async (t) => {
  const { h, cas, dragon } = await castoriceField(t);
  const pollux = dragon();
  assert.deepEqual([pollux.s.maxHp, pollux.s.def, pollux.s.blockCnt], [1900, 125, 9]);
  const born = h.b.time;
  const lost = [];
  h.b.on('hpChanged', ({ target, delta }) => target === pollux && delta < 0 && lost.push(-delta));
  const hits = [];
  h.b.on('damageApplied', ({ source, target, dmg, hpRemoved }) => {
    if (source === pollux) hits.push({ target, hp: hpRemoved, finale: dmg.tags.includes('finale'), at: h.b.time });
  });
  for (let i = 0; i < 5; i++) h.spawn(DUMMY_STILL, { pos: [10, 4 + (i % 2)] });
  h.runUntil(() => hits.length > 0, 0.95);
  const first = hits.filter((hit) => hit.at === hits[0].at);
  assert.equal(new Set(first.map((hit) => hit.target)).size, 4);
  for (const hit of first)
    assert.ok(Math.abs(hit.hp - 1900 * 0.2 * 0.8) < 1e-6, `20% Max HP against 20 RES: ${hit.hp}`);

  assert.ok(h.runUntil(() => pollux.s.flags.invulnerable, 6));
  assert.ok(Math.abs(h.b.time - born - 4) < 0.1, 'the fourth loss is lethal');
  for (const [i, share] of [0.25, 0.275, 0.3].entries()) assert.ok(Math.abs(lost[i] - 1900 * share) < 1e-6, lost[i]);
  assert.equal(pollux.hp, 1);
  const hp = pollux.hp;
  h.b.dealDamage({ source: hits[0].target, target: pollux, type: 'true', amount: 1e6 });
  assert.equal(pollux.hp, hp, 'invulnerable during the last second');
  hits.length = 0;
  assert.ok(h.runUntil(() => !pollux.alive, 1.2));
  assert.equal(hits.length, 6);
  for (const hit of hits) {
    assert.ok(hit.finale);
    assert.ok(Math.abs(hit.hp - 1900 * 0.3 * 1.4 * 0.8) < 1e-6, 'with the damage growth of four seconds');
  }
  assert.equal(cas.skill.activations, 0);
  assert.deepEqual(h.b.errors, []);
});

test('HP changes of allies heal a living Pollux and otherwise charge Castorice', async (t) => {
  const { h, cas, dragon } = await castoriceField(t, {
    units: [
      { kind: 'token', uid: 2, tokenId: TOKEN_ID, ownerUid: 1, row: 10, col: 3, dir: 'RIGHT' },
      { uid: 3, chessId: 'chess_char_1_01_a', row: 11, col: 2, dir: 'RIGHT' },
    ],
  });
  const tank = h.unit(3);
  const change = (amount) => h.b.dealHPLose({ source: null, target: tank, amount });
  const pollux = dragon();
  const heals = [];
  h.b.on('hpChanged', ({ target, delta }) => target === pollux && delta > 0 && heals.push(delta));
  h.run(1.05);
  const sp = cas.skill.sp;
  change(120);
  h.b.heal({ source: tank, target: tank, amount: 80 });
  assert.equal(cas.skill.sp, sp);
  h.run(0.3);
  assert.equal(Math.round(heals.reduce((a, n) => a + n, 0)), 200, 'losses and heals both count');

  h.b.retreat(pollux, { permanent: true });
  assert.equal(dragon(), undefined);
  let before = cas.skill.sp;
  change(250);
  assert.ok(Math.abs(cas.skill.sp - before - 0.2) < 1e-9, '0.1 for every full 100');
  before = cas.skill.sp;
  change(50);
  assert.ok(Math.abs(cas.skill.sp - before - 0.1) < 1e-9, 'the rest is kept');
  assert.deepEqual(h.b.errors, []);
});

test('the skill redeploys a fallen Pollux, attacks two enemies and ends when Pollux falls', async (t) => {
  const { h, cas, dragon } = await castoriceField(t);
  const old = dragon();
  const enemies = [0, 1, 2].map(() => h.spawn(DUMMY_STILL, { pos: [10, 4] }));
  h.run(1.5);
  assert.ok(old.hp < 1900);
  cas.skill.gainSp(29, 'talent');
  h.step(2);
  assert.ok(cas.skill.active);
  assert.ok(dragon() === old && old.hp < 1900, 'a living Pollux stays as it is');
  assert.ok(h.runUntil(() => !old.alive, 8));
  assert.equal(cas.skill.active, false);

  h.run(9);
  cas.skill.gainSp(29, 'talent');
  h.step(2);
  assert.ok(cas.skill.active);
  const fresh = dragon();
  assert.ok(fresh && fresh !== old);
  assert.deepEqual([fresh.tileR, fresh.tileC, fresh.hp], [10, 3, 1900], 'a fresh one on the prep tile');
  const struck = new Set();
  h.b.on('damageApplied', ({ source, target }) => source === cas && struck.add(target));
  cas.atkCd = 0;
  h.run(0.8);
  assert.equal(struck.size, 2);
  cas.atkCd = 1e6;
  assert.ok(h.runUntil(() => !fresh.alive, 8));
  assert.equal(cas.skill.active, false);
  assert.ok(cas.skill.cooldownUntil - h.b.time > 8.9);

  h.run(9);
  cas.skill.gainSp(29, 'talent');
  h.step(2);
  assert.ok(dragon());
  h.b.kill(cas, enemies[0]);
  assert.equal(dragon(), undefined, 'Pollux leaves with Castorice');

  // Never placed in prep: no Pollux, and the skill still adds the second target.
  const bare = await castoriceField(t, { units: [] });
  assert.equal(bare.dragon(), undefined);
  for (let i = 0; i < 3; i++) bare.h.spawn(DUMMY_STILL, { pos: [10, 3] });
  bare.cas.skill.gainSp(29, 'talent');
  bare.h.step(2);
  assert.ok(bare.cas.skill.active);
  const both = new Set();
  bare.h.b.on('damageApplied', ({ source, target }) => source === bare.cas && both.add(target));
  bare.cas.atkCd = 0;
  bare.h.run(0.8);
  assert.equal(both.size, 2);
  assert.equal(bare.dragon(), undefined);
  assert.ok(bare.cas.skill.active);
  for (const field of [h, bare.h]) assert.deepEqual(field.b.errors, []);
});

test('Summon counts Pollux once, by its breath and not by periodic damage', async (t) => {
  const { h, dragon } = await castoriceField(t, {
    units: [{ kind: 'token', uid: 2, tokenId: TOKEN_ID, ownerUid: 1, row: 10, col: 3, dir: 'RIGHT' }],
    bonds: { [BOND_SUMMON]: { active: true, tier: 2, count: 3, layers: 0 } },
  });
  const pollux = dragon();
  const enemy = h.spawn(DUMMY_STILL, { pos: [10, 4] });
  assert.equal(h.b.forceAttack(pollux, [enemy]), true);
  assert.deepEqual(enemy.mem.summonCount, [1, 6]);
  h.b.forceAttack(pollux, [enemy]);
  assert.deepEqual(enemy.mem.summonCount, [1, 6]);
  const other = h.spawn(DUMMY_STILL, { pos: [10, 9] });
  const deal = (extra) =>
    h.b.dealDamage({ source: pollux, target: other, type: 'arts', amount: 10, attackType: 'BUFF', ...extra });
  deal({ isSkill: true, tags: ['dot'] });
  deal({ isAttack: true });
  assert.equal(other.mem.summonCount, undefined);
  assert.deepEqual(h.b.errors, []);
});
