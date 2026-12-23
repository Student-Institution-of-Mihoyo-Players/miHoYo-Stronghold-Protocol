import { matchesRole } from '../../public/js/ui/combatLabels.js';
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
import { data as clientData } from '../../public/js/data.js';
import { WorkerSimHost } from '../../public/js/battle/simHost.js';
import { indexPieces } from '../../public/js/ui/gameLogic.js';
import { resolveDetail, TokenDetail } from '../../public/js/ui/detailPanel.js';
import { enemyRec, makeBattle } from '../helpers/battleHarness.js';
import { WORKER_LOAD_MS } from '../helpers/simHostFixture.js';
import { makeMatch, give, giveItem } from '../match/harness.js';
import { boardTargets, canPlace, placementContext } from '../../public/js/ui/gameLogic/placement.js';

const chess = 'chess_x_hsr_aglaea_one_';
const tokenId = 'token_x_hsr_aglaea_garmentmaker';
const textOf = (v) => {
  if (v == null || typeof v === 'boolean') return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(textOf).join('');
  if (typeof v === 'object' && typeof v.type === 'function' && ['Section', 'Stat', 'LiveTag'].includes(v.type.name))
    return textOf(v.type(v.props));
  return typeof v === 'object' ? textOf(v.props?.children) : '';
};
const garmentmaker = (ownerUid, row, col, uid) => ({ kind: 'token', tokenId, ownerUid, row, col, uid });
const dummy = 'enemy_thread_dummy';
const garden = 'bond_x_currency_protocol_chimera_garden';
const combo = 'bond_x_currency_protocol_combo';
const bond = (layers, active = true) => ({ layers, active, tier: active ? 1 : 0 });

after(() => resetExtensions());

function copyMediaFree(t, scriptMode = 'trusted') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-aglaea-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, 'plugins');
  fs.mkdirSync(pluginsDir, { recursive: true });
  const pins = {};

  for (const id of ['currency-protocol', 'hsr-aglaea']) {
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
  const built = buildContentSet({ registry, ids: ['currency-protocol', 'hsr-aglaea'] });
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

function arena(baseData, second = false, bonds = {}) {
  const units = [{ uid: 'normal', chessId: chess + 'a', row: 10, col: 5 }, garmentmaker('normal', 10, 6)];
  if (second) units.push(garmentmaker('elite', 11, 6), { uid: 'elite', chessId: chess + 'b', row: 11, col: 5 });
  const data = new DataSource(
    {
      enemies: { [dummy]: enemyRec({ key: dummy, hp: 200000, def: 0, res: 20, speed: 0, atk: 0 }) },
    },
    baseData,
  );
  const h = makeBattle({ data, units, bonds });
  h.step();
  return h;
}

test('Aglaea plugin composes media-free, translates stack labels, and executes in sandbox Worker', async (t) => {
  const sandboxSet = copyMediaFree(t, 'sandbox');
  const enOverlay = JSON.parse(contentSetFiles(sandboxSet).get('i18n/en.json').body.toString('utf8'));
  for (const suffix of ['a', 'b']) {
    const record = sandboxSet.data.chess[chess + suffix];
    assert.ok(matchesRole(record, { attack: 'melee', damage: 'phys' }));
    assert.ok(!matchesRole(record, { prof: 'WARRIOR' }));
    assert.equal(record.subProfessionId, null);
    const [traitId] = record.garrisonIds;
    const rate = suffix === 'a' ? 0.01 : 0.02;
    assert.equal(sandboxSet.data.garrisons[traitId].bb.sp_recovery_per_sec, rate);
    assert.ok(enOverlay.files.garrisons[traitId].desc.includes(String(rate)));
    assert.match(record.trait.desc, /衣匠/);
    assert.equal(
      enOverlay.files.chess[chess + suffix]?.trait?.stacks?.['garmentmaker-speed'],
      'Garmentmaker ASPD: {count} stacks',
    );
  }
  const loaded = await loadContentSet(sandboxSet.cs, { fetch: makeFetch(sandboxSet), retryDelays: [] });
  assert.equal(loaded.canSim, true);
  assert.equal(loaded.scripts.length, 1);
  clientData.setContent({ id: sandboxSet.cs, values: loaded.values, langs: [] });
  t.after(() => clientData.setContent(null));
  const bench = { uid: 2, kind: 'token', id: tokenId, ownerUid: 1 };
  const aglaea = { uid: 1, kind: 'chess', id: chess + 'b', row: 9, col: 5 };
  for (const priv of [{ board: [aglaea], hand: [bench] }, { board: [aglaea, { ...bench, row: 10, col: 6 }] }]) {
    const detail = resolveDetail({ kind: 'piece', uid: bench.uid }, indexPieces(priv));
    assert.equal(detail?.type, 'token');
    assert.equal(detail.token.tokenId, tokenId);
    assert.equal(detail.ownerId, aglaea.id);
  }
  const detail = resolveDetail(
    {
      kind: 'unit',
      unit: { id: 3, uid: 2, ownerId: 'p1', kind: 'token', side: 'ally', defId: tokenId },
    },
    indexPieces({ board: [aglaea], hand: [bench] }),
  );
  assert.equal(detail?.token.tokenId, tokenId);
  assert.equal(detail.ownerId, aglaea.id);
  assert.equal(enOverlay.files.tokens[tokenId].name, 'Garmentmaker');
  // the summon card's talent section: the combat numbers, on either owner's variant
  const token = sandboxSet.data.tokens[tokenId];
  assert.equal(token.desc, '只能部署在阿格莱雅周围八格的地面。不会阻挡敌人；随主人退场。');
  for (const suffix of ['a', 'b']) {
    const ownerId = chess + suffix;
    const zhTalents = token.variants[ownerId].talents.map((t) => `${t.name} ${t.desc}`).join(' ');
    assert.match(zhTalents, /可以攻击空中的单位。每次攻击造成100%攻击力的伤害。/);
    assert.match(zhTalents, /攻速\+40/);
    assert.match(zhTalents, /另一方攻击力50%的真实伤害/);
    const card = textOf(TokenDetail({ token, piece: { kind: 'token', id: tokenId, ownerUid: 1 }, ownerId }));
    assert.match(card, /织金/);
    assert.match(card, /合击/);
    assert.match(card, /100%/);
    assert.match(card, /\+40/);
    assert.match(card, /50%/);
    const enTalents = enOverlay.files.tokens[tokenId].variants[ownerId].talents
      .map((t) => `${t.name} ${t.desc}`)
      .join(' ');
    assert.match(enTalents, /100% of its own ATK/);
    assert.match(enTalents, /\+40 ASPD/);
    assert.match(enTalents, /50% of the other’s ATK/);
  }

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
    seed: 1,
    kind: 'normal',
    fieldId: 'n:p1',
    battleId: 'aglaea-sandbox',
    stageId: 'act1autochess_m01',
    rect: { r0: 9, r1: 12, c0: 0, c1: 10 },
    timeLimit: 8,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [garmentmaker(1, 10, 4, 2), { kind: 'chess', uid: 1, chessId: chess + 'a', row: 9, col: 5 }],
        bonds: { [garden]: bond(100) },
      },
    ],
    routes: [{ start: [9, 8], end: [9, 0], motion: 'WALK' }],
    spawns: [{ time: 0, enemyKey: 'enemy_1001_bigbo', count: 1, routeIndex: 0 }],
  };
  await host.start(spec);
  const { snap } = await host.step(30);
  const sprites = host.battle.fieldMeta().units.filter((u) => u.defId === tokenId);
  assert.deepEqual(
    sprites.map(({ uid, x, y }) => [uid, x, y]),
    [[2, 4, 10]],
  );
  assert.equal(snap.traitStacks?.length, 1);
  assert.deepEqual(snap.traitStacks[0].slice(1), ['garmentmaker-speed', 0, Number.MAX_SAFE_INTEGER]);
  const owner = snap.units.find((row) => row[0] === snap.traitStacks[0][0]);
  assert.equal(owner[5], 14, '12 initial SP plus one attack at 1.1s interval and one SP from bonds');
  assert.ok(snap.units.some((row) => row[0] === sprites[0].id && row[3] > 0));
});

test('Aglaea and Garmentmaker mechanics run in CI without local media', async (t) => {
  const built = copyMediaFree(t, 'trusted');
  installOfficialBounds(built.bounds);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  const data = new DataSource(built.data);

  setGameData(built.data);
  t.after(() => setGameData(null));
  await t.test('partner True hits consume a True-only shield without another attack', () => {
    const fight = arena(data),
      owner = fight.unit('normal'),
      sprite = owner.mem.aglaea.sprite,
      enemy = fight.spawn(dummy, { pos: [10, 6] });
    fight.step();
    for (const [attacker, partner] of [
      [owner, sprite],
      [sprite, owner],
    ]) {
      const hp = enemy.hp;
      fight.b.addBuff(enemy, { key: 'test:true-shield', shield: 500, shieldType: 'true', refresh: 'replace' });
      fight.b.forceAttack(attacker, [enemy]);
      assert.ok(Math.abs(hp - enemy.hp - attacker.s.atk) < 1e-8);
      assert.equal(enemy.findBuff('test:true-shield').shield, 500 - partner.s.atk * 0.5);
    }
    const hp = enemy.hp;
    fight.b.addBuff(enemy, { key: 'test:true-shield', shield: 500, shieldType: 'true', refresh: 'replace' });
    assert.ok(owner.skill.activate('test', { free: true }));
    assert.ok(Math.abs(hp - enemy.hp - owner.s.atk - sprite.s.atk) < 1e-8);
    assert.equal(enemy.findBuff('test:true-shield').shield, 500 - sprite.s.atk * 0.5);
    assert.deepEqual(fight.b.errors, []);
  });
  await t.test('the Originium aura scales only the attack-recovery bonus for both forms', () => {
    const fight = makeBattle({
      data,
      stageId: 'act1autochess_m04',
      units: [
        { uid: 'normal', chessId: chess + 'a', row: 10, col: 5 },
        { uid: 'elite', chessId: chess + 'b', row: 10, col: 7 },
      ],
      bonds: { [garden]: bond(10) },
      autoFinish: false,
    });
    fight.step();
    const copies = [fight.unit('normal'), fight.unit('elite')];
    for (const u of copies) u.atkCd = 100;
    const chimera = fight.spawn('enemy_1425_lrcmra', { pos: [10, 6] });
    fight.b.applyStatus(chimera, 'stun', { duration: 60 });
    fight.run(0.5);
    for (const u of copies) assert.ok(u.findBuff('ab:originium'), 'real aura debuff is active: ' + u.uid);
    const sp = copies.map((u) => u.skill.sp);
    fight.run(0.6);
    for (const [i, u] of copies.entries()) {
      assert.ok(Math.abs(u.skill.sp - sp[i] - 0.02 * (i + 1)) < 1e-8);
    }
    assert.deepEqual(fight.b.errors, []);
  });
  const h = arena(data, true, { [garden]: bond(3), [combo]: bond(2), yanShip: bond(50) });
  const normal = h.unit('normal'),
    elite = h.unit('elite'),
    g = normal.mem.aglaea.sprite;
  const copies = [normal, elite];
  copies.forEach((u, i) => assert.ok(Math.abs(u.s.spRecovery - 0.05 * (i + 1)) < 1e-8));
  assert.equal(h.b.addLayers('p1', garden, 2), 2);
  h.step(2);
  copies.forEach((u, i) => assert.ok(Math.abs(u.s.spRecovery - 0.07 * (i + 1)) < 1e-8));
  const initialSp = copies.map((u) => u.skill.sp);
  h.step(30);
  copies.forEach((u, i) => assert.ok(Math.abs(u.skill.sp - initialSp[i] - 0.07 * (i + 1)) < 1e-8));
  h.b.addBuff(normal, { key: 'test:noSp', flags: { noSp: true } });
  const held = normal.skill.sp;
  h.step(3);
  assert.equal(normal.skill.sp, held);
  h.b.removeBuff(normal, 'test:noSp');
  const other = makeBattle({
    data,
    players: [
      {
        playerId: 'p1',
        seat: 0,
        units: [{ kind: 'chess', uid: 1, chessId: chess + 'a', row: 10, col: 5 }],
        bonds: { [garden]: bond(5, false) },
      },
      {
        playerId: 'p2',
        seat: 1,
        units: [{ kind: 'chess', uid: 2, chessId: chess + 'b', row: 11, col: 4 }],
        bonds: { [garden]: bond(998) },
      },
    ],
  });
  assert.equal(other.b.addLayers('p2', garden, 5), 1);
  other.step(2);
  assert.ok(
    Math.abs(other.unit(chess + 'b').s.spRecovery - 999 * 0.02) < 1e-8,
    'gain is clamped before computing recovery',
  );
  assert.equal(other.unit(chess + 'a').s.spRecovery, 0, 'inactive layers and another player’s gains are excluded');
  assert.ok(g?.alive && g.kind === 'token');
  assert.deepEqual([g.tileR, g.tileC, g.base.blockCnt, g.base.maxHp, g.base.def], [10, 6, 0, 1500, 200]);
  assert.equal(elite.mem.aglaea.sprite.ownerUnit, elite);
  assert.equal(elite.mem.aglaea.sprite.base.maxHp, 1800);
  assert.equal(normal.def.raw.trait.stacks['garmentmaker-speed'], '衣匠攻速：{count} 层');
  assert.equal(elite.base.atk, 350);

  const e = h.spawn(dummy, { pos: [10, 6] });
  h.runUntil(() => g.stats.attacks > 0 && normal.stats.attacks > 0, 3);

  assert.equal(g.profile.canHitFly, true);
  assert.ok(g.s.flags.untargetable);
  const team = arena(data, false, { [combo]: { active: true, tier: 2, count: 3, layers: 80 } });
  const caster = team.unit('normal'),
    companion = caster.mem.aglaea.sprite;
  team.spawn(dummy, { pos: [10, 6] });
  team.step();
  team.b.rng = () => 0.55;
  assert.ok(caster.skill.activate('manual', { free: true }));
  team.step(5);
  assert.equal(caster.skill.activations, 2);
  for (const member of [caster, companion]) assert.ok(Math.abs(member.s.atk - member.base.atk * 1.08) < 0.01);

  assert.equal(normal.skill.spType, 'attack');
  for (const [attacker, partner] of [
    [normal, g],
    [g, normal],
  ]) {
    const hp = e.hp;
    h.b.drainEvents();
    h.b.forceAttack(attacker, [e]);
    assert.equal(JSON.stringify(h.b.drainEvents()).includes('plugin:hsr-aglaea:thrust'), attacker === normal);
    assert.ok(Math.abs(hp - e.hp - attacker.s.atk - partner.s.atk * 0.5) < 1);
  }
  h.b.players[0].bonds[combo].layers = 80;
  h.b.rng = () => 0.55;
  normal.skill.gainSp(35);
  const hp = e.hp;
  assert.ok(normal.skill.activate('manual'));
  assert.equal(hp - e.hp, normal.s.atk + 1.5 * g.s.atk);
  assert.equal(g.s.aspd, 140);
  h.step(5);
  assert.equal(normal.skill.activations, 2);
  assert.equal(g.s.aspd, 180);
  assert.equal(normal.s.aspd, 100);
  assert.equal(elite.mem.aglaea.sprite.s.aspd, 100);
  assert.ok(normal.skill.sp < 2);
  assert.ok(!normal.skill.activate('manual', { free: true }));
  h.b.players[0].bonds[combo].layers = 2;
  h.step(2);
  h.b.retreat(g, { permanent: true });
  h.b.retreat(normal);
  assert.ok(h.b.redeploy(normal, { free: true }));
  assert.ok(Math.abs(normal.s.spRecovery - 0.07) < 1e-8, 'redeploy keeps the settled rate exactly once');
  const re = normal.mem.aglaea.sprite;
  assert.ok(re?.alive);
  h.b.retreat(re, { permanent: true });
  h.spawn(dummy, { pos: [9, 6] });
  normal.skill.gainSp(35);
  h.runUntil(() => normal.mem.aglaea.sprite?.alive, 4);
  assert.ok(normal.mem.aglaea.sprite?.alive, 'resummons on the original tile');
  assert.deepEqual(h.b.errors, []);
});

test('prep grants exactly one Garmentmaker with all eight tiles occupied and honors the selected diagonal', async (t) => {
  const built = copyMediaFree(t);
  await loadScripts(built.scripts, {
    hashInput: built.index,
    sdkUrl: pathToFileURL(path.join(ROOT, 'shared/plugins/sdk.js')).href,
  });
  const h = makeMatch({ mode: 'solo', seed: 11, data: built.data, rules: built.rules }).start().toPrep(1);
  t.after(() => h.m.dispose());
  const ps = h.ps('p_0');
  ps.board.clear();
  ps.hand.fill(null);
  ps.temp.fill(null);
  ps.recompute();
  const board = (row, col) => ({ area: 'board', row, col });
  const move = (uid, to, dir) => h.m.handle('p_0', { t: 'g.move', uid, to, ...(dir ? { dir } : {}) });
  const owner = give(h.m, ps, chess + 'b');
  assert.deepEqual(move(owner.uid, board(10, 5)), { ok: true });
  const handTokens = () => [...ps.hand, ...ps.temp].filter((p) => p?.id === tokenId);
  const [piece] = handTokens();
  assert.equal(piece.ownerUid, owner.uid);
  assert.equal(ps.board.size, 1, 'even open ground does not auto-place the piece');

  // Mark all surrounding tiles unavailable, including the diagonals.
  const neighbors = [...ps.summonRange(piece)];
  assert.equal(neighbors.length, 8);
  ps.commandMarks = neighbors.map((key) => {
    const [row, col] = key.split(',').map(Number);
    return { id: h.m.nextUid(), row, col, enemyId: 'enemy_9038_achest', round: h.m.round };
  });
  const context = () =>
    placementContext({
      priv: ps.privateView(),
      stage: h.m.stage,
      editable: true,
      getChess: (id) => ps.gd.chess(id),
      getToken: (id) => ps.gd.token(id),
    });
  ps.grantTokensFor(owner);
  assert.deepEqual(handTokens(), [piece]);
  assert.deepEqual(boardTargets(context(), piece.uid).legal, []);
  assert.equal(move(piece.uid, board(11, 4)).error, 'BAD_TILE');
  const noSprite = makeBattle({ data: new DataSource(built.data), players: [ps.battleInput()] });
  noSprite.step();
  assert.ok(!noSprite.unit(chess + 'b').skill.activate('test', { free: true }));
  assert.ok(!noSprite.allies().some((u) => u.defId === tokenId));

  ps.commandMarks = ps.commandMarks.filter(({ row, col }) => row !== 11 || col !== 4);
  assert.deepEqual(boardTargets(context(), piece.uid).legal, [[11, 4]]);
  assert.equal(canPlace(context(), piece.uid, board(10, 3)).code, 'BAD_TILE');
  assert.equal(move(piece.uid, board(10, 3)).error, 'BAD_TILE');
  assert.deepEqual(move(piece.uid, board(11, 4), 'UP'), { ok: true });
  const fight = makeBattle({ data: new DataSource(built.data), players: [ps.battleInput()] });
  fight.step();
  const [sprite] = fight.allies().filter((u) => u.defId === tokenId);
  assert.deepEqual([sprite.tileR, sprite.tileC, sprite.dir, sprite.ownerUnit.uid], [11, 4, 'UP', owner.uid]);
  assert.deepEqual(fight.b.errors, []);
  assert.deepEqual(move(owner.uid, board(10, 3)), { ok: true });
  assert.equal(handTokens().length, 1, 'moving the owner returns its sprite to the hand');
  assert.deepEqual(move(owner.uid, { area: 'hand', idx: ps.hand.findIndex((p) => !p) }), { ok: true });
  assert.deepEqual(handTokens(), [], 'withdrawing the owner removes its sprite from the bench');
  assert.deepEqual(move(owner.uid, board(10, 3)), { ok: true });
  ps.removeTokensOf(owner.uid);
  const equipment = Object.values(built.data.items).filter((item) => item.itemType === 'EQUIP' && !item.isGolden);
  for (const [idx, p] of ps.hand.entries()) if (!p) giveItem(h.m, ps, equipment[idx].id, 'hand', idx);
  assert.ok(ps.hand.every(Boolean));
  ps.grantTokensFor(owner);
  assert.equal(ps.temp.find((p) => p?.id === tokenId)?.ownerUid, owner.uid, 'a full bench queues Garmentmaker');
  h.invariants();
});
