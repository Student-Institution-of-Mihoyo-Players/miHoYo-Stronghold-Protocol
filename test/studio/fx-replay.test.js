import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fxFixture, book } from '../helpers/fxFixtures.js';
import { atlas, png, skel } from '../helpers/pluginFixtures.js';
import { addFxReplay } from '../../server/studio/fxReplay.js';
import { createPreviews } from '../../server/studio/preview.js';
import { buildPluginLock } from '../../server/plugins/pack.js';
import { createPluginRegistry } from '../../server/plugins/registry.js';

test('studio exposes validated flipbooks and replay records through hashed preview files', (t) => {
  const f = fxFixture(t),
    id = 'fx-demo';
  f.put(`plugins/${id}/plugin.json`, {
    manifest: 2,
    id,
    name: 'FX',
    version: '1.0.0',
    app: '>=0.3.0 <0.4.0',
    api: 3,
    class: 'cosmetic',
    permissions: ['assets.add'],
    scope: ['room'],
    assets: { fx: { flipbooks: { flash: book() } } },
  });
  f.put(`plugins/${id}/fx/sheet.png`, png(8, 8));
  f.put('data/assets.json', { version: 1, chars: {} });
  const registry = createPluginRegistry({
    publicDir: path.join(f.root, 'public'),
    packsDir: path.join(f.root, 'packs'),
    pluginsDir: path.join(f.root, 'plugins'),
    dataDir: path.join(f.root, 'data'),
  });
  const dir = path.join(f.root, 'plugins', id),
    files = { root: () => dir };
  const p = createPreviews({ vanilla: () => registry.vanillaAssets() }).preview(id, dir);
  assert.equal(p.ops[0].at[0], 'fx');
  assert.match(
    p.ops[0].value.images['fx/sheet.png'].url,
    /^\/studio\/api\/plugins\/fx-demo\/f\/[a-f0-9]{8}\/fx\/sheet.png$/,
  );
  const result = { ok: true, plugin: { field: { units: [{ kind: 'op', defId: 'chess_x_fx_demo_a' }] }, frames: [] } };
  addFxReplay(result, registry, id, { chess: { chess_x_fx_demo_a: { fx: { unit: 'char_112_siege' } } } }, files);
  assert.equal(result.plugin.fxAssets[id].config.flipbooks.flash.frames, 4);
  assert.equal(result.plugin.renderRecords.chess.chess_x_fx_demo_a.fx.unit, 'char_112_siege');
});

test('studio replay includes character Spine resources and records without custom FX', (t) => {
  const f = fxFixture(t),
    id = 'model-demo',
    charId = 'char_x_model_demo_guard';
  f.put(`plugins/${id}/plugin.json`, {
    manifest: 2,
    id,
    name: 'Model',
    version: '1.0.0',
    app: '>=0.4.0 <0.5.0',
    api: 3,
    class: 'cosmetic',
    permissions: ['assets.add'],
    scope: ['room'],
    assets: {
      chars: { [charId]: { spine: { front: { skel: 'm/guard.skel' } } } },
      tokens: { token_x_model_demo_pet: { spine: { skel: 'm/guard.skel' } } },
    },
  });
  f.put(`plugins/${id}/m/guard.skel`, skel({ animations: { Idle: [['OnStart', 1]] } }));
  f.put(`plugins/${id}/m/guard.atlas`, Buffer.from(atlas(['guard.png'])));
  f.put(`plugins/${id}/m/guard.png`, png());
  f.put('data/assets.json', { version: 1, chars: {} });
  const registry = createPluginRegistry(
    Object.fromEntries(['public', 'packs', 'plugins', 'data'].map((dir) => [dir + 'Dir', path.join(f.root, dir)])),
  );
  const dir = path.join(f.root, 'plugins', id);
  const { lock, problems } = buildPluginLock(dir, { vanilla: registry.vanillaAssets() });
  assert.deepEqual(problems, []);
  f.put(`plugins/${id}/plugin.lock.json`, lock);
  registry.rescan();
  const record = { charId };
  const vanilla = {};
  const result = { ok: true, vanilla, plugin: { field: { units: [{ kind: 'op', defId: 'guard' }] }, frames: [] } };
  addFxReplay(result, registry, id, { chess: { guard: record } }, { root: () => dir });
  const model = result.plugin.characterAssetOps.find((op) => op.at.join('.') === `chars.${charId}.spine.front`).value;
  assert.equal(model.anims.idle, 'Idle');
  const pet = result.plugin.characterAssetOps.find((op) => op.at.join('.') === 'tokens.token_x_model_demo_pet.spine');
  assert.equal(pet.value.skel, model.skel);
  assert.match(model.skel, /^\/studio\/api\/plugins\/model-demo\/f\/[a-f0-9]{8}\/m\/guard\.skel$/);
  assert.equal(model.atlas, model.skel.replace('.skel', '.atlas'));
  assert.deepEqual(model.textures, [model.skel.replace('.skel', '.png')]);
  assert.equal(result.plugin.renderRecords.chess.guard, record);
  assert.equal(result.plugin.fxAssets, undefined);
  assert.deepEqual(vanilla, {});
});
