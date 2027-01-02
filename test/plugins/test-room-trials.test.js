import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../server/data.js';
import { makeMatch } from '../match/harness.js';
import { officialModeId } from '../../shared/versions.js';
import { composed } from '../helpers/currencyRoster.js';
import { blankTrial, maximumTrial, trialGains, trialNumber } from '../../shared/rosterTrial.js';
import { guardTestMessage, parseTestArgs } from '../../shared/testMode.js';

test('test win accepts only bounded unique numeric rows', () => {
  const args = { trialRound: 1, trial: [blankTrial(1)] };
  assert.deepEqual(parseTestArgs('winRound', {}).args, {});
  for (const trial of [[null], [undefined], Array.from({ length: 17 }, (_, i) => blankTrial(i + 1))])
    assert.ok(parseTestArgs('winRound', { ...args, trial }).error);
  assert.deepEqual(parseTestArgs('winRound', args).args, args);
  assert.deepEqual(guardTestMessage({ t: 'g.test', cmd: 'winRound', args }).args, args);
  for (const row of [{ kills: 1000 }, { skills: -1 }, { special: 0.5 }, { alive: 0 }, { num: 15 }]) {
    assert.ok(parseTestArgs('winRound', { ...args, trial: [{ ...blankTrial(1), ...row }] }).error);
  }
  assert.ok(parseTestArgs('winRound', { ...args, trial: [blankTrial(1), blankTrial(1)] }).error);
});
test('max and manual trials respect adjacency, special events, separate caps and survival', () => {
  const unit = (num, row, col, rank = 1) => ({
    uid: num,
    num,
    row,
    col,
    rank,
    dir: 'RIGHT',
    bonds: ['a', 'b', 'inactive'],
  });
  const active = {
    a: { active: true, layers: 0 },
    b: { active: true, layers: 997 },
    inactive: { active: false, layers: 0 },
  };
  const calc = (board, rows = maximumTrial(board)) => trialGains(board, rows, active);
  assert.equal(trialNumber('char_x_hsr_trailblazer_one'), 34);
  for (const rank of [1, 2]) {
    const trailblazer = unit(34, 10, 4, rank);
    assert.equal(calc([trailblazer]).a, 10 * rank);
    assert.equal(calc([trailblazer], [{ ...blankTrial(34), special: 4 }]).a, 4 * rank);
  }
  assert.equal(trialNumber('char_x_hsr_welt_caster'), 47);
  assert.equal(trialNumber('char_x_hsr_natasha_one'), 35);
  assert.equal(trialNumber('char_x_hsr_firefly_one'), 40);
  assert.deepEqual(calc([unit(0, 10, 4)]), {});
  const team = [unit(15, 10, 4), unit(11, 10, 3), unit(16, 11, 4)];
  assert.equal(maximumTrial(team)[0].kills, 23);
  assert.deepEqual(calc(team), { a: 46, b: 2 });
  assert.equal(calc([unit(8, 10, 3), unit(15, 10, 4)]).a, 48);
  assert.equal(calc([unit(23, 10, 3), unit(42, 10, 4)]).a, 10);
  // Hanya counts the skills of the character in front only, up to 12. Welt adds his own single layer.
  assert.equal(calc([unit(13, 10, 3), unit(47, 10, 4)], [{ ...blankTrial(47), skills: 3 }]).a, 3 + 1);
  assert.equal(calc([unit(13, 10, 3), unit(50, 10, 4)]).a, 12);
  assert.equal(calc([unit(13, 10, 3, 2), unit(50, 10, 4)]).a, 24);
  assert.deepEqual(calc([unit(13, 10, 3), unit(50, 11, 3)], [{ ...blankTrial(50), skills: 3 }]), {});
  for (const [num, n] of [
    [29, 8],
    [40, 4],
    [55, 1],
  ])
    assert.equal(calc([unit(num, 10, 4, 2)]).a, 2 * n);
  for (const [dir, dr, dc] of [
    ['UP', 1, 0],
    ['DOWN', -1, 0],
    ['LEFT', 0, -1],
    ['RIGHT', 0, 1],
  ]) {
    const source = { ...unit(8, 10, 4), dir };
    const ahead = unit(50, 10 + dr, 4 + dc);
    const behind = unit(52, 10 - dr, 4 - dc);
    const actors = [source, ahead, behind];
    assert.deepEqual(
      calc(actors, [
        { ...blankTrial(50), kills: 1 },
        { ...blankTrial(52), kills: 3 },
      ]),
      { a: 2, b: 2 },
    );
    assert.deepEqual(calc([source, behind]), {});
  }
  const front = unit(50, 10, 4);
  const natasha = unit(35, 10, 3);
  assert.deepEqual(calc([natasha, front]), { b: 1 });
  assert.deepEqual(calc([natasha, front], [{ ...blankTrial(50), alive: false }]), {});
  const healer = [unit(14, 10, 3), unit(47, 10, 4)];
  assert.equal(calc(healer, [blankTrial(14), { ...blankTrial(47), alive: false }]).a, 1);
  assert.equal(calc(healer).a, 3);
  assert.equal(calc([{ ...healer[0], rank: 2 }, healer[1]]).a, 5);
  assert.deepEqual(calc(healer, [{ ...blankTrial(14), alive: false }, blankTrial(47)]), {});
});
test('characters with their own plugin keep the projection of their roster slot', () => {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins', file), 'utf8'));
  const { characters } = read('currency-roster-test/roster.json');
  for (const num of [8, 11, 13, 14, 15, 16, 23, 29, 34, 35, 40, 42, 47, 55]) {
    const { id, standalonePlugin } = characters.find((c) => Number(c.id) === num);
    if (!standalonePlugin) {
      assert.equal(trialNumber(`char_x_currency_roster_test_${id}`), num);
      continue;
    }
    const { data = [], operators = [] } = read(`${standalonePlugin}/plugin.json`);
    const files = [...data, ...operators].map((file) => JSON.stringify(read(`${standalonePlugin}/${file}`)));
    const ids = files.join().match(/char_x_hsr_\w+/g) ?? [];
    assert.ok(
      ids.some((charId) => trialNumber(charId) === num),
      standalonePlugin,
    );
  }
});

test('deployed Natasha counts surviving pairs even after falling, in both forms', () => {
  const bonds = { a: { active: true, layers: 3 } };
  const rows = [{ ...blankTrial(1), alive: false }, blankTrial(2), blankTrial(3)];
  for (const rank of [1, 2]) {
    const board = [{ uid: 1, num: 35, rank }, { uid: 2 }, { uid: 3 }];
    assert.deepEqual(trialGains(board, rows, bonds), { a: rank });
    assert.deepEqual(trialGains(board, [...rows.slice(0, 2), { ...blankTrial(3), alive: false }], bonds), {});
  }
});

test('Natasha breaks highest-active ties by ascending ID regardless of insertion order', () => {
  const board = [{ uid: 1, num: 35, rank: 1 }, { uid: 2 }];
  const rows = [blankTrial(1), blankTrial(2)];
  const active = { active: true, layers: 3 };
  for (const bonds of [
    { z: active, a: active },
    { a: active, z: active },
  ]) {
    assert.deepEqual(trialGains(board, rows, bonds), { a: 1 });
  }
});

test('simulated win settles once and records actual income and permanent gains in both runners', (t) => {
  const set = composed(t, ['hsr-acheron']);
  for (const clientCombat of [false, true]) {
    const h = makeMatch({
      data: set.data,
      rules: set.rules,
      mode: 'solo',
      modeId: officialModeId(set.data.config, 'solo', 'NORMAL'),
      test: true,
      fake: true,
      clientCombat,
    }).start();
    t.after(() => h.m.dispose());
    h.toPrep(1, { band: h.m.gd.bandIds()[0] });
    const ps = h.ps('p_0');
    const c = Object.values(set.data.chess).find((x) => x.charId === 'char_x_hsr_acheron_one' && !x.isGolden);
    const p = ps.acquireChess(c.chessId);
    assert.ok(
      [...ps.deployMap().keys()].some((key) => {
        const [row, col] = key.split(',').map(Number);
        return ps.move(p.uid, { area: 'board', row, col }, 'RIGHT').ok;
      }),
    );
    const cmd = (cmd, args) => h.m.handle('p_0', { t: 'g.test', cmd, args });
    const id = c.bonds[0];
    const prior = ps.privateView().trialHistory.at(-1);
    assert.ok(cmd('bond', { id, layers: 20, count: 5 }).ok);
    assert.ok(cmd('funds', { amount: 999 }).ok);
    assert.equal(ps.trialHistory.at(-1).income, prior.income);
    assert.equal(ps.trialHistory.at(-1).layers, prior.layers);
    ps.addFunds(3);
    assert.ok(ps.refresh().ok);
    const args = { trialRound: 1, trial: [{ ...blankTrial(p.uid), kills: 5 }] };
    assert.equal(cmd('winRound', { ...args, trial: [] }).error, 'BAD_TARGET');
    assert.equal(cmd('winRound', { ...args, trialRound: 2 }).error, 'WRONG_PHASE');
    assert.equal(h.m.phase, 'PREP');
    assert.ok(cmd('winRound', args).ok);
    assert.equal(cmd('winRound', args).error, 'WRONG_PHASE');
    assert.ok(h.run(() => h.m.phase === 'SETTLE'));
    assert.equal(ps.layers[id], 20 + 5);
    // Layer details include the manual seed. Trial history counts only earned gains.
    assert.equal(ps.layerSources[id].test, 20);
    assert.equal(
      Object.values(ps.layerSources[id]).reduce((sum, n) => sum + n, 0),
      ps.layers[id],
    );
    const first = ps.privateView().trialHistory.at(-1);
    assert.equal(first.refreshes, 1);
    assert.equal(first.income, prior.income + 3);
    assert.equal(first.combat, 5);
    assert.equal(first.layers - first.combat, prior.layers);
    assert.equal(first.done, true);
    assert.ok(h.run(() => h.m.round === 2 && h.m.phase === 'PREP'));
    assert.deepEqual(ps.privateView().trialRows, args.trial);
    assert.deepEqual(ps.privateView().trialHistory[0], first);
    assert.equal(ps.trialHistory.at(-1).combat, 0);
    assert.deepEqual(h.logs.error, []);
  }
});
