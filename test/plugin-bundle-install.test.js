import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zipFiles } from '../server/plugins/zip.js';
import {
  BUNDLE_FORMAT,
  BUNDLE_LIMITS,
  BUNDLE_SCHEMA_VERSION,
  BundleError,
  verifyBundlePackages,
} from '../tools/assets/plugin-bundle.mjs';
import { recoverPendingBundleTransactions, setupPluginAssetBundle } from '../tools/assets/plugin-bundle-install.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const pin = (buf) => ({ bytes: buf.length, sha256: sha256(buf) });

async function createSetupFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-bundle-install-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (rel, data = '{}') => {
    const dest = path.join(root, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
  };
  for (const dir of ['shared', 'tools/assets']) {
    fs.cpSync(path.join(REPO_ROOT, dir), path.join(root, dir), { recursive: true });
  }
  for (const rel of [
    'tools/setup.mjs',
    'tools/local-extract/expected.mjs',
    'tools/local-extract/client-candidates.json',
    'server/plugins/fxReferences.js',
    'server/plugins/artReferences.js',
    'server/plugins/zip.js',
  ]) {
    put(rel, fs.readFileSync(path.join(REPO_ROOT, rel)));
  }
  // Keep fixture hermetic by removing copied repo release locks unless explicitly written by the test.
  for (const f of ['march7-release.json', 'currency-protocol-release.json']) {
    fs.rmSync(path.join(root, 'tools/assets', f), { force: true });
  }
  put('package.json', '{"type":"module","version":"0.4.0"}');
  const setup = await import(pathToFileURL(path.join(root, 'tools/setup.mjs')).href);
  for (const name of setup.RUNTIME_PACKAGES) put(`node_modules/${name}/package.json`);
  for (const name of [...setup.VENDOR_REQUIRED, ...setup.VENDOR_OPTIONAL]) put(`public/vendor/${name}`, 'fixture');
  for (const name of setup.DATA_FILES) put(`data/${name}.json`);
  put('data/assets.json', JSON.stringify({ art: { urls: ['/assets/a.png'] }, stats: { bytes: 7 } }));
  put('public/assets/a.png', 'fixture');

  const runSetup = (args) =>
    spawnSync(process.execPath, [path.join(root, 'tools/setup.mjs'), ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: 30000,
      env: { ...process.env, NO_COLOR: '1' },
    });

  return { root, put, runSetup };
}

function addPluginFixture(put, id, version, filesMap, { releaseLock = '' } = {}) {
  const lockFiles = {};
  for (const [rel, data] of Object.entries(filesMap)) {
    lockFiles[rel] = pin(data);
  }
  const manifestText = JSON.stringify({ id, version }, null, 2);
  const localLockText = JSON.stringify({ lock: 1, id, version, files: lockFiles }, null, 2);
  put(`plugins/${id}/plugin.json`, manifestText);
  put(`plugins/${id}/plugin.lock.json`, localLockText);
  if (releaseLock) {
    put(releaseLock, JSON.stringify({ id, version, files: lockFiles }, null, 2));
  }
  const zip = zipFiles(Object.entries(filesMap).map(([name, data]) => ({ name, data })));
  return { id, version, zip, filesMap, manifestText, localLockText };
}

function createBundleFile(destPath, pluginEntries, manifestOverrides = {}) {
  const plugins = pluginEntries.map((p) => ({
    id: p.id,
    version: p.version,
    name: p.name || p.id,
    package: `${p.id}-${p.version}-assets.zip`,
    bytes: p.zip.length,
    sha256: sha256(p.zip),
    formalFiles: Object.keys(p.filesMap || {}).length,
    formalBytes: Object.values(p.filesMap || {}).reduce((sum, b) => sum + b.length, 0),
  }));
  const manifest = {
    format: BUNDLE_FORMAT,
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    compatibleGameVersions: '>=0.4.0 <0.5.0',
    minGameVersion: '0.4.0',
    pluginCount: plugins.length,
    plugins,
    ...manifestOverrides,
  };
  const buf = zipFiles([
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)) },
    ...pluginEntries.map((p) => ({ name: `${p.id}-${p.version}-assets.zip`, data: p.zip })),
  ]);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
  return { buf, manifest };
}

function setupDefaultTwoPlugins(put) {
  const mArt = Buffer.from('march7-avatar-bytes');
  const mVoice = Buffer.from('march7-voice-bytes');
  const cpBond = Buffer.from('cp-healing-bytes');
  const march = addPluginFixture(
    put,
    'hsr-march-test',
    '1.0.4',
    { 'assets/art/march7/avatar.png': mArt, 'voice/skill.ogg': mVoice },
    { releaseLock: 'tools/assets/march7-release.json' },
  );
  const cp = addPluginFixture(
    put,
    'currency-protocol',
    '0.1.21',
    { 'assets/bonds/healing.webp': cpBond },
    { releaseLock: 'tools/assets/currency-protocol-release.json' },
  );
  return { march, cp, mArt, mVoice, cpBond };
}

test('I01–I04: single-command install, idempotent re-run, --check read-only, and lock immutability', async (t) => {
  const { root, put, runSetup } = await createSetupFixture(t);
  const { march, cp, mArt, mVoice, cpBond } = setupDefaultTwoPlugins(put);
  const assetsLockBefore = JSON.stringify({ schemaVersion: 1, bundle: { sha256: '0'.repeat(64) } });
  put('assets.lock.json', assetsLockBefore);

  const bundlePath = path.join(root, 'dist', 'miHoYo-Stronghold-Protocol-assets.zip');
  createBundleFile(bundlePath, [cp, march]);

  // I03: --check verifies without writing files or caching inner ZIPs.
  const checkRes = runSetup(['--no-assets', '--no-local', '--no-scenes', '--check', '--plugin-assets', bundlePath]);
  assert.equal(checkRes.status, 0, `${checkRes.stdout}\n${checkRes.stderr}`);
  assert.match(checkRes.stdout, /Plugin asset bundle.*3 missing file\(s\) across 2 plugins/);
  assert.equal(fs.existsSync(path.join(root, 'plugins/hsr-march-test/assets/art/march7/avatar.png')), false);
  assert.equal(fs.existsSync(path.join(root, '.cache/plugin-assets')), false);

  // I01: single-command install restores all plugins & files cleanly.
  const installRes = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', bundlePath]);
  assert.equal(installRes.status, 0, `${installRes.stdout}\n${installRes.stderr}`);
  assert.match(installRes.stdout, /Plugin bundle verified: 2 plugins \(3 installed, 0 ready, 0 preserved\)/);
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/hsr-march-test/assets/art/march7/avatar.png')), mArt);
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/hsr-march-test/voice/skill.ogg')), mVoice);
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/currency-protocol/assets/bonds/healing.webp')), cpBond);

  // I04: setup never modifies plugin.json, plugin.lock.json, or assets.lock.json.
  assert.equal(fs.readFileSync(path.join(root, 'plugins/hsr-march-test/plugin.json'), 'utf8'), march.manifestText);
  assert.equal(
    fs.readFileSync(path.join(root, 'plugins/hsr-march-test/plugin.lock.json'), 'utf8'),
    march.localLockText,
  );
  assert.equal(fs.readFileSync(path.join(root, 'plugins/currency-protocol/plugin.json'), 'utf8'), cp.manifestText);
  assert.equal(
    fs.readFileSync(path.join(root, 'plugins/currency-protocol/plugin.lock.json'), 'utf8'),
    cp.localLockText,
  );
  assert.equal(fs.readFileSync(path.join(root, 'assets.lock.json'), 'utf8'), assetsLockBefore);

  // I02: re-running bundle install is idempotent (ready, 0 rewrites).
  const again = await setupPluginAssetBundle(root, bundlePath);
  assert.equal(again.status, 'ready');
  assert.equal(again.installedFiles, 0);
  assert.equal(again.readyFiles, 3);
  const againCli = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', bundlePath]);
  assert.equal(againCli.status, 0, `${againCli.stdout}\n${againCli.stderr}`);
  assert.match(againCli.stdout, /already up to date \(2 plugins, 3 ready, 0 preserved\)/);
});

test('a release install ignores unrelated locked plugins and still requires every root lock ID', async (t) => {
  const { root, put, runSetup } = await createSetupFixture(t);
  const art = Buffer.from('official');
  const official = addPluginFixture(put, 'official', '1.0.0', { 'assets/icon.png': art });
  const local = addPluginFixture(put, 'hsr-local-addon', '1.0.0', { 'assets/icon.png': Buffer.from('user') });
  put('assets.lock.json', JSON.stringify({ schemaVersion: 1, plugins: { official: {} } }));
  const bundle = path.join(root, 'official.zip');
  createBundleFile(bundle, [official]);
  const result = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', bundle]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/official/assets/icon.png')), art);
  assert.equal(fs.existsSync(path.join(root, 'plugins/hsr-local-addon/assets')), false);
  assert.equal(
    fs.readFileSync(path.join(root, 'plugins/hsr-local-addon/plugin.lock.json'), 'utf8'),
    local.localLockText,
  );

  put('assets.lock.json', JSON.stringify({ schemaVersion: 1, plugins: { official: {}, 'another-official': {} } }));
  await assert.rejects(
    setupPluginAssetBundle(root, bundle),
    (err) => err.code === 'BUNDLE_INCOMPATIBLE' && err.details.missing.join() === 'another-official',
  );
});

test('I05–I10: renamed bundle, dir detection, multiple bundles, legacy fallback, duplicate target, and no corrupt fallback', async (t) => {
  const { root, put, runSetup } = await createSetupFixture(t);
  const { march, cp, mArt } = setupDefaultTwoPlugins(put);

  // I05: renamed bundle installs cleanly.
  const renamed = path.join(root, 'downloads', 'my-custom-pack.zip');
  createBundleFile(renamed, [cp, march]);
  const r05 = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', renamed]);
  assert.equal(r05.status, 0, `${r05.stdout}\n${r05.stderr}`);
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/hsr-march-test/assets/art/march7/avatar.png')), mArt);

  // Clean media for next checks.
  fs.rmSync(path.join(root, 'plugins/hsr-march-test/assets'), { recursive: true, force: true });
  fs.rmSync(path.join(root, 'plugins/hsr-march-test/voice'), { recursive: true, force: true });
  fs.rmSync(path.join(root, 'plugins/currency-protocol/assets'), { recursive: true, force: true });

  // I06: directory containing unique bundle auto-detects and installs (even alongside loose single zips).
  const oneBundleDir = path.join(root, 'dir-one');
  createBundleFile(path.join(oneBundleDir, 'anything.zip'), [cp, march]);
  fs.writeFileSync(path.join(oneBundleDir, 'currency-protocol-0.1.21-assets.zip'), cp.zip);
  const r06 = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', oneBundleDir]);
  assert.equal(r06.status, 0, `${r06.stdout}\n${r06.stderr}`);
  assert.match(r06.stdout, /verified & installed/);

  // I07: directory with multiple bundles fails with BUNDLE_MULTIPLE_FOUND.
  const multiDir = path.join(root, 'dir-multi');
  createBundleFile(path.join(multiDir, 'b1.zip'), [cp, march]);
  createBundleFile(path.join(multiDir, 'b2.zip'), [cp, march]);
  const r07 = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', multiDir]);
  assert.equal(r07.status, 1);
  assert.match(r07.stdout, /\[BUNDLE_MULTIPLE_FOUND\]/);

  // I08: directory with 0 bundles falls back to legacy per-plugin install with Chinese summary.
  fs.rmSync(path.join(root, 'plugins/currency-protocol/assets'), { recursive: true, force: true });
  const legacyDir = path.join(root, 'dir-legacy');
  fs.mkdirSync(legacyDir);
  fs.writeFileSync(path.join(legacyDir, 'currency-protocol-0.1.21-assets.zip'), cp.zip);
  const r08 = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', legacyDir]);
  assert.equal(r08.status, 0, `${r08.stdout}\n${r08.stderr}`);
  assert.match(r08.stdout, /插件素材 currency-protocol\s+已校验并从 ZIP 安装/);

  // I09: mixing bundle + single-plugin ZIP targeting overlapping plugin fails with BUNDLE_DUPLICATE_TARGET.
  const r09 = runSetup([
    '--no-assets',
    '--no-local',
    '--no-scenes',
    '--plugin-assets',
    renamed,
    '--plugin-assets',
    path.join(legacyDir, 'currency-protocol-0.1.21-assets.zip'),
  ]);
  assert.equal(r09.status, 1);
  assert.match(r09.stdout, /\[BUNDLE_DUPLICATE_TARGET\]/);

  // I10: corrupted bundle manifest does NOT fall back to single-plugin heuristic.
  const corruptPath = path.join(root, 'currency-protocol-0.1.21-assets.zip');
  fs.writeFileSync(
    corruptPath,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from('{bad-json') },
      { name: 'currency-protocol-0.1.21-assets.zip', data: cp.zip },
    ]),
  );
  const r10 = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', corruptPath]);
  assert.equal(r10.status, 1);
  assert.match(r10.stdout, /\[BUNDLE_MANIFEST_INVALID\]/);
});

test('I11–I18: all 5 verification layers reject oversize, incompatible, missing, tampered, and lock-mismatched bundles before any write', async (t) => {
  const { root, put, runSetup } = await createSetupFixture(t);
  const { march, cp } = setupDefaultTwoPlugins(put);

  // I11: >200 MiB sparse bundle fails with BUNDLE_INVALID_FORMAT.
  const sparseOversize = path.join(root, 'oversize-bundle.zip');
  const smallZip = zipFiles([{ name: 'manifest.json', data: Buffer.from('{}') }]);
  const endAt = smallZip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const shift = BUNDLE_LIMITS.maxBundleBytes + 4096;
  const shifted = Buffer.from(smallZip);
  shifted.writeUInt32LE((shifted.readUInt32LE(endAt + 16) + shift) >>> 0, endAt + 16);
  const fd = fs.openSync(sparseOversize, 'w');
  try {
    fs.writeSync(fd, shifted, 0, shifted.length, shift);
  } finally {
    fs.closeSync(fd);
  }
  const r11a = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', sparseOversize]);
  assert.equal(r11a.status, 1);
  assert.match(r11a.stdout, /\[BUNDLE_INVALID_FORMAT\]/);

  // I11b: non-2-layer fails with BUNDLE_INVALID_FORMAT.
  const non2Layer = path.join(root, 'non2layer.zip');
  fs.writeFileSync(
    non2Layer,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from('{}') },
      { name: 'nested/a.zip', data: cp.zip },
    ]),
  );
  await assert.rejects(
    setupPluginAssetBundle(root, non2Layer),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INVALID_FORMAT',
  );

  // I12: incompatible game version fails with BUNDLE_INCOMPATIBLE.
  const incompatPath = path.join(root, 'incompat.zip');
  createBundleFile(incompatPath, [cp, march], { compatibleGameVersions: '>=0.5.0 <0.6.0' });
  const r12 = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', incompatPath]);
  assert.equal(r12.status, 1);
  assert.match(r12.stdout, /\[BUNDLE_INCOMPATIBLE\]/);

  // I13: missing expected first-party locked-media plugin fails with BUNDLE_INCOMPATIBLE.
  const partialBundle = path.join(root, 'missing-plugin.zip');
  createBundleFile(partialBundle, [cp]);
  await assert.rejects(
    setupPluginAssetBundle(root, partialBundle),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INCOMPATIBLE',
  );

  // I14: inner ZIP SHA-256 mismatch fails with BUNDLE_PACKAGE_HASH_MISMATCH.
  const badHashPath = path.join(root, 'bad-hash.zip');
  const { manifest: m14 } = createBundleFile(badHashPath, [cp, march]);
  m14.plugins[0].sha256 = 'f'.repeat(64);
  fs.writeFileSync(
    badHashPath,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from(JSON.stringify(m14)) },
      { name: cp.id + '-' + cp.version + '-assets.zip', data: cp.zip },
      { name: march.id + '-' + march.version + '-assets.zip', data: march.zip },
    ]),
  );
  const r14 = runSetup(['--no-assets', '--no-local', '--no-scenes', '--plugin-assets', badHashPath]);
  assert.equal(r14.status, 1);
  assert.match(r14.stdout, /\[BUNDLE_PACKAGE_HASH_MISMATCH\]/);

  // I15: missing or orphan inner ZIP fails with BUNDLE_PACKAGE_MISSING.
  const missingInnerPath = path.join(root, 'missing-inner.zip');
  fs.writeFileSync(
    missingInnerPath,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from(JSON.stringify(m14)) },
      { name: cp.id + '-' + cp.version + '-assets.zip', data: cp.zip },
    ]),
  );
  await assert.rejects(
    setupPluginAssetBundle(root, missingInnerPath),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_PACKAGE_MISSING',
  );

  const orphanInnerPath = path.join(root, 'orphan-inner.zip');
  const validBuf = createBundleFile(orphanInnerPath, [cp, march]);
  fs.writeFileSync(
    orphanInnerPath,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from(JSON.stringify(validBuf.manifest)) },
      { name: `${cp.id}-${cp.version}-assets.zip`, data: cp.zip },
      { name: `${march.id}-${march.version}-assets.zip`, data: march.zip },
      { name: 'extra-1.0.0-assets.zip', data: cp.zip },
    ]),
  );
  await assert.rejects(
    setupPluginAssetBundle(root, orphanInnerPath),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_PACKAGE_MISSING',
  );

  // I16: inner ZIP > 32 MiB fails with BUNDLE_PACKAGE_SIZE_EXCEEDED.
  const bigInnerBuf = Buffer.alloc(BUNDLE_LIMITS.maxInnerZipBytes + 10, 0x00);
  const bigInnerManifest = structuredClone(validBuf.manifest);
  bigInnerManifest.plugins[0].bytes = bigInnerBuf.length;
  bigInnerManifest.plugins[0].sha256 = sha256(bigInnerBuf);
  assert.throws(
    () =>
      verifyBundlePackages(
        {
          manifest: bigInnerManifest,
          packages: new Map([
            [`${cp.id}-${cp.version}-assets.zip`, bigInnerBuf],
            [`${march.id}-${march.version}-assets.zip`, march.zip],
          ]),
        },
        { root },
      ),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_PACKAGE_SIZE_EXCEEDED',
  );

  // I17: inner ZIP file mismatch against authoritative lock (march7-release.json & plugin.lock.json).
  const tamperedMarchZip = zipFiles([
    { name: 'assets/art/march7/avatar.png', data: Buffer.from('wrong-march-avatar') },
    { name: 'voice/skill.ogg', data: Buffer.from('march7-voice-bytes') },
  ]);
  const badLockBundle = path.join(root, 'bad-lock.zip');
  createBundleFile(badLockBundle, [cp, { ...march, zip: tamperedMarchZip }]);
  await assert.rejects(
    setupPluginAssetBundle(root, badLockBundle),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INNER_LOCK_MISMATCH',
  );

  // I18: formal file > 5 MiB and total > 300 MiB.
  const oversizeFile = Buffer.alloc(BUNDLE_LIMITS.maxFormalFileBytes + 1, 0x42);
  const hugePlugin = addPluginFixture(put, 'hsr-huge', '1.0.0', { 'assets/art/huge.png': oversizeFile });
  const hugeFileBundle = path.join(root, 'huge-file-bundle.zip');
  createBundleFile(hugeFileBundle, [cp, march, hugePlugin]);
  await assert.rejects(
    setupPluginAssetBundle(root, hugeFileBundle),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INNER_LOCK_MISMATCH',
  );

  // Clean up hsr-huge and test total > 300 MiB via synthetic multi-plugin lock exceeding 300 MiB.
  fs.rmSync(path.join(root, 'plugins/hsr-huge'), { recursive: true, force: true });
  const chunk = Buffer.alloc(4 * 1024 * 1024, 0x43); // 4 MiB per file (< 5 MiB file cap)
  const bigFiles = {};
  for (let i = 0; i < 76; i++) bigFiles[`assets/art/c${i}.png`] = chunk; // 76 * 4 MiB = 304 MiB (> 300 MiB total cap)
  const bigTotalLock = Object.fromEntries(Object.entries(bigFiles).map(([k, v]) => [k, pin(v)]));
  put('plugins/hsr-big-total/plugin.json', JSON.stringify({ id: 'hsr-big-total', version: '1.0.0' }));
  put(
    'plugins/hsr-big-total/plugin.lock.json',
    JSON.stringify({ lock: 1, id: 'hsr-big-total', version: '1.0.0', files: bigTotalLock }),
  );
  const dummyInner = zipFiles([{ name: 'assets/art/c0.png', data: chunk }]);
  const bigTotalManifest = {
    format: BUNDLE_FORMAT,
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    compatibleGameVersions: '>=0.4.0 <0.5.0',
    minGameVersion: '0.4.0',
    pluginCount: 3,
    plugins: [
      validBuf.manifest.plugins[0],
      validBuf.manifest.plugins[1],
      {
        id: 'hsr-big-total',
        version: '1.0.0',
        name: 'Big Total',
        package: 'hsr-big-total-1.0.0-assets.zip',
        bytes: dummyInner.length,
        sha256: sha256(dummyInner),
      },
    ],
  };
  assert.throws(
    () =>
      verifyBundlePackages(
        {
          manifest: bigTotalManifest,
          packages: new Map([
            [`${cp.id}-${cp.version}-assets.zip`, cp.zip],
            [`${march.id}-${march.version}-assets.zip`, march.zip],
            ['hsr-big-total-1.0.0-assets.zip', dummyInner],
          ]),
        },
        { root },
      ),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_PACKAGE_SIZE_EXCEEDED',
  );

  // Confirm nothing was written to plugins/hsr-march-test during all failed verification runs.
  assert.equal(fs.existsSync(path.join(root, 'plugins/hsr-march-test/assets')), false);
});

test('I19–I22: preserves custom local-lock files & extra user files; aborts on local conflicts & symlinks before any write', async (t) => {
  const { root, put } = await createSetupFixture(t);
  const { march, cp, mArt, cpBond } = setupDefaultTwoPlugins(put);

  const bundlePath = path.join(root, 'bundle.zip');
  createBundleFile(bundlePath, [cp, march]);

  // I19: custom file matching local plugin.lock.json is preserved even when authoritative release lock differs.
  const customVoice = Buffer.from('user-custom-march7-voice');
  const marchLock = JSON.parse(march.localLockText);
  marchLock.files['voice/skill.ogg'] = pin(customVoice);
  put('plugins/hsr-march-test/plugin.lock.json', JSON.stringify(marchLock));
  put('plugins/hsr-march-test/voice/skill.ogg', customVoice);

  // I21: extra unrelated user file inside plugins/<id>/ is never deleted.
  const extraUserFile = path.join(root, 'plugins/hsr-march-test/notes/my-notes.txt');
  put('plugins/hsr-march-test/notes/my-notes.txt', 'keep me');

  const res19 = await setupPluginAssetBundle(root, bundlePath);
  assert.equal(res19.status, 'installed');
  assert.equal(res19.preservedFiles, 1);
  assert.equal(res19.installedFiles, 2); // march7 avatar + cp healing
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/hsr-march-test/voice/skill.ogg')), customVoice);
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/hsr-march-test/assets/art/march7/avatar.png')), mArt);
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/currency-protocol/assets/bonds/healing.webp')), cpBond);
  assert.equal(fs.readFileSync(extraUserFile, 'utf8'), 'keep me');

  // I20: unrecognized local file matching neither authoritative lock nor local plugin.lock.json aborts BEFORE any write.
  fs.rmSync(path.join(root, 'plugins/currency-protocol/assets'), { recursive: true, force: true });
  put('plugins/hsr-march-test/assets/art/march7/avatar.png', 'unrecognized-local-modification');
  await assert.rejects(
    setupPluginAssetBundle(root, bundlePath),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_LOCAL_CONFLICT',
  );
  // Confirm currency-protocol was NOT written because conflict check runs across all plugins first.
  assert.equal(fs.existsSync(path.join(root, 'plugins/currency-protocol/assets/bonds/healing.webp')), false);

  // I22: symlink at target asset path aborts with BUNDLE_LOCAL_CONFLICT without following symlink.
  const secretTarget = path.join(root, 'secret.txt');
  fs.writeFileSync(secretTarget, 'do-not-touch');
  const avatarPath = path.join(root, 'plugins/hsr-march-test/assets/art/march7/avatar.png');
  fs.rmSync(avatarPath, { force: true });
  fs.symlinkSync(secretTarget, avatarPath);
  await assert.rejects(
    setupPluginAssetBundle(root, bundlePath),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_LOCAL_CONFLICT',
  );
  assert.equal(fs.readFileSync(secretTarget, 'utf8'), 'do-not-touch');
  assert.equal(fs.existsSync(path.join(root, 'plugins/currency-protocol/assets/bonds/healing.webp')), false);
});

test('I23–I25: Layer 5 post-install rollback, interrupted applying journal recovery, and inner-only caching', async (t) => {
  const { root, put } = await createSetupFixture(t);
  const { march, cp, mArt, cpBond } = setupDefaultTwoPlugins(put);

  const bundlePath = path.join(root, 'dist', 'miHoYo-Stronghold-Protocol-assets.zip');
  createBundleFile(bundlePath, [cp, march]);

  // I23: simulated Layer-5 post-install hash failure triggers full rollback.
  // Pre-seed one existing ready file and leave others missing so we verify newly created files are removed.
  await assert.rejects(
    setupPluginAssetBundle(root, bundlePath, {
      onBeforePostVerify: ({ root: r }) => {
        fs.writeFileSync(path.join(r, 'plugins/hsr-march-test/assets/art/march7/avatar.png'), 'corrupted-on-disk');
      },
    }),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_POST_INSTALL_MISMATCH',
  );
  // Every newly written file must be rolled back (removed).
  assert.equal(fs.existsSync(path.join(root, 'plugins/hsr-march-test/assets/art/march7/avatar.png')), false);
  assert.equal(fs.existsSync(path.join(root, 'plugins/hsr-march-test/voice/skill.ogg')), false);
  assert.equal(fs.existsSync(path.join(root, 'plugins/currency-protocol/assets/bonds/healing.webp')), false);
  // No leftover tx-* directories or cached inner zips after failed transaction.
  const cacheDir = path.join(root, '.cache/plugin-assets');
  if (fs.existsSync(cacheDir)) {
    assert.deepEqual(fs.readdirSync(cacheDir), []);
  }

  // I24: interrupted `applying` journal under .cache/plugin-assets/tx-*/ is automatically rolled back on next run.
  const txDir = path.join(cacheDir, 'tx-interrupted-test');
  const tempCreatedRel = 'plugins/hsr-march-test/assets/art/march7/orphan-partial.png';
  const overwrittenRel = 'plugins/currency-protocol/assets/bonds/healing.webp';
  put(tempCreatedRel, 'partial-garbage');
  put(overwrittenRel, 'corrupt-mid-write');
  fs.mkdirSync(path.join(txDir, 'backup/currency-protocol/assets/bonds'), { recursive: true });
  fs.writeFileSync(path.join(txDir, 'backup/currency-protocol/assets/bonds/healing.webp'), cpBond);
  fs.writeFileSync(
    path.join(txDir, 'journal.json'),
    JSON.stringify({
      state: 'applying',
      ops: [
        {
          id: 'hsr-march-test',
          rel: 'assets/art/march7/orphan-partial.png',
          relPath: tempCreatedRel,
          existed: false,
          createdDirs: [],
        },
        {
          id: 'currency-protocol',
          rel: 'assets/bonds/healing.webp',
          relPath: overwrittenRel,
          existed: true,
          backupRel: 'backup/currency-protocol/assets/bonds/healing.webp',
          createdDirs: [],
        },
      ],
    }),
  );

  // Also add a stale `staging` tx dir to verify safe cleanup.
  const stagingTx = path.join(cacheDir, 'tx-staging-test');
  fs.mkdirSync(stagingTx, { recursive: true });
  fs.writeFileSync(path.join(stagingTx, 'journal.json'), JSON.stringify({ state: 'staging', ops: [] }));

  const rec = recoverPendingBundleTransactions(root);
  assert.equal(rec.recovered, 1);
  assert.equal(fs.existsSync(path.join(root, tempCreatedRel)), false);
  assert.deepEqual(fs.readFileSync(path.join(root, overwrittenRel)), cpBond);
  assert.equal(fs.existsSync(txDir), false);
  assert.equal(fs.existsSync(stagingTx), false);

  // Verify setupPluginAssetBundle also runs recovery automatically before installing.
  fs.rmSync(path.join(root, 'plugins/currency-protocol/assets'), { recursive: true, force: true });
  const txDir2 = path.join(cacheDir, 'tx-interrupted-auto');
  put(tempCreatedRel, 'partial-garbage-2');
  fs.mkdirSync(txDir2, { recursive: true });
  fs.writeFileSync(
    path.join(txDir2, 'journal.json'),
    JSON.stringify({
      state: 'applying',
      ops: [
        { id: 'hsr-march-test', rel: 'assets/art/march7/orphan-partial.png', relPath: tempCreatedRel, existed: false },
      ],
    }),
  );

  const res25 = await setupPluginAssetBundle(root, bundlePath);
  assert.equal(res25.status, 'installed');
  assert.equal(fs.existsSync(path.join(root, tempCreatedRel)), false);
  assert.equal(fs.existsSync(txDir2), false);
  assert.deepEqual(fs.readFileSync(path.join(root, 'plugins/hsr-march-test/assets/art/march7/avatar.png')), mArt);

  // I25: verified inner ZIPs are cached in .cache/plugin-assets/<id>-<version>-assets.zip; outer bundle is NOT cached there.
  const cachedEntries = fs.readdirSync(cacheDir).sort();
  assert.deepEqual(cachedEntries, ['currency-protocol-0.1.21-assets.zip', 'hsr-march-test-1.0.4-assets.zip']);
  assert.deepEqual(fs.readFileSync(path.join(cacheDir, 'currency-protocol-0.1.21-assets.zip')), cp.zip);
  assert.deepEqual(fs.readFileSync(path.join(cacheDir, 'hsr-march-test-1.0.4-assets.zip')), march.zip);
});
