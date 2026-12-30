import { give, legalTileFor, makeMatch } from '../match/harness.js';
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

import { chessRec, enemyRec, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';

const CHESS_PREFIX = 'chess_x_hsr_imbibitor_lunae_one_';
const GARRISON_ID = 'garrison_x_hsr_imbibitor_lunae_styles';
const BOND_EXPRESS = 'bond_x_currency_protocol_express_rail';

const CLOUD = 'bond_x_currency_protocol_high_cloud_quintet';
const TOKEN = 'token_x_hsr_imbibitor_lunae_terrae';
const styles = ['counter', 'combo', 'summon', 'guard'].map((s) => 'bond_x_currency_protocol_' + s);
after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted', extra = []) {
  const ids = ['currency-protocol', 'hsr-imbibitor-lunae', ...extra];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-imbibitor-lunae-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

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
test('Imbibitor Lunae composes media-free with shared bonds, translates i18n, and executes in SES sandbox Worker', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  assert.equal(sandboxSet.data.bonds[BOND_EXPRESS]?.name, '开拓银轨');

  const en = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body);
  assert.match(en.files.garrisons[GARRISON_ID].desc, /20 temporary/);
  for (const suffix of ['a', 'b']) {
    const rec = sandboxSet.data.chess[CHESS_PREFIX + suffix];
    assert.equal(rec.tier, 5);
    assert.equal(rec.stats.blockCnt, 1);
    assert.equal(rec.profession, null);
    assert.ok(rec.basicCombat);
    assert.deepEqual(rec.bonds, [BOND_EXPRESS, CLOUD]);
    assert.equal(en.files.chess[CHESS_PREFIX + suffix].name, 'Dan Heng • Imbibitor Lunae');
  }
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
    battleId: 'imbibitor-lunae-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 18,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [
          { kind: 'token', uid: 2, tokenId: TOKEN, ownerUid: 1, row: 12, col: 7 },
          { kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 12, col: 3, dir: 'RIGHT' },
        ],
        bonds: {},
      },
    ],
    routes: [{ start: [12, 10], end: [12, 2], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1007_slime', count: 1, routeIndex: 0, pos: [12, 5] }],
    enemyOverrides: { enemy_1007_slime: { stats: { maxHp: 100000, def: 0, moveSpeed: 0, atk: 0 } } },
  };
  await host.start(spec);

  const { snap } = await host.step(30);
  const row = snap.units.find((u) => Math.abs(u[1] - 3) < 0.2 && Math.abs(u[2] - 12) < 0.2);
  assert.ok(row && Math.abs(row[5] - 6) < 1e-6);
  const enemy = snap.units.find((u) => u[4] === 100000);
  assert.equal(enemy[1], 5);
  const afterCast = await host.step(435);
  const hit = afterCast.snap.units.find((u) => u[0] === enemy[0]);
  assert.equal(hit[1], 5);
  assert.ok(enemy[3] - hit[3] >= 1860);
  const token = host.battle.fieldMeta().units.find((u) => u.defId === TOKEN);
  assert.ok(token && snap.units.some((u) => u[0] === token.id && u[3] > 0));
  assert.ok(afterCast.snap.units.find((u) => u[0] === row[0])[5] < 1);
});
test('Water bolts, extra train casts, Terrae retaliation and Counter sharing', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));

  const dummy = 'enemy_imbibitor-lunae';
  const data = new DataSource(
    { enemies: { [dummy]: enemyRec({ key: dummy, hp: 200000, def: 0, res: 0, speed: 0, atk: 0 }) } },
    new DataSource(built.data),
  );
  // The tenth Lunae cast starts his cooldown and immediately earns a free cast.
  const quintet = 'bond_x_currency_protocol_high_cloud_quintet';
  const field = makeBattle({
    data,
    units: [{ kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' }],
    bonds: { [quintet]: { count: 2, active: true, tier: 1, layers: 0 } },
  });
  field.step();
  const skill = field.b.allyUnits[0].skill;
  field.spawn(dummy, { pos: [10, 7] });
  for (let i = 0; i < 10; i++) assert.ok(skill.activate('test', { extra: true }));
  const regular = [skill.cooldownUntil, skill.nextCastAt];
  assert.ok(regular.every((time) => time > field.b.time));
  skill.gainSp(skill.spCost, 'bond');
  field.b.allyUnits[0].s.flags.silence = true;
  field.step();
  field.b.allyUnits[0].s.flags.silence = false;
  field.step();
  field.step();
  assert.equal(skill.activations, 11);
  assert.deepEqual([skill.cooldownUntil, skill.nextCastAt], regular);
  assert.deepEqual(field.b.errors, []);

  // A real script-loaded Deluge uses SP_FULL but needs an enemy in range for the queued cast only.
  // Its targetless SP_FULL teammate can still consume the reward immediately.
  const targetless = chessRec({ id: 'targetless', bonds: [quintet], stats: { spRecovery: 0 } });
  const waitingField = makeBattle({
    data: new DataSource({ chess: { targetless } }, data),
    units: [
      { kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' },
      { kind: 'chess', uid: 2, chessId: 'targetless', row: 12, col: 4, dir: 'RIGHT' },
    ],
    kits: { targetless: () => ({ skill: { kind: 'instant', trigger: 'SP_FULL', spCost: 100, initSp: 0 } }) },
    bonds: { [quintet]: { count: 2, active: true, tier: 1, layers: 0 } },
  });
  waitingField.step();
  const lunae = waitingField.unit(1),
    leader = waitingField.unit(2);
  const spent = (u) => waitingField.eventsOf('fx').filter((e) => e[1] === 'quintetSpent' && e[4].id === u.id);
  for (let i = 0; i < 10; i++) assert.ok(leader.skill.activate('test', { extra: true }));
  waitingField.step(2);
  assert.equal(lunae.skill.activations, 0);
  assert.equal(spent(lunae).length, 0);
  assert.equal(leader.skill.activations, 11, 'a targetless skill still spends its reward');
  assert.equal(spent(leader).length, 1);
  waitingField.spawn(dummy, { pos: [9, 2] });
  waitingField.step(2);
  assert.equal(lunae.skill.activations, 0, 'an enemy outside the grid does not trigger Deluge');
  assert.equal(spent(lunae).length, 0);
  const victim = waitingField.spawn(dummy, { pos: [10, 7] });
  const hpBefore = victim.hp;
  waitingField.step(2);
  assert.equal(lunae.skill.activations, 1);
  assert.equal(spent(lunae).length, 1);
  assert.ok(victim.hp < hpBefore, 'the queued Deluge actually hits the entering enemy');
  waitingField.step(2);
  assert.equal(spent(lunae).length, 1, 'the stored reward is not replayed');
  assert.equal(waitingField.b._pp('p1').quintetCasts, 0);
  assert.deepEqual(waitingField.b.errors, []);

  const counter = styles[0];
  const h = makeBattle({
    data,
    units: [
      { kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT', deployBond: counter },
      { kind: 'token', uid: 2, tokenId: TOKEN, ownerUid: 1, row: 10, col: 7 },
      { kind: 'chess', uid: 3, chessId: 'chess_char_1_01_a', row: 11, col: 3, dir: 'RIGHT' },
    ],
    bonds: { [counter]: { count: 2, active: true, tier: 1, layers: 20 } },
  });
  h.step();
  const [owner, token, ally] = [1, 2, 3].map((uid) => h.b.allyUnits.find((u) => u.uid === uid));
  assert.deepEqual(h.b.errors, []);
  assert.equal(token.s.blockCnt, 5);
  assert.ok(token.profile.noAttack);
  const a = h.spawn(dummy, { pos: [10, 7] }),
    b = h.spawn(dummy, { pos: [11, 8] }),
    c = h.spawn(dummy, { pos: [9, 9] });
  h.step();
  const initial = [a.hp, b.hp, c.hp];
  assert.ok(owner.skill.activate('test', { free: true }));
  assert.deepEqual([a.hp, b.hp, c.hp], [initial[0] - 1860, initial[1] - 1860, initial[2]]);
  const sp = owner.skill.sp,
    until = owner.skill.cooldownUntil;
  h.b.emit('hsr:trainDeparture', { ownerId: 'other' });
  assert.equal(owner.skill.activations, 1);
  h.b.emit('hsr:trainDeparture', { ownerId: 'p1' });
  assert.deepEqual([owner.skill.activations, owner.skill.sp, owner.skill.cooldownUntil], [2, sp, until]);
  assert.equal(b.hp, initial[1] - 3720);
  const hurt = (target) => h.b.dealDamage({ source: a, target, type: 'true', amount: 100, canDodge: false });
  const health = [owner.hp, token.hp, ally.hp, a.hp];
  hurt(ally);
  assert.deepEqual(h.b.errors, []);
  assert.deepEqual([owner.hp, token.hp, ally.hp, a.hp], [health[0], health[1] - 40, health[2] - 60, health[3] - 124]);
  hurt(token);
  assert.equal(a.hp, health[3] - 248);
  hurt(owner);
  assert.equal(owner.hp, health[0] - 100);
  h.b.retreat(token, { permanent: true });
  hurt(ally);
  assert.equal(owner.hp, health[0] - 140);
  h.step(70);
  assert.equal(token.stats.attacks, 0);
  assert.deepEqual(h.b.errors, []);

  // An active bond alone cannot launch a train. Only a departure grants a free cast.
  for (const provider of [false, true]) {
    const rail = makeBattle({
      data,
      units: [{ kind: 'chess', uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' }],
      bonds: { [BOND_EXPRESS]: { count: 2, active: true, tier: 1, layers: 20 } },
    });
    if (provider) rail.b.every(25, () => rail.b.emit('hsr:trainDeparture', { ownerId: 'p1' }));
    rail.spawn(dummy, { pos: [10, 7] });
    rail.step(745);
    const caster = rail.b.allyUnits.find((u) => u.uid === 1);
    assert.equal(caster.skill.activations, 1);
    rail.step(10);
    assert.deepEqual(rail.b.errors, []);
    assert.equal(caster.skill.activations, provider ? 2 : 1);
    assert.ok(caster.skill.sp > 9 && caster.skill.sp < 11);
  }
});

test('Prep validates four styles and removes only the temporary layers on withdrawal', (t) => {
  const built = copyMediaFree(t);
  const h = makeMatch({ mode: 'solo', seed: 42, data: built.data, fake: true }).start();
  h.toPrep(1);
  const ps = h.ps('p_0'),
    m = h.m;
  ps.board.clear();
  ps.hand.fill(null);
  ps.temp.fill(null);
  ps.offers.length = 0;
  const piece = give(m, ps, CHESS_PREFIX + 'a');
  const [row, col] = legalTileFor(m, ps, piece.id);
  const deploy = (deployBond) => ps.move(piece.uid, { area: 'board', row, col, deployBond }, 'RIGHT');
  ps.layers = { [CLOUD]: 7 };
  assert.equal(deploy(CLOUD).error, 'BAD_TARGET');
  assert.equal(ps.find(piece.uid).area, 'hand');
  for (const style of styles) {
    assert.ok(deploy(style).ok);
    assert.equal(ps.bonds[style].count, 1);
    assert.equal(ps.bonds[style].layers, 20);
    assert.equal(ps.bonds[BOND_EXPRESS].layers, 20);
    assert.equal(ps.bonds[CLOUD].layers, 27);
    const input = ps.battleInput();
    assert.equal(input.units.find((u) => u.uid === piece.uid).deployBond, style);
    assert.equal(input.bonds[style].layers, 20);
    assert.ok(ps.hand.some((t) => t?.id === TOKEN && t.ownerUid === piece.uid));
    assert.ok(ps.move(piece.uid, { area: 'hand', idx: ps.hand.indexOf(null) }).ok);
    assert.equal(ps.bonds[style].layers, 0);
    assert.equal(ps.bonds[CLOUD].layers, 7);
    assert.equal(piece.deployBond, undefined);
  }

  assert.ok(deploy(styles[2]).ok);
  const need = ps.gd.mergeCount(piece.id);
  for (let i = 1; i < need; i++) ps.acquireChess(piece.id, { silent: true });
  ps.recompute();
  const elite = [...ps.board.values()].find((p) => p.id === CHESS_PREFIX + 'b');
  assert.ok(elite);
  assert.equal(elite.deployBond, styles[2]);
  assert.equal(ps.bonds[styles[2]].layers, 40);
  assert.equal(ps.bonds[styles[0]].count, 0);
});

test('Trailblazer and Imbibitor Lunae share one Rail departure per team', async (t) => {
  resetExtensions();
  const built = copyMediaFree(t, 'trusted', ['hsr-trailblazer']);
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  setGameData(built.data);
  t.after(() => setGameData(null));
  const dummy = 'enemy_rail';
  const data = new DataSource(
    {
      chess: { rail_ally: chessRec({ id: 'rail_ally', bonds: [BOND_EXPRESS] }) },
      enemies: { [dummy]: enemyRec({ key: dummy, hp: 200000, def: 0, res: 0, speed: 0, atk: 0 }) },
    },
    new DataSource(built.data),
  );
  for (const [anchored, energy] of [
    [false, false],
    [true, false],
    [true, true],
  ]) {
    const h = makeBattle({
      data,
      players: [
        {
          playerId: 'p1',
          side: 'L',
          units: [
            { uid: 1, chessId: CHESS_PREFIX + 'a', row: 10, col: 4, dir: 'RIGHT' },
            { uid: 2, chessId: 'chess_x_hsr_trailblazer_one_a', row: 11, col: 4, dir: 'RIGHT' },
            { uid: 3, chessId: 'rail_ally', row: 12, col: 4, dir: 'RIGHT' },
          ],
          bonds: {
            [BOND_EXPRESS]: { count: 3, active: true, tier: 1, layers: 20 },
            ...(energy && { bond_x_currency_protocol_energy: { count: 3, active: true, tier: 2, layers: 20 } }),
          },
          spaceAnchors: anchored ? [9, 10].map((row) => ({ row, col: 5, dir: 'RIGHT' })) : [],
        },
      ],
    });
    const departures = [];
    const refunds = [];
    h.b.on('spGain', ({ unit, reason }) => {
      if (unit.uid === 1 && reason === 'bond') refunds.push(unit.skill.activations);
    });
    h.b.on('hsr:trainDeparture', () => departures.push(h.b.time));
    h.spawn(dummy, { pos: [10, 7] });
    h.step(755);
    assert.deepEqual(h.b.errors, []);
    assert.equal(departures.length, anchored ? 1 : 0);
    if (anchored) assert.ok(departures[0] < 25, 'layers shorten the shared countdown');
    assert.equal(h.b.getPlayer('p1').bonds[BOND_EXPRESS].layers, anchored ? 21 : 20);
    assert.equal(h.unit(1).skill.activations, anchored ? 2 : 1);
    assert.deepEqual(refunds, energy ? [1] : [], 'only the regular cast gets an Energy refund');
  }
});
