import { packPlugin } from '../../server/plugins/pack.js';
import { createPluginRegistry } from '../../server/plugins/registry.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../server/data.js';
import { fixture } from '../helpers/contentFixtures.js';
import { buildContentSet } from '../../server/plugins/contentSet.js';

export function composed(t, extraIds = [], withOverlay = false) {
  const f = fixture(t);
  const ids = [
    ...new Set([
      'currency-protocol',
      'currency-roster-test',
      'hsr-clara',
      'hsr-xueyi',
      'hsr-jade',
      'hsr-phainon',
      'hsr-ashveil',
      'hsr-aha',
      'hsr-pom-pom-king',
      ...extraIds,
    ]),
  ];
  let hasScript = false;
  for (const id of ids) {
    const dir = path.join(ROOT, 'plugins', id);
    const { assets: _assets, ...manifest } = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
    if (manifest.class === 'script') hasScript = true;
    manifest.permissions = manifest.permissions.filter((permission) => permission !== 'assets.add');
    const files = [
      ...(manifest.data ?? []),
      ...(manifest.operators ?? []),
      ...Object.values(manifest.i18n ?? {}),
      ...Object.values(manifest.entry ?? {}),
    ];
    const pluginDir = f.put(
      id,
      manifest,
      Object.fromEntries(files.map((file) => [file, fs.readFileSync(path.join(dir, file), 'utf8')])),
    );
    if (withOverlay && manifest.class === 'script') assert.ok(packPlugin(pluginDir).wrote);
  }
  // Data-only composition omits the translation files needed by the locale test.
  const registry = withOverlay
    ? createPluginRegistry(
        {
          publicDir: path.join(f.dir, 'public'),
          packsDir: path.join(f.dir, 'packs'),
          pluginsDir: path.join(f.dir, 'plugins'),
          dataDir: path.join(ROOT, 'data'),
        },
        { scriptMode: 'sandbox', scriptHost: '127.0.0.1' },
      )
    : f.registry;
  const set = buildContentSet({
    registry,
    ids,
    version: 'act3autochess@V3_1',
    checkDataOnly: hasScript && !withOverlay,
  });
  assert.deepEqual(set.problems, []);
  return set;
}
