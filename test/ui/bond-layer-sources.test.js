// 叠层详情 rows (ui/bondLayers.js) with the real data files: every kind of source shows its localized name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
globalThis.fetch = async (url) => {
  try {
    const body = readFileSync(path.join(ROOT, 'data', String(url).split('/').pop()), 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(body) };
  } catch {
    return { ok: false, status: 404, json: async () => ({}) };
  }
};
const { data } = await import('../../public/js/data.js');
await data.loadAll('bonds', 'chess', 'items', 'bands', 'effects', 'choices');
const { layerSourceRows } = await import('../../public/js/ui/bondLayers.js');
const { applyCard } = await import('../../server/match/choices.js');
const { makeMatch } = await import('../match/harness.js');

test('a real layer-granting tactic card is listed by name', () => {
  const card = data
    .get('choices')
    .cards.tactic.find((c) => data.lookup('effects', c.effectId)?.params?.bond_list?.includes('egirShip'));
  assert.ok(card);
  const h = makeMatch({ mode: 'solo', seed: 84, fake: true }).start();
  h.toPrep(1);
  const ps = h.ps('p_0');
  applyCard(h.m, ps, { idx: 0, kind: 'tactic', family: 'tactic', id: card.effectId, team: false });
  const total = ps.layers.egirShip;
  assert.ok(total > 0);
  const rows = layerSourceRows(ps.privateView().layerSources.egirShip, total);
  assert.deepEqual(
    rows.map((r) => [r.kind, r.name, r.n]),
    [['choice', data.lookup('effects', card.effectId).name, total]],
  );
  h.m.dispose();
});

test('rows: elite and normal forms merge, a temporary part is its own row, the rest is 其他', () => {
  const chess = data.list('chess');
  const golden = chess.find((g) => g.isGolden && chess.some((c) => !c.isGolden && c.name === g.name));
  const normal = chess.find((c) => !c.isGolden && c.name === golden.name);
  const band = data.list('bonds')[0];
  const rows = layerSourceRows(
    { [`chess:${normal.chessId}`]: 4, [`chess:${golden.chessId}`]: 3, [`temp:${band.id ?? band.bondId}`]: 90 },
    100,
  );
  assert.deepEqual(
    rows.map((r) => [r.kind, r.n]),
    [
      ['temp', 90],
      ['chess', 7],
      ['other', 3],
    ],
  );
  assert.equal(rows[0].name, band.name);
});
