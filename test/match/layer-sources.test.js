// 叠层详情: every layer a bond gains is noted with its source (shared/layerSources.js), in prep and in battle, and the
// notes always add up to the count. Display only: the counts themselves are covered by layercap.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHASE } from '../../shared/constants.js';
import {
  LAYER_SOURCES_MAX,
  battleLayerSource,
  isLayerSource,
  noteBattleLayers,
  noteLayers,
  prepLayerSource,
} from '../../shared/layerSources.js';
import { MetaRegistry } from '../../server/match/effectsMeta.js';
import { registerBuiltins } from '../../server/match/builtinMeta.js';
import { compactResult } from '../../server/sim/spec.js';
import { ownLayerSources } from '../../public/js/ui/watchBonds.js';
import { DATA, makeMatch } from './harness.js';

const sum = (row) => Object.values(row || {}).reduce((a, b) => a + b, 0);

test('source keys: the effect that gave the layers, never free text', () => {
  const chess = { kind: 'chess', id: 'chess_a' };
  assert.equal(prepLayerSource({ kind: 'garrison', piece: chess }), 'chess:chess_a');
  assert.equal(prepLayerSource({ kind: 'item', piece: { kind: 'item', id: 'item_a' }, holder: chess }), 'item:item_a');
  assert.equal(prepLayerSource({ kind: 'band', bandId: 'band_a' }), 'band:band_a');
  assert.equal(prepLayerSource({ kind: 'bond', bondId: 'yanShip' }), 'bond:yanShip');
  assert.equal(prepLayerSource({ kind: 'choice', card: { id: 'card_a' } }), 'choice:card_a');
  assert.equal(prepLayerSource({ kind: 'global' }), 'other');
  const op = { kind: 'op', side: 'ally', defId: 'chess_a' };
  const token = { kind: 'token', side: 'ally', defId: 'token_a' };
  const at = (o) => battleLayerSource({ bondId: 'yanShip', bandId: 'band_a', ...o });
  assert.equal(at({ reason: 'garrison', source: op }), 'chess:chess_a');
  assert.equal(at({ source: { ...token, ownerUnit: op } }), 'chess:chess_a', 'a summon counts for its owner');
  assert.equal(at({ source: token }), 'token:token_a');
  assert.equal(at({ reason: 'band', source: op }), 'band:band_a');
  assert.equal(at({ reason: 'bond', source: op }), 'bond:yanShip');
  assert.equal(at({ reason: 'bond:any', source: op }), 'bond:yanShip');
  assert.equal(at({}), 'other');
  for (const bad of ['chess:', 'chess:<b>', 'x:y', '__proto__', 7]) assert.equal(isLayerSource(bad), false);
});

test('a book never explains more layers than were added, and stays bounded', () => {
  const book = {};
  noteBattleLayers(book, 'yanShip', 10, { 'chess:a': 7, 'chess:b': 7, 'bad key': 3 });
  assert.deepEqual(book.yanShip, { 'chess:a': 7, 'chess:b': 3 });
  noteBattleLayers(book, 'yanShip', 5, null);
  assert.deepEqual(book.yanShip, { 'chess:a': 7, 'chess:b': 3, other: 5 });
  for (let i = 0; i < 200; i++) noteLayers(book, 'sargonShip', `chess:c${i}`, 1);
  assert.equal(sum(book.sargonShip), 200);
  assert.ok(Object.keys(book.sargonShip).length <= LAYER_SOURCES_MAX + 1);
});

test('prep and battle gains reach the own view with their sources; the views never count a battle twice', () => {
  const reg = registerBuiltins(new MetaRegistry(), DATA);
  const h = makeMatch({
    mode: 'coop',
    humans: 2,
    seed: 83,
    registry: reg,
    fake: true,
    script: (b) =>
      b.round === 1
        ? {
            layerGains: { p_0: { yanShip: 6 }, p_1: { yanShip: 4 } },
            layerSources: { p_0: { yanShip: { 'chess:chess_a': 5 } } },
          }
        : {},
  }).start();
  const m = h.m;
  h.toPrep(1);
  const ps = h.ps('p_0');
  assert.equal('layerSources' in ps.privateView(), false, 'nothing to say yet');
  ps.addLayers('yanShip', 3, { source: 'item:item_a' });
  ps.addLayers('yanShip', 2);
  assert.deepEqual(ps.privateView().layerSources, { yanShip: { 'item:item_a': 3, other: 2 } });
  assert.equal(JSON.stringify(m.publicView()).includes('layerSources'), false, 'a teammate does not get the book');
  h.drive(() => m.phase === PHASE.COMBAT);
  h.drive(() => !!ps.pendingLayerGains || m.phase === PHASE.SETTLE);
  const pending = ps.privateView();
  assert.equal(pending.bonds.find((b) => b.bondId === 'yanShip')?.layers ?? 11, 11);
  assert.deepEqual(
    pending.layerSources.yanShip,
    { 'item:item_a': 3, 'chess:chess_a': 5, other: 3 },
    'the pending gains are in, once',
  );
  h.drive(() => m.phase === PHASE.SETTLE);
  assert.equal(ps.layers.yanShip, 11);
  assert.deepEqual(ps.privateView().layerSources, pending.layerSources, 'settling moves them, it adds nothing');
  assert.equal(sum(h.ps('p_1').layerSources.yanShip), 4);
  m.dispose();
});

test('a battle report keeps valid parts only', () => {
  const report = (layerSources) =>
    compactResult({ perPlayer: { p_0: { layerGains: { yanShip: 4 }, layerSources } } }).perPlayer.p_0;
  assert.deepEqual(report({ yanShip: { 'chess:a': 4, 'no key!': 2 }, other: { 'chess:a': 1 } }).layerSources, {
    yanShip: { 'chess:a': 4 },
  });
  assert.equal('layerSources' in report(undefined), false);
});

test('the popup adds the running battle until the view carries it', () => {
  const live = { yanShip: 8 };
  const liveSources = { yanShip: { 'chess:a': 3 } };
  const view = (layers, row) => ({ bonds: [{ bondId: 'yanShip', layers }], layerSources: { yanShip: row } });
  const of = (priv) => ownLayerSources({ priv, bondId: 'yanShip', live, liveSources });
  assert.deepEqual(of(view(5, { 'chess:a': 5 })), { 'chess:a': 8 });
  assert.deepEqual(of(view(8, { 'chess:a': 8 })), { 'chess:a': 8 });
  assert.deepEqual(ownLayerSources({ priv: null, bondId: 'yanShip' }), {});
  const lent = (layers, row) =>
    ownLayerSources({
      priv: view(layers, row),
      bondId: 'yanShip',
      live: { yanShip: 100 },
      liveTemps: { yanShip: 90 },
      liveSources: {},
    });
  const temp = 'temp:bond_x_currency_protocol_girls_band';
  assert.deepEqual(lent(10, { 'chess:a': 10 }), { 'chess:a': 10, [temp]: 90 }, 'lent layers are their own row');
  assert.equal(isLayerSource(temp), false, 'and can never enter the book');
});
