import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';
import { packPlugin } from '../server/plugins/pack.js';
import { zipFiles } from '../server/plugins/zip.js';
import { BUNDLE_FORMAT, BUNDLE_SCHEMA_VERSION } from '../tools/assets/plugin-bundle.mjs';
import { setupPluginAssetBundle } from '../tools/assets/plugin-bundle-install.mjs';
import { checkAssetsLock } from '../tools/asset-sync/check.mjs';
import { pullAssets } from '../tools/asset-sync/pull.mjs';
import { impact } from '../.agents/skills/hsr-character-plugin/scripts/check-plugin-impact.mjs';
import { verifyPlugins } from '../.agents/skills/hsr-character-plugin/scripts/verify-plugin.mjs';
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

function makeWorkspace(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-asset-sync-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const gameRoot = path.join(base, 'game');
  const assetsRoot = path.join(base, 'assets-repo');
  fs.mkdirSync(gameRoot, { recursive: true });
  fs.mkdirSync(assetsRoot, { recursive: true });
  fs.writeFileSync(
    path.join(gameRoot, 'package.json'),
    JSON.stringify({ name: 'test-game', version: '0.4.0' }, null, 2),
  );
  return { base, gameRoot, assetsRoot };
}

function makeMarch7Manifest(version, extra = {}) {
  return {
    manifest: 2,
    id: 'hsr-march-test',
    name: { zh: '测试三月七', en: 'HSR · March 7th Test' },
    version,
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
    ...extra,
  };
}

function makeCurrencyProtocolManifest(version) {
  return {
    manifest: 2,
    id: 'currency-protocol',
    name: { zh: '货币协议', en: 'Currency Protocol' },
    version,
    app: '>=0.4.0 <0.5.0',
    api: 3,
    class: 'cosmetic',
    scope: ['room'],
    permissions: ['assets.add'],
    assets: {
      bonds: {
        bond_x_cp_test: 'assets/bonds/test.png',
      },
    },
  };
}

function buildAssetsRepoBundle(
  assetsRoot,
  pluginSpecs,
  { writeManifests = true, bundleFile = 'dist/miHoYo-Stronghold-Protocol-assets.zip' } = {},
) {
  const sorted = [...pluginSpecs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const bundlePlugins = [];
  const masterPlugins = [];
  const outerEntries = [];
  let totalFormalFiles = 0;
  let totalFormalBytes = 0;

  for (const spec of sorted) {
    const innerEntries = Object.entries(spec.files)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, data]) => ({ name, data: Buffer.isBuffer(data) ? data : Buffer.from(data) }));
    const innerZip = zipFiles(innerEntries);
    const pkgName = `${spec.id}-${spec.version}-assets.zip`;
    const formalFilesMap = Object.fromEntries(innerEntries.map((e) => [e.name, pin(e.data)]));
    const formalBytes = innerEntries.reduce((sum, e) => sum + e.data.length, 0);
    const mediaDigest = computeMediaDigest(formalFilesMap);
    totalFormalFiles += innerEntries.length;
    totalFormalBytes += formalBytes;

    bundlePlugins.push({
      id: spec.id,
      version: spec.version,
      name: spec.name || spec.id,
      package: pkgName,
      bytes: innerZip.length,
      sha256: sha256(innerZip),
      formalFiles: innerEntries.length,
      formalBytes,
    });
    masterPlugins.push({
      id: spec.id,
      version: spec.version,
      name: spec.name || spec.id,
      manifest: `manifests/plugins/${spec.id}.json`,
      package: pkgName,
      formalFiles: innerEntries.length,
      formalBytes,
      archiveFiles: 0,
      archiveBytes: 0,
      mediaDigest,
    });
    outerEntries.push({ name: pkgName, data: innerZip });

    if (writeManifests) {
      const pManifestPath = path.join(assetsRoot, 'manifests', 'plugins', `${spec.id}.json`);
      fs.mkdirSync(path.dirname(pManifestPath), { recursive: true });
      fs.writeFileSync(
        pManifestPath,
        JSON.stringify(
          {
            schemaVersion: 1,
            id: spec.id,
            version: spec.version,
            name: spec.name || spec.id,
            class: 'cosmetic',
            mediaDigest,
            formal: {
              count: innerEntries.length,
              bytes: formalBytes,
              files: formalFilesMap,
            },
            archive: { count: 0, bytes: 0, files: {} },
          },
          null,
          2,
        ),
      );
    }
  }

  const outerManifest = {
    format: BUNDLE_FORMAT,
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    gameRepo: 'Student-Institution-of-Mihoyo-Players/miHoYo-Stronghold-Protocol',
    compatibleGameVersions: '>=0.4.0 <0.5.0',
    minGameVersion: '0.4.0',
    pluginCount: bundlePlugins.length,
    plugins: bundlePlugins,
  };

  const bundleBuf = zipFiles([
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(outerManifest, null, 2)) },
    ...outerEntries,
  ]);

  const bundlePath = path.join(assetsRoot, bundleFile);
  fs.mkdirSync(path.dirname(bundlePath), { recursive: true });
  fs.writeFileSync(bundlePath, bundleBuf);

  if (writeManifests) {
    const masterPath = path.join(assetsRoot, 'manifests', 'manifest.json');
    fs.mkdirSync(path.dirname(masterPath), { recursive: true });
    fs.writeFileSync(
      masterPath,
      JSON.stringify(
        {
          schemaVersion: 1,
          format: 'stronghold-plugin-assets-index',
          bundleFilename: 'miHoYo-Stronghold-Protocol-assets.zip',
          bundleSha256: sha256(bundleBuf),
          bundleBytes: bundleBuf.length,
          game: { compatibleGameVersions: '>=0.4.0 <0.5.0', minGameVersion: '0.4.0', pluginApi: 3 },
          totals: {
            plugins: sorted.length,
            formalFiles: totalFormalFiles,
            formalBytes: totalFormalBytes,
            archiveFiles: 0,
            archiveBytes: 0,
          },
          plugins: masterPlugins,
        },
        null,
        2,
      ),
    );
  }

  return { bundlePath, bundleBuf, outerManifest };
}

function setupInitialGamePlugins(gameRoot) {
  const marchFilesV1 = {
    'assets/art/march7/avatar.png': png(4, 4, [10, 20, 30, 255]),
    'assets/spine/march7/march7.skel': skel({
      animations: {
        Idle: [['OnStart', 1.0]],
        Attack: [['OnAttack', 0.5]],
        Die: [['OnStart', 0.8]],
      },
    }),
    'assets/spine/march7/march7.atlas': Buffer.from(atlas(['march7.png'])),
    'assets/spine/march7/march7.png': png(4, 4),
  };
  const cpFilesV1 = {
    'assets/bonds/test.png': png(4, 4, [40, 50, 60, 255]),
  };

  const marchDir = writePlugin(
    path.join(gameRoot, 'plugins', 'hsr-march-test'),
    makeMarch7Manifest('1.0.4'),
    marchFilesV1,
  );
  const cpDir = writePlugin(
    path.join(gameRoot, 'plugins', 'currency-protocol'),
    makeCurrencyProtocolManifest('0.1.21'),
    cpFilesV1,
  );

  assert.equal(packPlugin(marchDir, { dataDir: path.join(REPO_ROOT, 'data') }).wrote, true);
  assert.equal(packPlugin(cpDir, { dataDir: path.join(REPO_ROOT, 'data') }).wrote, true);

  // Add unlocked/extra files on disk to verify packPlugin staging ignores them completely.
  const unlockedFile = path.join(marchDir, 'assets', 'art', 'march7', 'unlocked-archive.png');
  fs.writeFileSync(unlockedFile, Buffer.from('unlocked-archive-payload'));
  const extraUserFile = path.join(cpDir, 'notes.txt');
  fs.writeFileSync(extraUserFile, 'keep-me');

  // Seed dedicated release locks matching v1.
  const marchLock = JSON.parse(fs.readFileSync(path.join(marchDir, 'plugin.lock.json'), 'utf8'));
  fs.mkdirSync(path.join(gameRoot, 'tools', 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(gameRoot, 'tools', 'assets', 'march7-release.json'),
    JSON.stringify(
      {
        id: 'hsr-march-test',
        version: '1.0.4',
        files: Object.fromEntries(Object.entries(marchLock.files).filter(([k]) => /^(assets|fx|voice)\//.test(k))),
      },
      null,
      2,
    ),
  );
  const cpLock = JSON.parse(fs.readFileSync(path.join(cpDir, 'plugin.lock.json'), 'utf8'));
  fs.writeFileSync(
    path.join(gameRoot, 'tools', 'assets', 'currency-protocol-release.json'),
    JSON.stringify(
      {
        id: 'currency-protocol',
        version: '0.1.21',
        files: Object.fromEntries(Object.entries(cpLock.files).filter(([k]) => /^(assets|fx|voice)\//.test(k))),
      },
      null,
      2,
    ),
  );

  return { marchFilesV1, cpFilesV1, unlockedFile, extraUserFile };
}

test('assets:pull --local updates plugin.json, recomputes Spine clip data via packPlugin, refreshes both release locks, ignores unlocked disk files, and passes assets:check', async (t) => {
  const { gameRoot, assetsRoot } = makeWorkspace(t);
  const { unlockedFile, extraUserFile } = setupInitialGamePlugins(gameRoot);

  // Initialize assets git repo with NO commits first -> should fall back to commit="local".
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: assetsRoot });

  const marchFilesV2 = {
    'assets/art/march7/avatar.png': png(8, 8, [99, 88, 77, 255]),
    'assets/spine/march7/march7.skel': skel({
      animations: {
        Idle: [['OnStart', 1.25]],
        Attack: [['OnAttack', 0.75]],
        Die: [['OnStart', 0.9]],
      },
    }),
    'assets/spine/march7/march7.atlas': Buffer.from(atlas(['march7.png'])),
    'assets/spine/march7/march7.png': png(8, 8),
  };
  const cpFilesV2 = {
    'assets/bonds/test.png': png(6, 6, [11, 22, 33, 255]),
  };

  const { bundlePath } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.22', name: 'Currency Protocol', files: cpFilesV2 },
    { id: 'hsr-march-test', version: '1.0.5', name: 'HSR · March 7th Test', files: marchFilesV2 },
  ]);

  const resLocalNoCommit = await pullAssets({
    root: gameRoot,
    local: bundlePath,
    dataDir: path.join(REPO_ROOT, 'data'),
  });
  assert.equal(resLocalNoCommit.ok, true);
  assert.equal(resLocalNoCommit.commit, 'local');
  assert.equal(resLocalNoCommit.ref, 'main');
  assert.deepEqual(resLocalNoCommit.refreshedReleaseLocks.sort(), [
    'tools/assets/currency-protocol-release.json',
    'tools/assets/march7-release.json',
  ]);

  // Verify version updates, Spine clip recomputation, release locks, unlocked preservation, and assets:check.
  const marchManifest = JSON.parse(fs.readFileSync(path.join(gameRoot, 'plugins/hsr-march-test/plugin.json'), 'utf8'));
  assert.equal(marchManifest.version, '1.0.5');
  const marchLock = JSON.parse(fs.readFileSync(path.join(gameRoot, 'plugins/hsr-march-test/plugin.lock.json'), 'utf8'));
  assert.equal(marchLock.version, '1.0.5');
  assert.equal(marchLock.files['assets/art/march7/unlocked-archive.png'], undefined);
  assert.equal(marchLock.spine['assets/spine/march7/march7.skel'].animations.Idle, 1.25);
  assert.deepEqual(marchLock.spine['assets/spine/march7/march7.skel'].hits.Attack, [0.75]);

  const marchRel = JSON.parse(fs.readFileSync(path.join(gameRoot, 'tools/assets/march7-release.json'), 'utf8'));
  assert.equal(marchRel.version, '1.0.5');
  assert.equal(
    marchRel.files['assets/art/march7/avatar.png'].sha256,
    sha256(marchFilesV2['assets/art/march7/avatar.png']),
  );

  const cpRel = JSON.parse(fs.readFileSync(path.join(gameRoot, 'tools/assets/currency-protocol-release.json'), 'utf8'));
  assert.equal(cpRel.version, '0.1.22');
  assert.equal(cpRel.files['assets/bonds/test.png'].sha256, sha256(cpFilesV2['assets/bonds/test.png']));

  assert.equal(fs.readFileSync(unlockedFile, 'utf8'), 'unlocked-archive-payload');
  assert.equal(fs.readFileSync(extraUserFile, 'utf8'), 'keep-me');

  const check1 = checkAssetsLock(gameRoot);
  assert.equal(check1.ok, true, check1.errors.join('; '));

  // Now commit the assets repo -> assets:pull should record the real 40-hex commit SHA.
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: assetsRoot });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: assetsRoot });
  execFileSync('git', ['add', 'manifests'], { cwd: assetsRoot });
  execFileSync('git', ['commit', '-q', '-m', 'init manifests'], { cwd: assetsRoot });
  const headSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: assetsRoot, encoding: 'utf8' }).trim();

  const resCommitted = await pullAssets({
    root: gameRoot,
    local: bundlePath,
    dataDir: path.join(REPO_ROOT, 'data'),
  });
  assert.equal(resCommitted.commit, headSha);
  const rootLock = JSON.parse(fs.readFileSync(path.join(gameRoot, 'assets.lock.json'), 'utf8'));
  assert.equal(rootLock.commit, headSha);
  assert.deepEqual(Object.keys(rootLock.plugins), ['currency-protocol', 'hsr-march-test']);
  assert.equal(checkAssetsLock(gameRoot).ok, true);
});

test('assets:pull --local rejects untrusted standalone ZIPs or manifest mismatches with SYNC_UNTRUSTED_LOCAL_BUNDLE', async (t) => {
  const { base, gameRoot, assetsRoot } = makeWorkspace(t);
  const { marchFilesV1, cpFilesV1 } = setupInitialGamePlugins(gameRoot);

  const { bundleBuf } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.21', files: cpFilesV1 },
    { id: 'hsr-march-test', version: '1.0.4', files: marchFilesV1 },
  ]);

  // Standalone copy without manifests/ beside or above it.
  const standalonePath = path.join(base, 'untrusted', 'standalone-bundle.zip');
  fs.mkdirSync(path.dirname(standalonePath), { recursive: true });
  fs.writeFileSync(standalonePath, bundleBuf);

  await assert.rejects(
    () => pullAssets({ root: gameRoot, local: standalonePath, dataDir: path.join(REPO_ROOT, 'data') }),
    (err) => err.code === 'SYNC_UNTRUSTED_LOCAL_BUNDLE',
  );

  // Tamper manifests/manifest.json bundleSha256 in assetsRoot -> must reject.
  const masterPath = path.join(assetsRoot, 'manifests', 'manifest.json');
  const master = JSON.parse(fs.readFileSync(masterPath, 'utf8'));
  master.bundleSha256 = '0'.repeat(64);
  fs.writeFileSync(masterPath, JSON.stringify(master, null, 2));

  await assert.rejects(
    () =>
      pullAssets({
        root: gameRoot,
        local: path.join(assetsRoot, 'dist', 'miHoYo-Stronghold-Protocol-assets.zip'),
        dataDir: path.join(REPO_ROOT, 'data'),
      }),
    (err) => err.code === 'SYNC_UNTRUSTED_LOCAL_BUNDLE',
  );
});

test('assets:pull --tag fetches release via injectable fetcher, rejects floating latest, and cleans stage cache', async (t) => {
  const { gameRoot, assetsRoot } = makeWorkspace(t);
  const { cpFilesV1 } = setupInitialGamePlugins(gameRoot);

  await assert.rejects(
    () => pullAssets({ root: gameRoot, tag: 'latest' }),
    (err) => err.code === 'SYNC_FLOATING_TAG',
  );
  await assert.rejects(
    () => pullAssets({ root: gameRoot, tag: '' }),
    (err) => err.code === 'SYNC_FLOATING_TAG',
  );

  const marchFilesV2 = {
    'assets/art/march7/avatar.png': png(6, 6, [12, 34, 56, 255]),
    'assets/spine/march7/march7.skel': skel(),
    'assets/spine/march7/march7.atlas': Buffer.from(atlas(['march7.png'])),
    'assets/spine/march7/march7.png': png(6, 6),
  };
  const { bundleBuf } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.21', files: cpFilesV1 },
    { id: 'hsr-march-test', version: '1.0.5', files: marchFilesV2 },
  ]);

  const requested = [];
  const fakeSha = 'a'.repeat(40);
  const res = await pullAssets({
    root: gameRoot,
    tag: 'v0.4.0-assets.2',
    dataDir: path.join(REPO_ROOT, 'data'),
    downloadRelease: async ({ destDir, filename }) => {
      const target = path.join(destDir, filename);
      fs.writeFileSync(target, bundleBuf);
      return target;
    },
    resolveTagCommit: async () => fakeSha,
    fetchManifest: async ({ commit, file }) => {
      assert.equal(commit, fakeSha);
      requested.push(file);
      return JSON.parse(fs.readFileSync(path.join(assetsRoot, file), 'utf8'));
    },
  });

  assert.deepEqual(requested.sort(), [
    'manifests/manifest.json',
    'manifests/plugins/currency-protocol.json',
    'manifests/plugins/hsr-march-test.json',
  ]);
  assert.equal(res.ok, true);
  assert.equal(res.ref, 'v0.4.0-assets.2');
  assert.equal(res.commit, fakeSha);
  assert.equal(checkAssetsLock(gameRoot).ok, true);

  // Verify temp staging dirs under .cache/asset-sync/ were cleaned up.
  const syncCache = path.join(gameRoot, '.cache', 'asset-sync');
  const leftover = fs.existsSync(syncCache) ? fs.readdirSync(syncCache) : [];
  assert.deepEqual(leftover, []);
});

test('assets:pull --tag rejects an unrelated valid ZIP and mismatched commit manifests before applying anything', async (t) => {
  const { gameRoot, assetsRoot } = makeWorkspace(t);
  const { cpFilesV1, marchFilesV1 } = setupInitialGamePlugins(gameRoot);
  const specs = [
    { id: 'currency-protocol', version: '0.1.21', files: cpFilesV1 },
    { id: 'hsr-march-test', version: '1.0.4', files: marchFilesV1 },
  ];
  const { bundleBuf } = buildAssetsRepoBundle(assetsRoot, specs);
  const other = buildAssetsRepoBundle(assetsRoot, [{ ...specs[0], version: '0.1.22' }, specs[1]], {
    writeManifests: false,
  });
  const read = (file) => JSON.parse(fs.readFileSync(path.join(assetsRoot, file), 'utf8'));
  const opts = {
    root: gameRoot,
    tag: 'v0.4.0-assets.1',
    resolveTagCommit: () => 'b'.repeat(40),
    downloadRelease: () => bundleBuf,
    fetchManifest: ({ file }) => read(file),
    packPluginFn: () => assert.fail('verification must precede repacking'),
  };
  await assert.rejects(pullAssets({ ...opts, downloadRelease: () => other.bundleBuf }), {
    code: 'SYNC_UNTRUSTED_RELEASE_BUNDLE',
    message: /bundle SHA-256/,
  });
  await assert.rejects(
    pullAssets({
      ...opts,
      fetchManifest: ({ file }) => ({ ...read(file), bundleSha256: null, bundleBytes: null }),
    }),
    { code: 'SYNC_UNTRUSTED_RELEASE_BUNDLE', message: /bundle SHA-256/ },
  );
  for (const field of ['sha256', 'mediaDigest', 'missing']) {
    await assert.rejects(
      pullAssets({
        ...opts,
        fetchManifest: ({ file }) => {
          const doc = read(file);
          if (file === 'manifests/plugins/currency-protocol.json') {
            if (field === 'missing') return null;
            if (field === 'mediaDigest') doc.mediaDigest = '0'.repeat(64);
            else doc.formal.files['assets/bonds/test.png'].sha256 = '0'.repeat(64);
          }
          return doc;
        },
      }),
      { code: 'SYNC_UNTRUSTED_RELEASE_BUNDLE', message: /currency-protocol/ },
    );
  }
  assert.equal(fs.existsSync(path.join(gameRoot, 'assets.lock.json')), false);
  assert.deepEqual(fs.readdirSync(path.join(gameRoot, '.cache', 'asset-sync')), []);
});

test('assets:check rejects a same-size media replacement even after packing at the same version', async (t) => {
  const { gameRoot, assetsRoot } = makeWorkspace(t);
  const { cpFilesV1, marchFilesV1 } = setupInitialGamePlugins(gameRoot);
  const { bundlePath } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.21', files: cpFilesV1 },
    { id: 'hsr-march-test', version: '1.0.4', files: marchFilesV1 },
  ]);
  const dataDir = path.join(REPO_ROOT, 'data');
  // Exercise an ordinary plugin with only plugin.lock.json as its authoritative lock.
  fs.unlinkSync(path.join(gameRoot, 'tools/assets/currency-protocol-release.json'));
  await pullAssets({ root: gameRoot, local: bundlePath, dataDir });
  const baseline = checkAssetsLock(gameRoot);
  assert.equal(baseline.ok, true);
  const rel = 'assets/bonds/test.png';
  assert.equal(
    baseline.lock.plugins['currency-protocol'].mediaDigest,
    computeMediaDigest({ [rel]: pin(cpFilesV1[rel]) }),
  );
  const replacement = png(4, 4, [41, 50, 60, 255]);
  assert.equal(replacement.length, cpFilesV1[rel].length);
  assert.notDeepEqual(replacement, cpFilesV1[rel]);
  const dir = path.join(gameRoot, 'plugins/currency-protocol');
  fs.writeFileSync(path.join(dir, rel), replacement);
  assert.equal(packPlugin(dir, { dataDir }).wrote, true);
  const result = checkAssetsLock(gameRoot);
  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /currency-protocol.*mediaDigest/);
});

test('assets:pull --dry-run writes nothing and assets:check catches tampering, version drift, and missing plugin entries', async (t) => {
  const { gameRoot, assetsRoot } = makeWorkspace(t);
  const { cpFilesV1, marchFilesV1 } = setupInitialGamePlugins(gameRoot);

  // First baseline pull on v1.
  const { bundlePath: v1Bundle } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.21', files: cpFilesV1 },
    { id: 'hsr-march-test', version: '1.0.4', files: marchFilesV1 },
  ]);
  await pullAssets({ root: gameRoot, local: v1Bundle, dataDir: path.join(REPO_ROOT, 'data') });

  const lockBefore = fs.readFileSync(path.join(gameRoot, 'assets.lock.json'), 'utf8');

  // Prepare v2 bundle and run --dry-run.
  const cpFilesV2 = { 'assets/bonds/test.png': png(10, 10, [1, 2, 3, 255]) };
  const { bundlePath: v2Bundle } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.22', files: cpFilesV2 },
    { id: 'hsr-march-test', version: '1.0.4', files: marchFilesV1 },
  ]);

  const dry = await pullAssets({
    root: gameRoot,
    local: v2Bundle,
    dryRun: true,
    dataDir: path.join(REPO_ROOT, 'data'),
  });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.changedPlugins.length, 1);
  assert.equal(dry.changedPlugins[0].id, 'currency-protocol');
  assert.equal(fs.readFileSync(path.join(gameRoot, 'assets.lock.json'), 'utf8'), lockBefore);
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(gameRoot, 'plugins/currency-protocol/plugin.json'), 'utf8')).version,
    '0.1.21',
  );

  // Now check failures caught by assets:check.
  const cpPng = path.join(gameRoot, 'plugins/currency-protocol/assets/bonds/test.png');
  const origPng = fs.readFileSync(cpPng);
  fs.writeFileSync(cpPng, Buffer.from('corrupted'));
  assert.equal(checkAssetsLock(gameRoot).ok, false);
  fs.writeFileSync(cpPng, origPng);
  assert.equal(checkAssetsLock(gameRoot).ok, true);

  // The same locked plugin only becomes first-party when tracked by the game repository.
  execFileSync('git', ['init', '-q'], { cwd: gameRoot });
  const extraPluginDir = writePlugin(
    path.join(gameRoot, 'plugins', 'hsr-extra-test'),
    {
      manifest: 2,
      id: 'hsr-extra-test',
      name: { zh: '额外', en: 'Extra' },
      version: '1.0.0',
      app: '>=0.4.0 <0.5.0',
      api: 3,
      class: 'cosmetic',
      scope: ['room'],
      permissions: ['assets.add'],
      assets: { ui: { icon: 'assets/art/icon.png' } },
    },
    { 'assets/art/icon.png': png(2, 2) },
  );
  assert.equal(packPlugin(extraPluginDir, { dataDir: path.join(REPO_ROOT, 'data') }).wrote, true);
  const withAddon = checkAssetsLock(gameRoot);
  assert.equal(withAddon.ok, true, withAddon.errors.join('; '));
  assert.equal(withAddon.summary.plugins, 2);
  await pullAssets({ root: gameRoot, local: v1Bundle, dataDir: path.join(REPO_ROOT, 'data') });
  execFileSync('git', ['add', '--', 'plugins/hsr-extra-test/plugin.lock.json'], { cwd: gameRoot });
  const driftRes = checkAssetsLock(gameRoot);
  assert.equal(driftRes.ok, false);
  assert.ok(driftRes.errors.some((e) => e.includes('hsr-extra-test') && e.includes('missing from assets.lock.json')));
  execFileSync('git', ['rm', '--cached', '-q', '--', 'plugins/hsr-extra-test/plugin.lock.json'], { cwd: gameRoot });
  fs.rmSync(extraPluginDir, { recursive: true, force: true });

  // CLI smoke check for check.mjs and pull.mjs.
  const cliPull = spawnSync(
    process.execPath,
    [path.join(REPO_ROOT, 'tools/asset-sync/pull.mjs'), '--root', gameRoot, '--local', v2Bundle, '--dry-run'],
    { encoding: 'utf8' },
  );
  assert.equal(cliPull.status, 0, cliPull.stderr);
  assert.match(cliPull.stdout, /assets:pull \(dry-run\) OK/);

  const cliCheck = spawnSync(
    process.execPath,
    [path.join(REPO_ROOT, 'tools/asset-sync/check.mjs'), '--root', gameRoot],
    {
      encoding: 'utf8',
    },
  );
  assert.equal(cliCheck.status, 0, cliCheck.stderr);
  assert.match(cliCheck.stdout, /assets:check OK/);
});

test('assets:pull preserves Prettier formatting of plugin.json (e.g. single-line arrays) when bumping version', async (t) => {
  const { gameRoot, assetsRoot } = makeWorkspace(t);
  const { marchFilesV1 } = setupInitialGamePlugins(gameRoot);

  // Format both plugin.json files with the repo Prettier config (producing single-line "scope": ["room"]).
  const prettierOpts = {
    ...(await prettier.resolveConfig(path.join(REPO_ROOT, 'package.json'))),
    parser: 'json',
  };
  for (const id of ['hsr-march-test', 'currency-protocol']) {
    const manifestPath = path.join(gameRoot, 'plugins', id, 'plugin.json');
    const formatted = await prettier.format(fs.readFileSync(manifestPath, 'utf8'), prettierOpts);
    assert.match(formatted, /"scope": \["room"\]/);
    fs.writeFileSync(manifestPath, formatted);
    assert.equal(packPlugin(path.join(gameRoot, 'plugins', id), { dataDir: path.join(REPO_ROOT, 'data') }).wrote, true);
  }

  const cpFilesV2 = { 'assets/bonds/test.png': png(12, 12, [7, 8, 9, 255]) };
  const marchFilesV2 = {
    ...marchFilesV1,
    'assets/art/march7/avatar.png': png(12, 12, [9, 8, 7, 255]),
  };
  const { bundlePath } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'currency-protocol', version: '0.1.22', files: cpFilesV2 },
    { id: 'hsr-march-test', version: '1.0.5', files: marchFilesV2 },
  ]);

  const res = await pullAssets({
    root: gameRoot,
    local: bundlePath,
    dataDir: path.join(REPO_ROOT, 'data'),
  });
  assert.equal(res.ok, true);

  for (const [id, expectedVersion] of [
    ['currency-protocol', '0.1.22'],
    ['hsr-march-test', '1.0.5'],
  ]) {
    const updatedText = fs.readFileSync(path.join(gameRoot, 'plugins', id, 'plugin.json'), 'utf8');
    assert.match(updatedText, new RegExp(`"version": "${expectedVersion}"`));
    assert.match(updatedText, /"scope": \["room"\]/);
    assert.equal(await prettier.check(updatedText, prettierOpts), true, `${id}/plugin.json must remain Prettier-clean`);
  }
});

test('assets:pull packs required script dependencies before alphabetically earlier dependents', async (t) => {
  const { gameRoot, assetsRoot } = makeWorkspace(t);
  const { cpFilesV1 } = setupInitialGamePlugins(gameRoot);
  fs.rmSync(path.join(gameRoot, 'plugins', 'hsr-march-test'), { recursive: true, force: true });
  fs.rmSync(path.join(gameRoot, 'tools', 'assets', 'march7-release.json'), { force: true });

  // zzz-script-dep is a script plugin sorting alphabetically AFTER aaa-dependent.
  const depFiles = { 'assets/art/dep.png': png(8, 8, [10, 20, 30, 255]) };
  const depDir = writePlugin(
    path.join(gameRoot, 'plugins', 'zzz-script-dep'),
    {
      $schema: '../../schemas/plugin.schema.json',
      manifest: 2,
      id: 'zzz-script-dep',
      name: 'ZZZ Script Dep',
      version: '1.0.0',
      app: '>=0.4.0 <0.5.0',
      api: 3,
      class: 'script',
      scope: ['room'],
      permissions: ['sim.code', 'assets.add'],
      entry: { sim: 'sim/index.js' },
      assets: { bonds: { bond_x_zzz_script_dep_test: 'assets/art/dep.png' } },
    },
    {
      'sim/index.js': 'export default function setup() {}\n',
      ...depFiles,
    },
  );
  const depPack = packPlugin(depDir, { dataDir: path.join(REPO_ROOT, 'data') });
  assert.equal(depPack.wrote, true, JSON.stringify(depPack.build));

  // aaa-dependent has an operator trait so checkPluginFolder composes its required plugins.
  const clientFiles = { 'assets/art/client.png': png(8, 8, [30, 40, 50, 255]) };
  const clientDir = writePlugin(
    path.join(gameRoot, 'plugins', 'aaa-dependent'),
    {
      $schema: '../../schemas/plugin.schema.json',
      manifest: 2,
      id: 'aaa-dependent',
      name: 'AAA Dependent',
      version: '1.0.0',
      app: '>=0.4.0 <0.5.0',
      api: 3,
      class: 'content',
      scope: ['room'],
      requires: { 'currency-protocol': '^0.1.21', 'zzz-script-dep': '^1.0.0' },
      permissions: ['data.add', 'dsl', 'assets.add'],
      operators: ['data/operator.json'],
      assets: { bonds: { bond_x_aaa_dependent_test: 'assets/art/client.png' } },
    },
    {
      'data/operator.json': JSON.stringify(
        {
          op: 1,
          charId: 'char_x_aaa_dependent_one',
          name: 'AAA',
          position: 'MELEE',
          profession: 'WARRIOR',
          subProfessionId: 'fighter',
          rarity: 6,
          as: 'chess',
          chess: { tier: 1, bonds: ['yanShip'] },
          forms: {
            normal: { stats: { maxHp: 1000, atk: 200, def: 100, aspd: 100, bat: 1, blockCnt: 1 }, rangeGrid: [[0, 0]] },
            elite: { stats: { maxHp: 1200, atk: 240, def: 120, aspd: 100, bat: 1, blockCnt: 1 }, rangeGrid: [[0, 0]] },
          },
          skills: [
            {
              skillId: 'skx_aaa_dependent_skill',
              name: 'AAA Skill',
              desc: 'test',
              skillType: 'AUTO',
              spType: 'INCREASE_WITH_TIME',
              duration: 0,
              spCost: 10,
              initSp: 0,
              default: true,
            },
          ],
          trait: {
            desc: '测试特性',
            dsl: { dsl: 1, meta: { on: [{ when: 'gain', do: [{ funds: { amount: 1 } }] }] } },
          },
          kit: 'generic',
          art: { ref: 'char_140_whitew' },
        },
        null,
        2,
      ),
      ...clientFiles,
    },
  );
  const clientPack = packPlugin(clientDir, { dataDir: path.join(REPO_ROOT, 'data') });
  assert.equal(clientPack.wrote, true, JSON.stringify(clientPack.build));
  assert.deepEqual(clientPack.check?.problems, [], JSON.stringify(clientPack.check?.issues));

  const { bundlePath } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'aaa-dependent', version: '1.0.0', files: clientFiles },
    { id: 'currency-protocol', version: '0.1.21', files: cpFilesV1 },
    { id: 'zzz-script-dep', version: '1.0.0', files: depFiles },
  ]);

  const res = await pullAssets({
    root: gameRoot,
    local: bundlePath,
    dataDir: path.join(REPO_ROOT, 'data'),
  });
  assert.equal(res.ok, true);
  assert.equal(checkAssetsLock(gameRoot).ok, true);
});

function setupVerifyCheckout(t, { version = '1.0.0', commitAssetsLock = false } = {}) {
  const { gameRoot, assetsRoot } = makeWorkspace(t);
  fs.mkdirSync(path.join(gameRoot, 'test', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(gameRoot, 'test', 'plugins', 'march-test.test.js'), '// stub\n');

  const mediaFiles = {
    'assets/art/march7/avatar.png': png(),
    'assets/spine/march7/march7.skel': skel(),
    'assets/spine/march7/march7.atlas': atlas(['march7.png']),
    'assets/spine/march7/march7.png': png(),
  };
  const pluginDir = path.join(gameRoot, 'plugins', 'hsr-march-test');
  writePlugin(pluginDir, makeMarch7Manifest(version), {
    'README.md': '# March 7th Test\n',
    ...mediaFiles,
  });
  const packed = packPlugin(pluginDir, { dataDir: path.join(REPO_ROOT, 'data') });
  assert.equal(packed.wrote, true);
  // Remove installed media to simulate a clean git checkout without preinstalled media.
  fs.rmSync(path.join(pluginDir, 'assets'), { recursive: true, force: true });

  if (commitAssetsLock) {
    fs.writeFileSync(
      path.join(gameRoot, 'assets.lock.json'),
      JSON.stringify({
        schemaVersion: 1,
        assetsRepo: 'test/assets',
        ref: 'v0.0.1',
        commit: '0'.repeat(40),
        plugins: {},
      }),
    );
  }
  const git = (...args) =>
    execFileSync('git', ['-C', gameRoot, ...args], {
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
      stdio: 'pipe',
    });
  git('init');
  git('add', '.');
  git('commit', '-m', 'init clean checkout');
  return { gameRoot, assetsRoot, pluginDir, mediaFiles };
}

test('verify-plugin --bundlePath succeeds on a clean checkout with root-lock-only drift and recomputes impact', async (t) => {
  const { gameRoot, assetsRoot, mediaFiles } = setupVerifyCheckout(t, { version: '1.0.0', commitAssetsLock: true });
  const { bundlePath } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'hsr-march-test', version: '1.0.0', files: mediaFiles },
  ]);

  const prevCwd = process.cwd();
  process.chdir(gameRoot);
  t.after(() => process.chdir(prevCwd));

  // Confirm initial clean checkout has missing locked media and no stale pins.
  const before = impact(['hsr-march-test']);
  assert.equal(before.plugins[0].stale.length, 0);
  assert.equal(before.plugins[0].absent.length, 4);

  const calls = [];
  const { report, dryRun } = await verifyPlugins(['--bundlePath', bundlePath, 'hsr-march-test'], {
    cwd: gameRoot,
    log() {},
    warn() {},
    async run(...args) {
      calls.push(args);
      if (args[0] === 'tools/setup.mjs') {
        await setupPluginAssetBundle(gameRoot, args[args.indexOf('--plugin-assets') + 1], { appVersion: '0.4.0' });
      }
    },
    async runCapture(...args) {
      calls.push(args);
      assert.equal(args[0], 'tools/asset-sync/pull.mjs');
      assert.ok(args.includes('--dry-run') && args.includes('--json'));
      const res = await pullAssets({
        root: gameRoot,
        local: args[args.indexOf('--local') + 1],
        dryRun: true,
        dataDir: path.join(REPO_ROOT, 'data'),
      });
      return JSON.stringify(res);
    },
  });

  assert.equal(dryRun.ok, true);
  assert.deepEqual(dryRun.changedPlugins, []);
  assert.equal(dryRun.assetsLockChanged, true, 'root assets.lock.json drift alone is allowed');
  assert.equal(report.plugins[0].absent.length, 0, 'impact report was recomputed after bundle install');
  assert.equal(report.plugins[0].stale.length, 0);
  assert.ok(calls.some((c) => c[0] === 'tools/plugin.mjs' && c[1] === 'check' && c[2] === 'hsr-march-test'));
});

test('verify-plugin --bundlePath keeps stale source pins fatal in a clean checkout', async (t) => {
  const { gameRoot, assetsRoot, pluginDir, mediaFiles } = setupVerifyCheckout(t, { version: '1.0.0' });
  const { bundlePath } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'hsr-march-test', version: '1.0.0', files: mediaFiles },
  ]);
  // Edit tracked source without repacking plugin.lock.json -> stale pin.
  fs.writeFileSync(path.join(pluginDir, 'README.md'), '# Edited without repacking\n');

  const prevCwd = process.cwd();
  process.chdir(gameRoot);
  t.after(() => process.chdir(prevCwd));

  let setupRan = false;
  await assert.rejects(
    verifyPlugins(['--bundlePath', bundlePath, 'hsr-march-test'], {
      cwd: gameRoot,
      log() {},
      warn() {},
      async run(...args) {
        if (args[0] === 'tools/setup.mjs') setupRan = true;
      },
      async runCapture() {
        throw Error('pull dry-run should not run when source pins are stale');
      },
    }),
    /Stale source pins: hsr-march-test stale pins: README\.md/,
  );
  assert.equal(setupRan, false, 'stale source pins fail before installing the bundle');
});

test('verify-plugin --bundlePath fails on version-only drift reported by assets:pull --dry-run --json', async (t) => {
  const { gameRoot, assetsRoot, mediaFiles } = setupVerifyCheckout(t, { version: '1.0.0', commitAssetsLock: true });
  // Identical media files, but bundle bumps plugin version 1.0.0 -> 1.0.1 (version-only drift).
  const { bundlePath } = buildAssetsRepoBundle(assetsRoot, [
    { id: 'hsr-march-test', version: '1.0.1', files: mediaFiles },
  ]);

  const prevCwd = process.cwd();
  process.chdir(gameRoot);
  t.after(() => process.chdir(prevCwd));

  await assert.rejects(
    verifyPlugins(['--bundlePath', bundlePath, 'hsr-march-test'], {
      cwd: gameRoot,
      log() {},
      warn() {},
      async run(...args) {
        if (args[0] === 'tools/setup.mjs') {
          await setupPluginAssetBundle(gameRoot, args[args.indexOf('--plugin-assets') + 1], { appVersion: '0.4.0' });
        }
      },
      async runCapture(...args) {
        const res = await pullAssets({
          root: gameRoot,
          local: args[args.indexOf('--local') + 1],
          dryRun: true,
          dataDir: path.join(REPO_ROOT, 'data'),
        });
        return JSON.stringify(res);
      },
    }),
    /V5 asset bundle drift detected in assets:pull --dry-run: hsr-march-test@1\.0\.0 -> 1\.0\.1/,
  );
});
