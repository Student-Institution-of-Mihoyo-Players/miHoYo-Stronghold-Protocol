import { packPlugin } from '../../server/plugins/pack.js';
import { createPluginRegistry } from '../../server/plugins/registry.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../../server/data.js';
import { buildContentSet } from '../../server/plugins/contentSet.js';

const rosterManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugins/currency-roster-test/plugin.json'), 'utf8'));
export const rosterRewards = Object.keys(rosterManifest.requires).filter((id) => id !== 'currency-protocol');
const BASE_IDS = ['currency-protocol', 'currency-roster-test', ...rosterRewards];

let sharedRoot = null;
const staged = new Map();
const packed = new Set();
const cache = new Map();

function ensureSharedRoot() {
  if (sharedRoot) return sharedRoot;
  sharedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-currency-roster-'));
  fs.mkdirSync(path.join(sharedRoot, 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(sharedRoot, 'public', 'i18n'), { recursive: true });
  fs.mkdirSync(path.join(sharedRoot, 'packs'), { recursive: true });
  process.once('exit', () => fs.rmSync(sharedRoot, { recursive: true, force: true }));
  return sharedRoot;
}

function stagePlugin(id, withOverlay) {
  const root = ensureSharedRoot();
  let meta = staged.get(id);
  if (!meta) {
    const dir = path.join(ROOT, 'plugins', id);
    const { assets: _assets, ...manifest } = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
    manifest.permissions = manifest.permissions.filter((permission) => permission !== 'assets.add');
    const files = [
      ...(manifest.data ?? []),
      ...(manifest.operators ?? []),
      ...Object.values(manifest.i18n ?? {}),
      ...Object.values(manifest.entry ?? {}),
    ];
    const pluginDir = path.join(root, 'plugins', id);
    fs.mkdirSync(pluginDir, { recursive: true });
    fs.writeFileSync(path.join(pluginDir, 'plugin.json'), JSON.stringify(manifest, null, 2));
    for (const file of files) {
      const dst = path.join(pluginDir, file);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, fs.readFileSync(path.join(dir, file), 'utf8'));
    }
    meta = { pluginDir, isScript: manifest.class === 'script' };
    staged.set(id, meta);
  }
  if (withOverlay && meta.isScript && !packed.has(id)) {
    assert.ok(packPlugin(meta.pluginDir).wrote);
    packed.add(id);
  }
  return meta;
}

export function composed(_t, extraIds = [], withOverlay = false) {
  const ids = [...new Set([...BASE_IDS, ...extraIds])];
  const key = JSON.stringify([ids, withOverlay]);
  if (cache.has(key)) return cache.get(key);
  let hasScript = false;
  for (const id of ids) {
    if (stagePlugin(id, withOverlay).isScript) hasScript = true;
  }
  const root = ensureSharedRoot();
  const registry = createPluginRegistry(
    {
      publicDir: path.join(root, 'public'),
      packsDir: path.join(root, 'packs'),
      pluginsDir: path.join(root, 'plugins'),
      dataDir: path.join(ROOT, 'data'),
    },
    withOverlay ? { scriptMode: 'sandbox', scriptHost: '127.0.0.1' } : undefined,
  );
  const set = buildContentSet({
    registry,
    ids,
    version: 'act3autochess@V3_1',
    checkDataOnly: hasScript && !withOverlay,
  });
  assert.deepEqual(set.problems, []);
  cache.set(key, set);
  return set;
}
