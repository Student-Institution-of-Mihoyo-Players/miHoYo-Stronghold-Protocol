import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chessRec, enemyRec, makeBattle } from '../../../test/helpers/battleHarness.js';

const options = { skip: !process.env.SP_PLUGIN_TEST_SET && 'use tools/plugin.mjs test hsr-aglaea' };
const chess = 'chess_x_hsr_aglaea_one_';
const tokenId = 'token_x_hsr_aglaea_garmentmaker';
const dummy = 'enemy_thread_dummy';
const garmentmaker = (ownerUid, row, col, dir = 'RIGHT') => ({ kind: 'token', tokenId, ownerUid, row, col, dir });

function arena(second = false) {
  const units = [garmentmaker('normal', 10, 6), { uid: 'normal', chessId: chess + 'a', row: 10, col: 5 }];
  if (second) units.push({ uid: 'elite', chessId: chess + 'b', row: 11, col: 5 }, garmentmaker('elite', 11, 6));
  const h = makeBattle({
    units,
    defs: {
      enemies: {
        [dummy]: enemyRec({ key: dummy, hp: 200000, def: 0, res: 20, speed: 0, atk: 0 }),
      },
    },
  });
  h.step();
  return h;
}

test('both shop forms use the approved stats, ground attacks, bonds and default skill', options, () => {
  const h = arena(true);
  for (const [u, hp, atk, def] of [
    [h.unit('normal'), 1820, 465, 295],
    [h.unit('elite'), 2250, 565, 345],
  ]) {
    assert.deepEqual([u.def.tier, u.def.profession, u.def.subProf], [5, 'PIONEER', 'charger']);
    assert.deepEqual(u.def.bonds, ['bond_x_currency_protocol_chimera_garden', 'bond_x_currency_protocol_combo']);
    assert.deepEqual(
      [u.base.maxHp, u.base.atk, u.base.def, u.base.cost, u.base.blockCnt, u.s.interval],
      [hp, atk, def, 11, 1, 0.9],
    );
    assert.deepEqual(
      [u.profile.attack, u.profile.canHitFly, u.skill.kind, u.skill.duration],
      ['melee', false, 'duration', 8],
    );
    assert.equal(u.skill.spCost, 16);
  }
  const set = JSON.parse(readFileSync(process.env.SP_PLUGIN_TEST_SET, 'utf8'));
  assert.deepEqual(set.data.bonds.bond_x_currency_protocol_chimera_garden.thresholds, [3, 6]);
  assert.deepEqual(set.data.bonds.bond_x_currency_protocol_combo.thresholds, [1]);
});

test(
  'the independent, zero-block Garmentmaker accelerates on marked hits and survives a change of thread',
  options,
  () => {
    const h = arena(),
      u = h.unit('normal'),
      g = u.mem.aglaea.sprite;
    assert.ok(g?.alive && g.kind === 'token');
    assert.deepEqual([g.tileR, g.tileC, g.base.blockCnt, g.base.maxHp, g.base.def], [10, 6, 0, 819, 177]);
    const e = h.spawn(dummy, { pos: [10, 6] });
    h.runUntil(() => g.stats.attacks > 0 && u.stats.attacks > 0, 3);
    assert.ok(g.stats.attacks && u.stats.attacks);
    h.b.addBuff(e, { key: 'shield', shield: 100000 });
    const stacks = u.mem.aglaea.speedStacks.count;
    h.b.forceAttack(g, [e]);
    assert.equal(u.mem.aglaea.speedStacks.count, stacks);
    h.b.removeBuff(e, 'shield');
    for (let i = 0; i < 5; i++) h.b.forceAttack(g, [e]);
    assert.deepEqual([g.s.aspd, u.s.aspd], [124, 100]);
    const other = h.spawn(dummy, { pos: [11, 4] });
    h.b.forceAttack(u, [other]);
    assert.equal(u.mem.aglaea.target.id, other.id);
    assert.equal(g.s.aspd, 124);
    e.hp = 1;
    const dp = u.player.dp;
    h.b.forceAttack(g, [e]);
    assert.equal(u.player.dp, dp);
    other.hp = 1;
    h.b.forceAttack(u, [other]);
    assert.equal(u.player.dp, dp + 1);
  },
);

test('a lethal sprite hit gains a stack before losing the thread and never grants charger DP', options, () => {
  const h = arena(),
    u = h.unit('normal'),
    g = u.mem.aglaea.sprite;
  const e = h.spawn(dummy, { pos: [10, 6] });
  h.b.forceAttack(u, [e]);
  e.hp = 1;
  const dp = u.player.dp;
  h.b.forceAttack(g, [e]);
  assert.equal(u.mem.aglaea.target, null);
  assert.equal(g.s.aspd, 106);
  assert.equal(u.player.dp, dp);
});

test('character detail snapshots track each Garmentmaker separately and reset on retreat', options, () => {
  const h = arena(true),
    normal = h.unit('normal'),
    elite = h.unit('elite');
  const sprite = normal.mem.aglaea.sprite;
  const enemy = h.spawn(dummy, { pos: [10, 6] });
  const stacks = (unit, count) => [unit.id, 'garmentmaker-speed', count, 4];
  const before = h.b.snapshot();
  assert.deepEqual(before.traitStacks, [stacks(normal, 0), stacks(elite, 0)]);
  h.b.forceAttack(normal, [enemy]);
  for (let i = 0; i < 5; i++) h.b.forceAttack(sprite, [enemy]);
  assert.deepEqual(h.b.snapshot().traitStacks, [stacks(normal, 4), stacks(elite, 0)]);
  assert.deepEqual(before.traitStacks, [stacks(normal, 0), stacks(elite, 0)]);
  assert.deepEqual(h.b._pp(normal.ownerId).layerGains, {});
  h.b.retreat(sprite, { permanent: true });
  assert.deepEqual(h.b.snapshot().traitStacks, [stacks(normal, 0), stacks(elite, 0)]);
});

test('joint attacks replace one scheduled sprite strike, share speed, and end with the stance', options, () => {
  const h = arena(),
    u = h.unit('normal'),
    state = u.mem.aglaea,
    g = state.sprite;
  const e = h.spawn(dummy, { pos: [10, 6] });
  h.runUntil(() => u.skill.active, 12);
  assert.ok(u.skill.active);
  assert.equal(u.s.aspd, g.s.aspd);
  h.b.forceAttack(u, [e]);
  h.b.forceAttack(u, [e]);
  assert.ok(state.ready);
  const shielded = h.spawn(dummy, { pos: [10, 5] });
  h.b.addBuff(shielded, { key: 'shield', shield: 10000 });
  const hp = shielded.hp;
  h.b.forceAttack(u, [shielded]);
  assert.equal(shielded.hp, hp);
  assert.equal(state.target, e);
  assert.ok(state.ready, 'a fully absorbed attack preserves the pending joint strike');
  const hits = [];
  h.b.on('damageApplied', (c) => hits.push([c.dmg.type, c.hpRemoved]));
  h.b.forceAttack(g, [e]);
  h.b.forceAttack(g, [e]);
  assert.deepEqual(
    hits.map((h) => h[0]),
    ['arts', 'phys'],
  );
  assert.ok(Math.abs(hits[0][1] - 465 * 0.6 * 0.8) < 1);
  h.runUntil(() => !u.skill.active, 9);
  assert.equal(u.s.aspd, 100);
  assert.equal(state.ready, false);
});

test('four Garmentmakers keep fighting through a full two-player Unite wave', options, () => {
  const guard = 'test_guard_a';
  const players = [0, 1].map((seat) => ({
    playerId: 'p' + seat,
    seat,
    colOffset: 8 * seat,
    units: [4, 7]
      .flatMap((col) =>
        [9, 10, 11, 12].map((row) => ({
          kind: 'chess',
          uid: [seat, row, col].join('-'),
          row,
          col,
          chessId: col === 4 && row <= 10 ? chess + 'a' : guard,
        })),
      )
      .concat([9, 10].map((row) => garmentmaker([seat, row, 4].join('-'), row, 5))),
  }));
  const h = makeBattle({
    kind: 'unite',
    players,
    timeLimit: 170,
    defs: {
      chess: { [guard]: chessRec({ id: guard, stats: { atk: 20, bat: 0.8 } }) },
      enemies: { [dummy]: enemyRec({ key: dummy, hp: 200000, def: 0, speed: 0, atk: 0 }) },
    },
  });
  h.step();
  for (const p of players) {
    for (const u of p.units.filter((u) => u.kind === 'chess')) {
      h.spawn(dummy, { pos: [u.row, u.col + p.colOffset + 1] });
    }
  }
  h.run(170);
  const sprites = h.allies().filter((u) => u.kind === 'token');
  assert.equal(sprites.length, 4);
  assert.ok(sprites.every((u) => u.stats.attacks > 100));
  assert.deepEqual(h.b.errors, []);
});

test(
  'the sprite returns on the next skill after defeat (including out-of-owner-range threats) and leaves with its owner',
  options,
  () => {
    const h = arena(),
      u = h.unit('normal'),
      state = u.mem.aglaea;
    const first = state.sprite;
    h.b.retreat(first, { permanent: true });
    h.run(4);
    assert.equal(state.sprite, null);
    h.spawn(dummy, { pos: [11, 6] });
    h.runUntil(() => u.skill.active, 12);
    const second = state.sprite;
    assert.ok(second.alive && second.id !== first.id);
    h.b.retreat(u);
    assert.equal(second.alive, false);
    assert.ok(h.b.redeploy(u, { free: true }));
    assert.ok(state.sprite?.alive);
    assert.equal(state.speedStacks.count, 0);
  },
);

test(
  'zero sprite ATK debuffs keep owner ATK scaling on the chosen diagonal, and joint strike emits strike cast before atk',
  options,
  () => {
    const h = makeBattle({
      rect: { r0: 9, r1: 12, c0: 2, c1: 5 },
      units: [{ uid: 'normal', chessId: chess + 'a', row: 10, col: 5 }, garmentmaker('normal', 11, 4, 'UP')],
      defs: { enemies: { [dummy]: enemyRec({ key: dummy, hp: 200000, def: 0, res: 0, speed: 0, atk: 0 }) } },
    });
    h.step();
    const u = h.unit('normal'),
      state = u.mem.aglaea,
      g = state.sprite;
    assert.deepEqual([g.tileR, g.tileC, g.dir], [11, 4, 'UP']);
    const e = h.spawn(dummy, { pos: [10, 4] });
    h.step(); // refresh the target index used to check Garmentmaker’s reach
    h.b.addBuff(g, { key: 'atk-zero', mods: { atkMul: 0 } });
    assert.equal(g.s.atk, 0);
    const hpBefore = e.hp;
    h.b.forceAttack(g, [e]);
    assert.ok(Math.abs(hpBefore - e.hp - 465 * 0.35) < 1, 'normal strike still scales off owner ATK');

    h.b.drainEvents();
    h.b.forceAttack(u, [e]); // establish the thread before the two qualifying hits
    u.skill.gainSp(16, 'test');
    assert.ok(u.skill.activate('test'));
    h.b.forceAttack(u, [e]);
    h.b.forceAttack(u, [e]);
    assert.ok(state.ready);
    h.b.drainEvents();
    h.b.forceAttack(g, [e]);
    const evs = h.b.drainEvents();
    const castIdx = evs.findIndex((ev) => ev[0] === 'cast' && ev[1] === g.id && ev[2] === 0 && ev[3] === 'strike');
    const atkIdx = evs.findIndex((ev) => ev[0] === 'atk' && ev[1] === g.id);
    assert.ok(castIdx >= 0 && atkIdx > castIdx, `expected strike cast before atk, got ${JSON.stringify(evs)}`);
  },
);

test('a defeated sprite returns to the chosen tile only on a cast while free', options, () => {
  const h = arena(),
    u = h.unit('normal'),
    state = u.mem.aglaea;
  h.b.kill(state.sprite);
  const crate = h.b.spawnDevice('crate', 10, 6);
  assert.ok(u.skill.activate('test', { free: true }));
  assert.equal(state.sprite, null);
  assert.equal(h.b.unitAt(10, 6), crate);
  u.skill.end('test');
  h.b.retreat(crate, { permanent: true });
  h.run(1);
  assert.equal(state.sprite, null, 'freeing the tile does not summon it between casts');
  assert.ok(u.skill.activate('test', { free: true }));
  assert.deepEqual([state.sprite.tileR, state.sprite.tileC], [10, 6]);
});

test('a pending pair expires with its thread', options, () => {
  const h = arena(),
    u = h.unit('normal'),
    state = u.mem.aglaea;
  const e = h.spawn(dummy, { pos: [10, 5] });
  h.runUntil(() => u.skill.active, 14);
  for (let i = 0; i < 3; i++) h.b.forceAttack(u, [e]);
  assert.ok(state.ready);
  u.atkCd = 10;
  state.sprite.atkCd = 10;
  h.run(3.1);
  assert.equal(state.target, null);
  assert.equal(state.ready, false);
});

test('locked model, artwork, skill effect and four voice banks resolve', options, () => {
  const file = (name) => readFileSync(new URL('../' + name, import.meta.url));
  const { assets } = JSON.parse(file('plugin.json'));
  const lock = JSON.parse(file('plugin.lock.json'));
  const char = 'char_x_hsr_aglaea_one';
  const { spine, avatar, portrait, illust } = assets.chars[char];
  for (const path of [
    avatar,
    portrait,
    illust,
    ...Object.values(assets.skills),
    assets.fx.flipbooks.garmentmaker.image,
    ...spine.front.textures,
  ]) {
    assert.equal(file(path).readUInt32BE(0), 0x89504e47);
  }
  const model = lock.spine[spine.front.skel];
  assert.deepEqual(model.hits.Attack, [0.2]);
  assert.ok(model.anims.idle && model.anims.skill.loop && model.anims.die && model.bounds.height > 0);
  const { spine: summon } = assets.tokens[tokenId];
  const puppet = lock.spine[summon.skel];
  assert.deepEqual(puppet.hits.Attack, [0.2]);
  assert.deepEqual(puppet.hits.Skill_1_Loop, [0.22]);
  assert.deepEqual(puppet.animations, { Start: 0.6, Idle: 1.6, Attack: 0.48, Skill_1_Loop: 0.55, Die: 0.45 });
  for (const path of [summon.skel, summon.atlas, ...summon.textures]) {
    assert.equal(file(path).length, lock.files[path].bytes);
  }
  for (const bank of ['voice', 'voiceJp', 'voiceEn', 'voiceKr']) {
    for (const slot of ['select', 'place', 'start', 'attack', 'skill1', 'die', 'resultThree', 'resultFour']) {
      const path = assets.audio[bank][char][slot];
      assert.equal(file(path).length, lock.files[path].bytes);
    }
  }
});
