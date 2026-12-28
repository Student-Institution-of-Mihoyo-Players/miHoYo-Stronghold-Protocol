import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../server/data.js';
import { buildContentSet } from '../../server/plugins/contentSet.js';
import { makeBattle, enemyRec } from '../helpers/battleHarness.js';
import { fixture } from '../helpers/contentFixtures.js';
import { DataSource } from '../../server/sim/simdata.js';
import { PlayerPieces } from '../../server/match/player/pieces.js';
import { makeMatch, give } from '../match/harness.js';

const id = 'chess_x_hsr_evernight_test_evernight_a';
const tokenId = 'token_x_hsr_evernight_test_jellyfish_cluster';

test('prep placement puts the deployable in front and falls back to hand if blocked', () => {
  const owner = { kind: 'chess', id, uid: 'owner', dir: 'RIGHT' };
  const board = new Map([['10,5', owner]]),
    hand = [];
  const ps = {
    board,
    hand,
    temp: [],
    gd: { chess: () => ({}), token: () => ({ autoPlaceFront: true }), placeableTokens: () => [{ tokenId, count: 1 }] },
    fieldsStandIn: () => false,
    loadoutFor: () => null,
    _tokenCountOf: () => 0,
    newPiece: (_kind, token, options) => ({ kind: 'token', id: token, ...options }),
    _legal: (_piece, row, col) => row === 10 && col >= 6,
    stow: (piece) => hand.push(piece),
  };
  PlayerPieces.prototype.grantTokensFor.call(ps, owner);
  assert.equal(board.get('10,6')?.id, tokenId);
  board.set('10,6', { kind: 'chess' });
  PlayerPieces.prototype.grantTokensFor.call(ps, owner);
  assert.equal(hand[0]?.id, tokenId, 'occupied front tile leaves the piece in hand');
});

function composedSet(t) {
  const f = fixture(t);
  // CI checks out plugin definitions without the separately distributed media ZIP.
  // Compose the actual gameplay records in a media-free fixture so these battle tests
  // do not depend on ignored local art; plugin packaging checks validate the media.
  for (const pluginId of ['currency-protocol', 'hsr-evernight-test']) {
    const root = path.join(ROOT, 'plugins', pluginId);
    const { assets: _assets, ...manifest } = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
    manifest.permissions = manifest.permissions.filter((permission) => permission !== 'assets.add');
    const files = [...(manifest.data ?? []), ...(manifest.operators ?? []), ...Object.values(manifest.i18n ?? {})];
    f.put(
      pluginId,
      manifest,
      Object.fromEntries(files.map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')])),
    );
    assert.equal(fs.existsSync(path.join(f.dir, 'plugins', pluginId, 'assets')), false);
  }
  const set = buildContentSet({ registry: f.registry, ids: ['currency-protocol', 'hsr-evernight-test'] });
  assert.deepEqual(set.problems, []);
  return set;
}

function composedData(t) {
  return new DataSource(composedSet(t).data);
}

test('currency protocol permits replacing Evernight but rejects a second deployed copy', (t) => {
  const set = composedSet(t);
  const h = makeMatch({ mode: 'solo', data: set.data, rules: set.rules }).start().toPrep(1);
  const { m } = h;
  const ps = h.ps('p_0');
  try {
    ps.board.clear();
    ps.hand.fill(null);
    ps.temp.fill(null);
    ps.recompute();
    const normal = give(m, ps, id);
    const elite = give(m, ps, 'chess_x_hsr_evernight_test_evernight_b');
    assert.deepEqual(ps.move(normal.uid, { area: 'board', row: 9, col: 3 }), { ok: true });
    assert.deepEqual(ps.move(elite.uid, { area: 'board', row: 9, col: 4 }), { error: 'DUPLICATE_DEPLOYMENT' });
    assert.equal(ps.board.get('9,3').uid, normal.uid);
    assert.deepEqual(ps.move(elite.uid, { area: 'board', row: 9, col: 3 }), { ok: true });
    assert.equal(ps.board.get('9,3').uid, elite.uid);
  } finally {
    m.dispose();
  }
});

test('merging Evernight replaces the deployed normal form under the deployment rule', (t) => {
  const set = composedSet(t);
  const h = makeMatch({ mode: 'solo', data: set.data, rules: set.rules }).start().toPrep(1);
  const { m } = h;
  const ps = h.ps('p_0');
  try {
    ps.board.clear();
    ps.hand.fill(null);
    ps.temp.fill(null);
    ps.recompute();
    const normal = ps.acquireChess(id, { fromPool: false });
    assert.deepEqual(ps.move(normal.uid, { area: 'board', row: 9, col: 3 }), { ok: true });
    ps.acquireChess(id, { fromPool: false });
    const elite = ps.acquireChess(id, { fromPool: false });
    assert.equal(elite.id, 'chess_x_hsr_evernight_test_evernight_b');
    assert.equal(ps.board.get('9,3').uid, elite.uid);
  } finally {
    m.dispose();
  }
});

test('Evernight uses a preplaced nonblocking Long Night', (t) => {
  const h = makeBattle({
    data: composedData(t),
    units: [
      { uid: 'evernight', chessId: id, row: 10, col: 5 },
      { kind: 'token', tokenId, ownerUid: 'evernight', row: 10, col: 6 },
    ],
  });
  h.step();
  const owner = h.unit('evernight');
  assert.equal(owner.def.attackKind, 'melee');
  assert.equal(owner.def.projectile, 'none');
  const clusters = h.allies().filter((u) => u.defId === tokenId);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].ownerUnit, owner);
  assert.equal(clusters[0].def.raw.kind, 'summon', 'placeable jellyfish remains eligible for a future Summon bond');
  assert.equal(clusters[0].s.blockCnt, 0);
  assert.equal(clusters[0].base.respawnTime, 10);
  assert.notDeepEqual([clusters[0].tileR, clusters[0].tileC], [owner.tileR, owner.tileC]);
  h.b.emit('deploy', { unit: owner });
  assert.equal(h.allies().filter((u) => u.defId === tokenId && u.alive).length, 1);
  h.b.kill(clusters[0]);
  h.run(9.8);
  assert.equal(clusters[0].alive, false);
  h.run(0.4);
  assert.equal(clusters[0].alive, true, 'the deployable returns after its 10-second timer');
});

test('skill banks time only for its own Long Night', (t) => {
  const h = makeBattle({
    data: composedData(t),
    units: [
      { uid: 'evernight-a', chessId: id, row: 10, col: 5 },
      { uid: 'evernight-b', chessId: id, row: 10, col: 8 },
      { kind: 'token', tokenId, ownerUid: 'evernight-a', row: 10, col: 6 },
      { kind: 'token', tokenId, ownerUid: 'evernight-b', row: 10, col: 9 },
    ],
  });
  h.step();
  const a = h.unit('evernight-a'),
    b = h.unit('evernight-b');
  const own = h.allies().find((u) => u.defId === tokenId && u.ownerUnit === a);
  const other = h.allies().find((u) => u.defId === tokenId && u.ownerUnit === b);
  assert.ok(own && other);
  a.skill.activate('test', { free: true });
  h.b.kill(own);
  h.b.kill(other);
  h.run(0.4);
  assert.ok(own.alive);
  assert.ok(!other.alive);
  h.b.kill(own);
  h.run(1);
  assert.ok(!own.alive);
  assert.deepEqual(h.b.errors, []);
});

test('Long Night detonates on contact', (t) => {
  const data = new DataSource(
    {
      enemies: {
        enemy_evernight_probe: enemyRec({ key: 'enemy_evernight_probe', hp: 10000, def: 0, atk: 0, speed: 0 }),
      },
    },
    composedData(t),
  );
  const h = makeBattle({
    data,
    units: [
      { uid: 'evernight', chessId: id, row: 10, col: 5 },
      { kind: 'token', tokenId, ownerUid: 'evernight', row: 10, col: 9 },
    ],
  });
  h.step();
  const cluster = h.allies().find((u) => u.defId === tokenId);
  assert.ok(cluster);
  const enemy = h.spawn('enemy_evernight_probe', { pos: [cluster.tileR, cluster.tileC] });
  const hp = enemy.hp;
  h.run(0.15);
  assert.equal(cluster.alive, false);
  assert.equal(hp - enemy.hp, 815);
  assert.deepEqual(h.b.errors, []);
  assert.ok(enemy.hp < hp, `cluster did not damage enemy: ${enemy.hp} >= ${hp}`);
});

test('Evernight keeps her Dreamweave thread and Fragile while Long Night is down', (t) => {
  const h = makeBattle({
    data: composedData(t),
    bonds: { bond_x_currency_protocol_dreamweave: { active: true, count: 2, tier: 1, layers: 0 } },
    units: [
      { uid: 'evernight', chessId: id, row: 10, col: 5 },
      { kind: 'token', tokenId, ownerUid: 'evernight', row: 10, col: 9 },
    ],
  });
  h.step();
  const token = h.allies().find((u) => u.defId === tokenId);
  h.b.kill(token);
  const dummy = enemyRec({ key: 'thread', hp: 10000, speed: 0 });
  const target = h.b.spawnEnemy(dummy.key, { routeIndex: 0, pos: [10, 7], def: dummy });
  h.run(0.2);
  assert.equal(h.b.dreamweaveLinks.size, 1);
  assert.deepEqual(h.snapshot().dreamweave[0].slice(2), [9, 10]);
  assert.ok(target.buffs.some((b) => b.status === 'fragile' && b.mods.dmgTakenMul === 1.2));
  assert.deepEqual(h.b.errors, []);
});

test('automatic Good Night shortens a running timer and carries only excess into the next death', (t) => {
  const h = makeBattle({
    data: composedData(t),
    units: [
      { uid: 'evernight', chessId: id, row: 10, col: 5 },
      { kind: 'token', tokenId, ownerUid: 'evernight', row: 10, col: 6 },
    ],
  });
  h.step();
  const token = h.allies().find((u) => u.defId === tokenId);
  const owner = h.unit('evernight');
  assert.equal(owner.skill.spCost, 14);
  h.run(6);
  h.b.kill(token);
  h.run(4.5);
  assert.ok(token.alive);
  assert.equal(owner.skill.activations, 1);
  h.b.kill(token);
  h.run(5.5);
  assert.ok(!token.alive);
  h.run(1);
  assert.ok(token.alive);
  assert.deepEqual(h.b.errors, []);
});
