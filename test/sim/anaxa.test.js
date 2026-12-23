import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chessRec, enemyRec, makeBattle } from '../helpers/battleHarness.js';
import { officialKit } from '../../server/sim/content/index.js';
import { readFileSync } from 'node:fs';
import { COMBO } from '../../server/sim/content/combo.js';

const op = JSON.parse(
  readFileSync(new URL('../../plugins/hsr-anaxa-test/data/operator.json', import.meta.url), 'utf8'),
);
function setup(positions, combo = false) {
  const h = makeBattle({
    defs: {
      chess: {
        a: chessRec({
          id: 'a',
          ...op.forms.normal,
          bonds: op.chess.bonds,
          skill: op.skills[0],
          profession: 'SNIPER',
          attackKind: 'ranged',
        }),
      },
      enemies: { dummy: enemyRec({ key: 'dummy', hp: 99999, def: 0, atk: 0, speed: 0 }) },
    },
    units: [{ uid: 'a', chessId: 'a', row: 10, col: 5 }],
    enemies: positions.map((pos) => ({ key: 'dummy', pos })),
    kits: { a: officialKit(op.kit.ref) },
    bonds: combo ? { [COMBO]: { active: true, tier: 1, count: 2, layers: 80 } } : {},
  });
  h.step();
  const a = h.unit('a'),
    hits = [];
  h.b.on('damageApplied', (c) => {
    if (c.source === a && c.dmg.isSkill) hits.push([c.target.id, Math.round(c.amount)]);
  });
  return { h, a, hits };
}
test('Anaxa chains on a lone enemy, retains bounce bonuses until a basic and respects normal cooldown', () => {
  const { h, a, hits } = setup([[10, 7]], true);
  h.b.rng = () => 0.75;
  assert.equal(a.skill.spCost, 6);
  assert.ok(a.skill.activate('manual', { free: true }));
  assert.equal(a.skill.activate('manual', { free: true }), false);
  h.step();
  assert.deepEqual(
    hits.map((x) => x[1]),
    [200, 210, 220, 230, 230, 240, 250, 260],
  );
  h.b.emit('attack', { attacker: a, isSkill: false });
  assert.ok(a.skill.activate('combo', { extra: true }));
  assert.deepEqual(
    hits.slice(-4).map((x) => x[1]),
    [200, 210, 220, 230],
  );
});
test('Anaxa bounces between eligible targets and applies area Palsy on one roll', () => {
  const { h, a, hits } = setup([
    [10, 7],
    [10, 8],
    [10, 11],
  ]);
  h.b.rng = () => 0.25;
  assert.ok(a.skill.activate('manual', { free: true }));
  assert.equal(hits.length, 4);
  assert.notEqual(hits[0][0], hits[1][0]);
  assert.deepEqual(
    h.b.enemies.map((e) => e.findBuff('palsy')?.stacks ?? 0),
    [1, 1, 0],
  );
});
test('Six natural basic attacks trigger one automatic shot without spending extra SP', () => {
  const { h, a, hits } = setup([[10, 7]]);
  h.b.rng = () => 0.75;
  let attacks = 0;
  h.b.on('attack', ({ attacker, isSkill }) => {
    if (attacker === a && !isSkill) attacks++;
  });
  const initial = a.skill.sp;
  for (let i = 0; i < 450 && !a.skill.activations; i++) h.step();
  assert.equal(a.skill.activations, 1);
  assert.equal(attacks + initial, 6);
  assert.equal(hits.length, 4);
  assert.equal(a.skill.sp, 0);
});
