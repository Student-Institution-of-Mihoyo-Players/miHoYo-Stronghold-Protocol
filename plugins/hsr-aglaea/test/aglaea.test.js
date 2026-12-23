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
    [h.unit('normal'), 1900, 280, 200],
    [h.unit('elite'), 2375, 350, 250],
  ]) {
    assert.deepEqual([u.def.tier, u.def.profession, u.def.subProf], [5, null, null]);
    assert.equal(u.profile.sub, null);
    assert.deepEqual(u.def.bonds, ['bond_x_currency_protocol_chimera_garden', 'bond_x_currency_protocol_combo']);
    assert.deepEqual(
      [u.base.maxHp, u.base.atk, u.base.def, u.base.cost, u.base.blockCnt, u.s.interval],
      [hp, atk, def, 11, 2, 1.1],
    );
    assert.deepEqual(
      [u.profile.attack, u.profile.canHitFly, u.skill.kind, u.skill.duration],
      ['melee', false, 'instant', 0],
    );
    assert.equal(u.skill.spCost, 35);
    assert.equal(u.def.raw.position, 'MELEE');
    assert.equal(u.rangeKeys.length, 10);
    assert.equal(u.profile.projectile, 'none');
  }
  const set = JSON.parse(readFileSync(process.env.SP_PLUGIN_TEST_SET, 'utf8'));
  assert.deepEqual(set.data.bonds.bond_x_currency_protocol_chimera_garden.thresholds, [3, 6]);
  assert.deepEqual(set.data.bonds.bond_x_currency_protocol_combo.thresholds, [2, 3, 5]);
});

test('each cast adds speed only to the paired summon and does not cap at four', options, () => {
  const h = arena(true),
    u = h.unit('normal'),
    g = u.mem.aglaea.sprite;
  h.spawn(dummy, { pos: [10, 6] });
  h.step();
  for (let i = 0; i < 5; i++) {
    assert.ok(u.skill.activate('test', { free: true }));
    h.run(2.1);
  }
  assert.equal(u.mem.aglaea.speedStacks.count, 5);
  assert.equal(h.unit('elite').mem.aglaea.sprite.s.aspd, 100);
  assert.equal(g.s.aspd, 300);
  assert.equal(u.s.aspd, 100);
  assert.deepEqual(h.b.errors, []);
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

test('the sprite returns on the next skill after defeat and leaves with its owner', options, () => {
  const h = arena(),
    u = h.unit('normal'),
    state = u.mem.aglaea;
  const first = state.sprite;
  h.b.retreat(first, { permanent: true });
  h.run(4);
  assert.equal(state.sprite, null);
  h.spawn(dummy, { pos: [11, 6] });
  u.skill.gainSp(35);
  h.runUntil(() => state.sprite?.alive, 3);
  const second = state.sprite;
  assert.ok(second.alive && second.id !== first.id);
  h.b.retreat(u);
  assert.equal(second.alive, false);
  assert.ok(h.b.redeploy(u, { free: true }));
  assert.ok(state.sprite?.alive);
  assert.equal(state.speedStacks.count, 0);
});

test('a defeated sprite returns to the chosen tile only on a cast while free', options, () => {
  const h = arena(),
    u = h.unit('normal'),
    state = u.mem.aglaea;
  h.spawn(dummy, { pos: [10, 7] });
  h.step();
  h.b.kill(state.sprite);
  const crate = h.b.spawnDevice('crate', 10, 6);
  assert.ok(u.skill.activate('test', { free: true }));
  assert.equal(state.sprite, null);
  assert.equal(h.b.unitAt(10, 6), crate);
  u.skill.end('test');
  h.b.retreat(crate, { permanent: true });
  h.run(2.1);
  assert.equal(state.sprite, null, 'freeing the tile does not summon it between casts');
  assert.ok(u.skill.activate('test', { free: true }));
  assert.deepEqual([state.sprite.tileR, state.sprite.tileC], [10, 6]);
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
