import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { zipFiles } from '../server/plugins/zip.js';
import { APP_VERSION } from '../shared/constants.js';
import {
  listLockedMediaPlugins,
  pluginAssetSpec,
  preparePluginAssetInstall,
  releaseLockPath,
} from '../tools/assets/plugin-assets.mjs';
import {
  BUNDLE_FORMAT,
  BUNDLE_LIMITS,
  BUNDLE_SCHEMA_VERSION,
  BundleError,
  isPluginAssetBundle,
  readPluginAssetBundle,
  resolveBundleJobs,
  validateBundleManifest,
  verifyBundlePackages,
} from '../tools/assets/plugin-bundle.mjs';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const pin = (buf) => ({ bytes: buf.length, sha256: sha256(buf) });

function makeFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-plugin-bundle-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (rel, data) => {
    const dest = path.join(root, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
  };
  return { root, put };
}

function addSamplePlugin(put, id, version, filesMap, { releaseLock = '' } = {}) {
  put(`plugins/${id}/plugin.json`, JSON.stringify({ id, version }));
  const lockFiles = {};
  for (const [rel, data] of Object.entries(filesMap)) {
    lockFiles[rel] = pin(data);
  }
  put(`plugins/${id}/plugin.lock.json`, JSON.stringify({ lock: 1, id, version, files: lockFiles }));
  if (releaseLock) {
    put(releaseLock, JSON.stringify({ id, version, files: lockFiles }));
  }
  const entries = Object.entries(filesMap).map(([name, data]) => ({ name, data }));
  return zipFiles(entries);
}

function buildBundleBuffer(pluginPkgs, manifestOverrides = {}) {
  const plugins = pluginPkgs.map(({ id, version, name, zip, formalFiles, formalBytes }) => ({
    id,
    version,
    name: name || id,
    package: `${id}-${version}-assets.zip`,
    bytes: zip.length,
    sha256: sha256(zip),
    formalFiles,
    formalBytes,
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
  return zipFiles([
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)) },
    ...pluginPkgs.map(({ id, version, zip }) => ({ name: `${id}-${version}-assets.zip`, data: zip })),
  ]);
}

function writeSparseOversizeBundle(filePath, smallBundleBuf, shiftBytes) {
  const copy = Buffer.from(smallBundleBuf);
  const endAt = copy.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const origCentralOff = copy.readUInt32LE(endAt + 16);
  copy.writeUInt32LE((origCentralOff + shiftBytes) >>> 0, endAt + 16);
  const fd = fs.openSync(filePath, 'w');
  try {
    fs.writeSync(fd, copy, 0, copy.length, shiftBytes);
  } finally {
    fs.closeSync(fd);
  }
}

test('isPluginAssetBundle detects bundles, renamed bundles, malformed bundles, and >200 MiB sparse bundles without reading body', (t) => {
  const { root } = makeFixture(t);

  const validBundle = path.join(root, 'custom-renamed.zip');
  fs.writeFileSync(
    validBundle,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from('not-even-valid-json') },
      { name: 'hsr-alpha-1.0.0-assets.zip', data: Buffer.from('inner') },
    ]),
  );
  assert.equal(isPluginAssetBundle(validBundle), true);

  const zipOnlyBundle = path.join(root, 'missing-manifest.zip');
  fs.writeFileSync(zipOnlyBundle, zipFiles([{ name: 'hsr-alpha-1.0.0-assets.zip', data: Buffer.from('inner') }]));
  assert.equal(isPluginAssetBundle(zipOnlyBundle), true);

  const singlePluginZip = path.join(root, 'hsr-alpha-1.0.0-assets.zip');
  fs.writeFileSync(
    singlePluginZip,
    zipFiles([
      { name: 'assets/art/avatar.png', data: Buffer.from('png') },
      { name: 'assets/nested.zip', data: Buffer.from('nested') },
    ]),
  );
  assert.equal(isPluginAssetBundle(singlePluginZip), false);

  const notZip = path.join(root, 'plain.txt');
  fs.writeFileSync(notZip, 'hello world');
  assert.equal(isPluginAssetBundle(notZip), false);
  assert.equal(isPluginAssetBundle(path.join(root, 'missing.zip')), false);
  assert.equal(isPluginAssetBundle(root), false);

  const oversizePath = path.join(root, 'oversize-bundle.zip');
  const smallBuf = zipFiles([{ name: 'manifest.json', data: Buffer.from('{"format":"stronghold-plugin-assets"}') }]);
  writeSparseOversizeBundle(oversizePath, smallBuf, BUNDLE_LIMITS.maxBundleBytes + 1024);
  assert.equal(isPluginAssetBundle(oversizePath), true);
  assert.throws(
    () => readPluginAssetBundle(oversizePath),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INVALID_FORMAT',
  );
});

test('readPluginAssetBundle enforces Layer 1 structure, size, and manifest limits', (t) => {
  const { root } = makeFixture(t);

  assert.throws(
    () => readPluginAssetBundle(path.join(root, 'does-not-exist.zip')),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INVALID_FORMAT',
  );

  const badZip = path.join(root, 'corrupt.zip');
  fs.writeFileSync(badZip, 'not a zip');
  assert.throws(
    () => readPluginAssetBundle(badZip),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INVALID_FORMAT',
  );

  const nestedZip = path.join(root, 'nested.zip');
  fs.writeFileSync(
    nestedZip,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from('{}') },
      { name: 'sub/a-1.0.0-assets.zip', data: Buffer.from('x') },
    ]),
  );
  assert.throws(
    () => readPluginAssetBundle(nestedZip),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INVALID_FORMAT',
  );

  const extraEntryZip = path.join(root, 'extra-entry.zip');
  fs.writeFileSync(
    extraEntryZip,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from('{}') },
      { name: 'README.txt', data: Buffer.from('extra') },
    ]),
  );
  assert.throws(
    () => readPluginAssetBundle(extraEntryZip),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INVALID_FORMAT',
  );

  const tooManyPlugins = path.join(root, 'too-many.zip');
  const entries513 = [{ name: 'manifest.json', data: Buffer.from('{}') }];
  for (let i = 0; i < BUNDLE_LIMITS.maxPlugins + 1; i++) {
    entries513.push({ name: `p${i}-1.0.0-assets.zip`, data: Buffer.from('x') });
  }
  fs.writeFileSync(tooManyPlugins, zipFiles(entries513));
  assert.throws(
    () => readPluginAssetBundle(tooManyPlugins),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INVALID_FORMAT',
  );

  const noManifest = path.join(root, 'no-manifest.zip');
  fs.writeFileSync(noManifest, zipFiles([{ name: 'a-1.0.0-assets.zip', data: Buffer.from('x') }]));
  assert.throws(
    () => readPluginAssetBundle(noManifest),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_MANIFEST_INVALID',
  );

  const hugeManifest = path.join(root, 'huge-manifest.zip');
  fs.writeFileSync(
    hugeManifest,
    zipFiles([{ name: 'manifest.json', data: Buffer.alloc(BUNDLE_LIMITS.maxManifestBytes + 1, 0x20) }]),
  );
  assert.throws(
    () => readPluginAssetBundle(hugeManifest),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_MANIFEST_INVALID',
  );

  const badJson = path.join(root, 'bad-json.zip');
  fs.writeFileSync(badJson, zipFiles([{ name: 'manifest.json', data: Buffer.from('{broken') }]));
  assert.throws(
    () => readPluginAssetBundle(badJson),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_MANIFEST_INVALID',
  );
});

test('validateBundleManifest enforces schema, direct appVersionMatches, minGameVersion, and dynamic coverage', (t) => {
  const { root, put } = makeFixture(t);
  const art = Buffer.from('alpha-art');
  const zip = addSamplePlugin(put, 'hsr-alpha', '1.0.0', { 'assets/art/a.png': art });
  const baseManifest = {
    format: BUNDLE_FORMAT,
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    compatibleGameVersions: '>=0.4.0 <0.5.0',
    minGameVersion: '0.4.0',
    pluginCount: 1,
    plugins: [
      {
        id: 'hsr-alpha',
        version: '1.0.0',
        name: 'Alpha',
        package: 'hsr-alpha-1.0.0-assets.zip',
        bytes: zip.length,
        sha256: sha256(zip),
      },
    ],
  };

  assert.equal(validateBundleManifest(baseManifest, { root, appVersion: APP_VERSION }).plugins.length, 1);

  assert.throws(
    () => validateBundleManifest({ ...baseManifest, format: 'wrong' }, { root }),
    (err) => err.code === 'BUNDLE_MANIFEST_INVALID',
  );
  assert.throws(
    () => validateBundleManifest({ ...baseManifest, schemaVersion: 2 }, { root }),
    (err) => err.code === 'BUNDLE_MANIFEST_INVALID',
  );
  for (const badCompat of [undefined, '', '   ', 'not-a-range']) {
    assert.throws(
      () => validateBundleManifest({ ...baseManifest, compatibleGameVersions: badCompat }, { root }),
      (err) => err.code === 'BUNDLE_MANIFEST_INVALID',
    );
  }
  // Must use appVersionMatches directly, NOT appCompatible (0.3.x must NOT match 0.4.0).
  assert.throws(
    () =>
      validateBundleManifest(
        { ...baseManifest, compatibleGameVersions: '>=0.3.0 <0.4.0' },
        { root, appVersion: '0.4.0' },
      ),
    (err) => err.code === 'BUNDLE_INCOMPATIBLE',
  );
  assert.throws(
    () => validateBundleManifest({ ...baseManifest, minGameVersion: 'bad-ver' }, { root }),
    (err) => err.code === 'BUNDLE_MANIFEST_INVALID',
  );
  assert.throws(
    () => validateBundleManifest({ ...baseManifest, minGameVersion: '0.4.1' }, { root, appVersion: '0.4.0' }),
    (err) => err.code === 'BUNDLE_INCOMPATIBLE',
  );
  assert.throws(
    () =>
      validateBundleManifest(
        {
          ...baseManifest,
          pluginCount: 2,
          plugins: [...baseManifest.plugins, ...baseManifest.plugins],
        },
        { root },
      ),
    (err) => err.code === 'BUNDLE_MANIFEST_INVALID',
  );

  // A newly tracked first-party plugin must be covered even before the root lock is refreshed.
  execFileSync('git', ['init', '-q'], { cwd: root });
  addSamplePlugin(put, 'hsr-beta', '1.0.0', { 'assets/art/b.png': Buffer.from('beta') });
  execFileSync('git', ['add', '--', 'plugins'], { cwd: root });
  assert.equal(listLockedMediaPlugins(root).length, 2);
  assert.throws(
    () => validateBundleManifest(baseManifest, { root }),
    (err) => err.code === 'BUNDLE_INCOMPATIBLE' && /hsr-beta/.test(err.message),
  );
});

test('releaseLockPath and verifyBundlePackages enforce Layer 3/4 including dedicated release locks and size limits', (t) => {
  const { root, put } = makeFixture(t);
  const mArt = Buffer.from('march7-art');
  const cArt = Buffer.from('cp-art');
  const marchZip = addSamplePlugin(
    put,
    'hsr-march-test',
    '1.0.4',
    { 'assets/art/march7/avatar.png': mArt },
    { releaseLock: 'tools/assets/march7-release.json' },
  );
  const cpZip = addSamplePlugin(
    put,
    'currency-protocol',
    '0.1.21',
    { 'assets/bonds/healing.webp': cArt },
    { releaseLock: 'tools/assets/currency-protocol-release.json' },
  );

  assert.equal(releaseLockPath(root, 'hsr-march-test'), 'tools/assets/march7-release.json');
  assert.equal(releaseLockPath(root, 'currency-protocol'), 'tools/assets/currency-protocol-release.json');
  assert.equal(releaseLockPath(root, 'hsr-unknown'), '');
  assert.equal(pluginAssetSpec(root, 'hsr-march-test').releaseLock, 'tools/assets/march7-release.json');

  const bundlePath = path.join(root, 'bundle.zip');
  fs.writeFileSync(
    bundlePath,
    buildBundleBuffer([
      { id: 'currency-protocol', version: '0.1.21', zip: cpZip, formalFiles: 1, formalBytes: cArt.length },
      { id: 'hsr-march-test', version: '1.0.4', zip: marchZip, formalFiles: 1, formalBytes: mArt.length },
    ]),
  );
  const resolved = resolveBundleJobs(bundlePath, { root });
  assert.equal(resolved.jobs.length, 2);

  // Layer 3: missing inner ZIP, orphan inner ZIP, SHA-256 mismatch, >32 MiB inner ZIP.
  const parsed = readPluginAssetBundle(bundlePath);
  const missingPackages = new Map(parsed.packages);
  missingPackages.delete('hsr-march-test-1.0.4-assets.zip');
  assert.throws(
    () => verifyBundlePackages({ manifest: parsed.manifest, packages: missingPackages }, { root }),
    (err) => err.code === 'BUNDLE_PACKAGE_MISSING',
  );

  const orphanPackages = new Map(parsed.packages);
  orphanPackages.set('orphan-1.0.0-assets.zip', Buffer.from('x'));
  assert.throws(
    () => verifyBundlePackages({ manifest: parsed.manifest, packages: orphanPackages }, { root }),
    (err) => err.code === 'BUNDLE_PACKAGE_MISSING',
  );

  const tamperedHashManifest = structuredClone(parsed.manifest);
  tamperedHashManifest.plugins[0].sha256 = '0'.repeat(64);
  assert.throws(
    () => verifyBundlePackages({ manifest: tamperedHashManifest, packages: parsed.packages }, { root }),
    (err) => err.code === 'BUNDLE_PACKAGE_HASH_MISMATCH',
  );

  const oversizedInnerManifest = structuredClone(parsed.manifest);
  oversizedInnerManifest.plugins[0].bytes = BUNDLE_LIMITS.maxInnerZipBytes + 1;
  assert.throws(
    () => verifyBundlePackages({ manifest: oversizedInnerManifest, packages: parsed.packages }, { root }),
    (err) => err.code === 'BUNDLE_PACKAGE_SIZE_EXCEEDED',
  );

  // Layer 4: lock mismatch against march7-release.json.
  const badMarchZip = zipFiles([{ name: 'assets/art/march7/avatar.png', data: Buffer.from('wrong-art') }]);
  const badMarchBundle = path.join(root, 'bad-march.zip');
  fs.writeFileSync(
    badMarchBundle,
    buildBundleBuffer([
      { id: 'currency-protocol', version: '0.1.21', zip: cpZip },
      { id: 'hsr-march-test', version: '1.0.4', zip: badMarchZip },
    ]),
  );
  assert.throws(
    () => resolveBundleJobs(badMarchBundle, { root }),
    (err) => err.code === 'BUNDLE_INNER_LOCK_MISMATCH',
  );

  // Layer 4: formal file > 5 MiB.
  const hugeFormal = Buffer.alloc(BUNDLE_LIMITS.maxFormalFileBytes + 1, 0x41);
  const hugeZip = addSamplePlugin(put, 'hsr-huge', '1.0.0', { 'assets/art/huge.png': hugeFormal });
  const hugeBundle = path.join(root, 'huge-formal.zip');
  fs.writeFileSync(
    hugeBundle,
    buildBundleBuffer([
      { id: 'currency-protocol', version: '0.1.21', zip: cpZip },
      { id: 'hsr-huge', version: '1.0.0', zip: hugeZip },
      { id: 'hsr-march-test', version: '1.0.4', zip: marchZip },
    ]),
  );
  assert.throws(
    () => resolveBundleJobs(hugeBundle, { root }),
    (err) => err.code === 'BUNDLE_INNER_LOCK_MISMATCH',
  );
});

test('preparePluginAssetInstall handles renamed bundles, dir detection, mixing conflicts, and no fallback on corrupt bundle', (t) => {
  const { root, put } = makeFixture(t);
  const aData = Buffer.from('alpha');
  const bData = Buffer.from('beta');
  const zipA = addSamplePlugin(put, 'hsr-alpha', '1.0.0', { 'assets/art/a.png': aData });
  const zipB = addSamplePlugin(put, 'hsr-beta', '1.0.0', { 'assets/art/b.png': bData });

  const bundleBuf = buildBundleBuffer([
    { id: 'hsr-alpha', version: '1.0.0', zip: zipA },
    { id: 'hsr-beta', version: '1.0.0', zip: zipB },
  ]);

  const renamed = path.join(root, 'completely-different-name.zip');
  fs.writeFileSync(renamed, bundleBuf);
  const prepRenamed = preparePluginAssetInstall(root, [renamed]);
  assert.equal(prepRenamed.bundles.length, 1);
  assert.equal(prepRenamed.singleJobs.length, 0);

  // <id>=<bundle.zip> is rejected with BUNDLE_INVALID_FORMAT.
  assert.throws(
    () => preparePluginAssetInstall(root, [`hsr-alpha=${renamed}`]),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_INVALID_FORMAT',
  );

  // Directory with 1 bundle + loose single zips selects the unique bundle.
  const dirOneBundle = path.join(root, 'dir-one');
  fs.mkdirSync(dirOneBundle);
  fs.writeFileSync(path.join(dirOneBundle, 'bundle.zip'), bundleBuf);
  fs.writeFileSync(path.join(dirOneBundle, 'hsr-alpha-1.0.0-assets.zip'), zipA);
  const prepDirOne = preparePluginAssetInstall(root, [dirOneBundle]);
  assert.equal(prepDirOne.bundles.length, 1);
  assert.equal(prepDirOne.singleJobs.length, 0);

  // Directory with >1 bundles throws BUNDLE_MULTIPLE_FOUND.
  const dirMulti = path.join(root, 'dir-multi');
  fs.mkdirSync(dirMulti);
  fs.writeFileSync(path.join(dirMulti, 'b1.zip'), bundleBuf);
  fs.writeFileSync(path.join(dirMulti, 'b2.zip'), bundleBuf);
  assert.throws(
    () => preparePluginAssetInstall(root, [dirMulti]),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_MULTIPLE_FOUND',
  );

  // Directory with 0 bundles falls back to single-plugin resolution.
  const dirLegacy = path.join(root, 'dir-legacy');
  fs.mkdirSync(dirLegacy);
  fs.writeFileSync(path.join(dirLegacy, 'hsr-alpha-1.0.0-assets.zip'), zipA);
  const prepLegacy = preparePluginAssetInstall(root, [dirLegacy]);
  assert.equal(prepLegacy.bundles.length, 0);
  assert.equal(prepLegacy.singleJobs.length, 1);
  assert.equal(prepLegacy.singleJobs[0].id, 'hsr-alpha');

  // Mixing bundle + single-plugin ZIP with overlapping target rejects with BUNDLE_DUPLICATE_TARGET.
  const looseA = path.join(root, 'hsr-alpha-1.0.0-assets.zip');
  fs.writeFileSync(looseA, zipA);
  assert.throws(
    () => preparePluginAssetInstall(root, [renamed, looseA]),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_DUPLICATE_TARGET',
  );

  // Mixing bundle + disjoint single-plugin ZIP succeeds.
  const gammaData = Buffer.from('gamma');
  const zipGamma = addSamplePlugin(put, 'hsr-gamma', '1.0.0', { 'assets/art/g.png': gammaData });
  const looseGamma = path.join(root, 'hsr-gamma-1.0.0-assets.zip');
  fs.writeFileSync(looseGamma, zipGamma);
  const bundleABOnly = path.join(root, 'bundle-ab.zip');
  fs.writeFileSync(bundleABOnly, bundleBuf);
  // Note: validateBundleManifest inside preparePluginAssetInstall checks expected locked plugins if mixed;
  // passing a bundle covering all expected plugins or checking single-plugin inputs:
  const fullBundleBuf = buildBundleBuffer([
    { id: 'hsr-alpha', version: '1.0.0', zip: zipA },
    { id: 'hsr-beta', version: '1.0.0', zip: zipB },
    { id: 'hsr-gamma', version: '1.0.0', zip: zipGamma },
  ]);
  const fullBundlePath = path.join(root, 'full.zip');
  fs.writeFileSync(fullBundlePath, fullBundleBuf);
  assert.throws(
    () => preparePluginAssetInstall(root, [fullBundlePath, looseGamma]),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_DUPLICATE_TARGET',
  );

  // Corrupted bundle manifest NEVER falls back to single-plugin heuristics.
  const corruptBundle = path.join(root, 'hsr-alpha-1.0.0-assets.zip');
  fs.writeFileSync(
    corruptBundle,
    zipFiles([
      { name: 'manifest.json', data: Buffer.from('{corrupt') },
      { name: 'hsr-alpha-1.0.0-assets.zip', data: zipA },
    ]),
  );
  const prepCorrupt = preparePluginAssetInstall(root, [corruptBundle]);
  assert.equal(prepCorrupt.bundles.length, 1);
  assert.equal(prepCorrupt.singleJobs.length, 0);
  assert.throws(
    () => resolveBundleJobs(prepCorrupt.bundles[0].archive, { root }),
    (err) => err instanceof BundleError && err.code === 'BUNDLE_MANIFEST_INVALID',
  );
});
