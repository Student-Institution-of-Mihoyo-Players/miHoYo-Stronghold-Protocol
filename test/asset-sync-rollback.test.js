import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { packPlugin } from '../server/plugins/pack.js';
import { zipFiles } from '../server/plugins/zip.js';
import { BUNDLE_FORMAT, BUNDLE_SCHEMA_VERSION } from '../tools/assets/plugin-bundle.mjs';
import { checkAssetsLock } from '../tools/asset-sync/check.mjs';
import { pullAssets } from '../tools/asset-sync/pull.mjs';
import { atlas, png, skel, writePlugin } from './helpers/pluginFixtures.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const pin = (buf) => ({ bytes: buf.length, sha256: sha256(buf) });

function computeMediaDigest(formalFiles) {
  const rows = Object.entries(formalFiles)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([rel, meta]) => [rel, meta.sha256, meta.bytes]);
  return sha256(Buffer.from(JSON.stringify(rows)));
}

function snapshotTree(rootDir) {
  const out = {};
  const walk = (abs, rel) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (entry.name === '.cache') continue;
      const nextAbs = path.join(abs, entry.name);
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(nextAbs, nextRel);
      else if (entry.isFile()) out[nextRel] = sha256(fs.readFileSync(nextAbs));
    }
  };
  walk(rootDir, '');
  return out;
}

function buildBundleAndManifests(assetsRoot, pluginSpecs) {
  const sorted = [...pluginSpecs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const bundlePlugins = [];
  const masterPlugins = [];
  const outerEntries = [];
  let totalFiles = 0;
  let totalBytes = 0;

  for (const spec of sorted) {
    const innerEntries = Object.entries(spec.files)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, data]) => ({ name, data: Buffer.isBuffer(data) ? data : Buffer.from(data) }));
    const innerZip = zipFiles(innerEntries);
    const pkgName = `${spec.id}-${spec.version}-assets.zip`;
    const formalFilesMap = Object.fromEntries(innerEntries.map((e) => [e.name, pin(e.data)]));
    const formalBytes = innerEntries.reduce((sum, e) => sum + e.data.length, 0);
    const mediaDigest = computeMediaDigest(formalFilesMap);
    totalFiles += innerEntries.length;
    totalBytes += formalBytes;

    bundlePlugins.push({
      id: spec.id,
      version: spec.version,
      name: spec.id,
      package: pkgName,
      bytes: innerZip.length,
      sha256: sha256(innerZip),
      formalFiles: innerEntries.length,
      formalBytes,
    });
    masterPlugins.push({
      id: spec.id,
      version: spec.version,
      name: spec.id,
      manifest: `manifests/plugins/${spec.id}.json`,
      package: pkgName,
      formalFiles: innerEntries.length,
      formalBytes,
      archiveFiles: 0,
      archiveBytes: 0,
      mediaDigest,
    });
    outerEntries.push({ name: pkgName, data: innerZip });

    const pmPath = path.join(assetsRoot, 'manifests', 'plugins', `${spec.id}.json`);
    fs.mkdirSync(path.dirname(pmPath), { recursive: true });
    fs.writeFileSync(
      pmPath,
      JSON.stringify({
        schemaVersion: 1,
        id: spec.id,
        version: spec.version,
        name: spec.id,
        class: 'cosmetic',
        mediaDigest,
        formal: { count: innerEntries.length, bytes: formalBytes, files: formalFilesMap },
        archive: { count: 0, bytes: 0, files: {} },
      }),
    );
  }

  const outerManifest = {
    format: BUNDLE_FORMAT,
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    compatibleGameVersions: '>=0.4.0 <0.5.0',
    minGameVersion: '0.4.0',
    pluginCount: bundlePlugins.length,
    plugins: bundlePlugins,
  };
  const bundleBuf = zipFiles([
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(outerManifest)) },
    ...outerEntries,
  ]);
  const bundlePath = path.join(assetsRoot, 'dist', 'miHoYo-Stronghold-Protocol-assets.zip');
  fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
  fs.writeFileSync(bundlePath, bundleBuf);

  const masterPath = path.join(assetsRoot, 'manifests', 'manifest.json');
  fs.mkdirSync(path.dirname(masterPath), { recursive: true });
  fs.writeFileSync(
    masterPath,
    JSON.stringify({
      schemaVersion: 1,
      format: 'stronghold-plugin-assets-index',
      bundleFilename: 'miHoYo-Stronghold-Protocol-assets.zip',
      bundleSha256: sha256(bundleBuf),
      bundleBytes: bundleBuf.length,
      game: { compatibleGameVersions: '>=0.4.0 <0.5.0', minGameVersion: '0.4.0', pluginApi: 3 },
      totals: {
        plugins: sorted.length,
        formalFiles: totalFiles,
        formalBytes: totalBytes,
        archiveFiles: 0,
        archiveBytes: 0,
      },
      plugins: masterPlugins,
    }),
  );

  return bundlePath;
}

async function createBaselineRepo(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-sync-rollback-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const gameRoot = path.join(base, 'game');
  const assetsRoot = path.join(base, 'assets-repo');
  fs.mkdirSync(gameRoot, { recursive: true });
  fs.mkdirSync(assetsRoot, { recursive: true });
  fs.writeFileSync(path.join(gameRoot, 'package.json'), JSON.stringify({ name: 'test-game', version: '0.4.0' }));

  const marchV1 = {
    'assets/art/march7/avatar.png': png(4, 4, [1, 2, 3, 255]),
    'assets/spine/march7/march7.skel': skel(),
    'assets/spine/march7/march7.atlas': Buffer.from(atlas(['march7.png'])),
    'assets/spine/march7/march7.png': png(4, 4),
  };
  const cpV1 = {
    'assets/bonds/test.png': png(4, 4, [4, 5, 6, 255]),
  };

  const marchDir = writePlugin(
    path.join(gameRoot, 'plugins', 'hsr-march-test'),
    {
      manifest: 2,
      id: 'hsr-march-test',
      name: { zh: '三月七', en: 'March 7th' },
      version: '1.0.4',
      app: '>=0.4.0 <0.5.0',
      api: 3,
      class: 'cosmetic',
      scope: ['room'],
      permissions: ['assets.add'],
      assets: {
        chars: {
          char_x_hsr_march_test_one: {
            avatar: 'assets/art/march7/avatar.png',
            spine: {
              front: {
                skel: 'assets/spine/march7/march7.skel',
                atlas: 'assets/spine/march7/march7.atlas',
                textures: ['assets/spine/march7/march7.png'],
              },
            },
          },
        },
      },
    },
    marchV1,
  );
  const cpDir = writePlugin(
    path.join(gameRoot, 'plugins', 'currency-protocol'),
    {
      manifest: 2,
      id: 'currency-protocol',
      name: { zh: '货币协议', en: 'Currency Protocol' },
      version: '0.1.21',
      app: '>=0.4.0 <0.5.0',
      api: 3,
      class: 'cosmetic',
      scope: ['room'],
      permissions: ['assets.add'],
      assets: { bonds: { bond_x_cp_test: 'assets/bonds/test.png' } },
    },
    cpV1,
  );

  assert.equal(packPlugin(marchDir, { dataDir: path.join(REPO_ROOT, 'data') }).wrote, true);
  assert.equal(packPlugin(cpDir, { dataDir: path.join(REPO_ROOT, 'data') }).wrote, true);

  fs.mkdirSync(path.join(gameRoot, 'tools', 'assets'), { recursive: true });
  const marchLock = JSON.parse(fs.readFileSync(path.join(marchDir, 'plugin.lock.json'), 'utf8'));
  fs.writeFileSync(
    path.join(gameRoot, 'tools', 'assets', 'march7-release.json'),
    JSON.stringify({
      id: 'hsr-march-test',
      version: '1.0.4',
      files: Object.fromEntries(Object.entries(marchLock.files).filter(([k]) => /^(assets|fx|voice)\//.test(k))),
    }),
  );
  const cpLock = JSON.parse(fs.readFileSync(path.join(cpDir, 'plugin.lock.json'), 'utf8'));
  fs.writeFileSync(
    path.join(gameRoot, 'tools', 'assets', 'currency-protocol-release.json'),
    JSON.stringify({
      id: 'currency-protocol',
      version: '0.1.21',
      files: Object.fromEntries(Object.entries(cpLock.files).filter(([k]) => /^(assets|fx|voice)\//.test(k))),
    }),
  );

  // Add an extra unlocked file to verify it is preserved across rollbacks.
  fs.writeFileSync(path.join(marchDir, 'assets', 'art', 'march7', 'extra.png'), Buffer.from('extra-keep'));

  const v1Bundle = buildBundleAndManifests(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.21', files: cpV1 },
    { id: 'hsr-march-test', version: '1.0.4', files: marchV1 },
  ]);
  await pullAssets({ root: gameRoot, local: v1Bundle, dataDir: path.join(REPO_ROOT, 'data') });
  assert.equal(checkAssetsLock(gameRoot).ok, true);

  return { base, gameRoot, assetsRoot, marchV1, cpV1 };
}

test('rollback: packPlugin failure on corrupted Spine skeleton leaves live workspace untouched', async (t) => {
  const { gameRoot, assetsRoot, cpV1 } = await createBaselineRepo(t);
  const before = snapshotTree(gameRoot);

  const badBundle = buildBundleAndManifests(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.22', files: { ...cpV1, 'assets/bonds/test.png': png(8, 8) } },
    {
      id: 'hsr-march-test',
      version: '1.0.5',
      files: {
        'assets/art/march7/avatar.png': png(8, 8),
        'assets/spine/march7/march7.skel': Buffer.from('corrupt-spine-binary'),
        'assets/spine/march7/march7.atlas': Buffer.from(atlas(['march7.png'])),
        'assets/spine/march7/march7.png': png(8, 8),
      },
    },
  ]);

  await assert.rejects(
    () => pullAssets({ root: gameRoot, local: badBundle, dataDir: path.join(REPO_ROOT, 'data') }),
    (err) => err.code === 'SYNC_PACK_FAILED',
  );
  assert.deepEqual(snapshotTree(gameRoot), before);
  assert.equal(checkAssetsLock(gameRoot).ok, true);
});

test('rollback: checkPluginFolder failure on invalid JSON aborts in stage before touching live files', async (t) => {
  const { gameRoot, assetsRoot, marchV1, cpV1 } = await createBaselineRepo(t);
  // Write a broken JSON file into currency-protocol (simulating an invalid non-media file).
  const badJsonPath = path.join(gameRoot, 'plugins', 'currency-protocol', 'notes.json');
  fs.writeFileSync(badJsonPath, '{broken json');
  const before = snapshotTree(gameRoot);

  const v2Bundle = buildBundleAndManifests(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.22', files: { ...cpV1, 'assets/bonds/test.png': png(8, 8) } },
    { id: 'hsr-march-test', version: '1.0.5', files: { ...marchV1, 'assets/art/march7/avatar.png': png(8, 8) } },
  ]);

  await assert.rejects(
    () => pullAssets({ root: gameRoot, local: v2Bundle, dataDir: path.join(REPO_ROOT, 'data') }),
    (err) => err.code === 'SYNC_CHECK_FAILED',
  );
  assert.deepEqual(snapshotTree(gameRoot), before);
});

test('rollback: mid-apply, release-lock, and post-verify failures atomically restore all modified, added, and deleted files', async (t) => {
  const { gameRoot, assetsRoot, marchV1, cpV1 } = await createBaselineRepo(t);
  const before = snapshotTree(gameRoot);

  const v2Bundle = buildBundleAndManifests(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.22', files: { ...cpV1, 'assets/bonds/test.png': png(9, 9) } },
    { id: 'hsr-march-test', version: '1.0.5', files: { ...marchV1, 'assets/art/march7/avatar.png': png(9, 9) } },
  ]);

  // 1) Failure right after applying currency-protocol (first plugin).
  await assert.rejects(
    () =>
      pullAssets({
        root: gameRoot,
        local: v2Bundle,
        dataDir: path.join(REPO_ROOT, 'data'),
        onAfterPluginApply: (id) => {
          if (id === 'currency-protocol') throw new Error('simulated disk write failure');
        },
      }),
    /simulated disk write failure/,
  );
  assert.deepEqual(snapshotTree(gameRoot), before);
  assert.equal(checkAssetsLock(gameRoot).ok, true);

  // 2) Failure after refreshing both dedicated release locks, right before writing assets.lock.json.
  await assert.rejects(
    () =>
      pullAssets({
        root: gameRoot,
        local: v2Bundle,
        dataDir: path.join(REPO_ROOT, 'data'),
        onBeforeAssetsLock: () => {
          throw new Error('simulated failure before assets.lock.json');
        },
      }),
    /simulated failure before assets\.lock\.json/,
  );
  assert.deepEqual(snapshotTree(gameRoot), before);
  assert.equal(checkAssetsLock(gameRoot).ok, true);

  // 3) Failure after writing assets.lock.json (corrupting a file before post-sync checkAssetsLock).
  await assert.rejects(
    () =>
      pullAssets({
        root: gameRoot,
        local: v2Bundle,
        dataDir: path.join(REPO_ROOT, 'data'),
        onBeforeVerify: ({ root }) => {
          fs.writeFileSync(path.join(root, 'plugins/currency-protocol/assets/bonds/test.png'), Buffer.from('corrupt'));
        },
      }),
    (err) => err.code === 'SYNC_VERIFY_FAILED',
  );
  assert.deepEqual(snapshotTree(gameRoot), before);
  assert.equal(checkAssetsLock(gameRoot).ok, true);
});
