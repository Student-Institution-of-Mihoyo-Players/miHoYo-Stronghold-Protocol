// 5-layer verification for single-ZIP first-party plugin asset bundles.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { readPluginZip } from '../../server/plugins/zip.js';
import { APP_VERSION } from '../../shared/constants.js';
import { appVersionMatches, isSemver, isVersionRange } from '../../shared/plugins/manifest.js';
import { managedMediaPluginIds, pluginAssetSpec, PLUGIN_ID_RE, verifyPluginAssetArchive } from './plugin-assets.mjs';

export const BUNDLE_FORMAT = 'stronghold-plugin-assets';
export const BUNDLE_SCHEMA_VERSION = 1;

export const BUNDLE_LIMITS = Object.freeze({
  maxBundleBytes: 200 * 1024 * 1024,
  maxManifestBytes: 1 * 1024 * 1024,
  maxPlugins: 512,
  maxInnerZipBytes: 32 * 1024 * 1024,
  maxFormalFileBytes: 5 * 1024 * 1024,
  maxInstalledTotalBytes: 300 * 1024 * 1024,
});

const EOCD_SIG = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const CENTRAL_SIG = 0x02014b50;
const MAX_TAIL_BYTES = 66 * 1024;
const MAX_PEEK_CENTRAL_BYTES = 2 * 1024 * 1024;
const SHA256_RE = /^[0-9a-f]{64}$/;

export class BundleError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {unknown} [details]
   * @param {ErrorOptions} [options]
   */
  constructor(code, message, details = null, options = undefined) {
    super(message, options);
    this.name = 'BundleError';
    this.code = code;
    this.details = details;
  }
}

function compareSemver(a, b) {
  const parse = (v) => {
    const plus = v.indexOf('+');
    const withoutBuild = plus === -1 ? v : v.slice(0, plus);
    const dash = withoutBuild.indexOf('-');
    const core = (dash === -1 ? withoutBuild : withoutBuild.slice(0, dash)).split('.').map(Number);
    const pre = dash === -1 ? [] : withoutBuild.slice(dash + 1).split('.');
    return { core, pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa.core[i] !== pb.core[i]) return pa.core[i] - pb.core[i];
  }
  if (!pa.pre.length && !pb.pre.length) return 0;
  if (!pa.pre.length) return 1;
  if (!pb.pre.length) return -1;
  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i++) {
    const ia = pa.pre[i];
    const ib = pb.pre[i];
    if (ia === undefined) return -1;
    if (ib === undefined) return 1;
    const na = /^\d+$/.test(ia) ? Number(ia) : null;
    const nb = /^\d+$/.test(ib) ? Number(ib) : null;
    if (na !== null && nb !== null && na !== nb) return na - nb;
    if (na !== null && nb === null) return -1;
    if (na === null && nb !== null) return 1;
    if (ia !== ib) return ia < ib ? -1 : 1;
  }
  return 0;
}

function appCoreVersion(appVersion) {
  const m = /^v?(\d+\.\d+\.\d+)/.exec(String(appVersion ?? '').trim());
  return m ? m[1] : null;
}

/**
 * Boundedly read central directory entry names from a ZIP file without loading the archive body into memory.
 * @param {string} archivePath
 * @returns {{ names: string[], count: number } | null}
 */
function peekCentralDirectoryNames(archivePath) {
  let st;
  try {
    st = fs.statSync(archivePath);
  } catch {
    return null;
  }
  if (!st.isFile() || st.size < 22) return null;
  let fd;
  try {
    fd = fs.openSync(archivePath, 'r');
    const tailLen = Math.min(st.size, MAX_TAIL_BYTES);
    const tail = Buffer.allocUnsafe(tailLen);
    const readTail = fs.readSync(fd, tail, 0, tailLen, st.size - tailLen);
    const tailView = tail.subarray(0, readTail);
    const endAt = tailView.lastIndexOf(EOCD_SIG);
    if (endAt < 0 || endAt + 22 > tailView.length) return null;

    const count = tailView.readUInt16LE(endAt + 10);
    const centralSize = tailView.readUInt32LE(endAt + 12);
    const centralOff = tailView.readUInt32LE(endAt + 16);
    if (
      centralSize === 0 ||
      centralSize === 0xffffffff ||
      centralOff === 0xffffffff ||
      centralOff >= st.size ||
      centralSize > MAX_PEEK_CENTRAL_BYTES ||
      centralOff + centralSize > st.size
    ) {
      return null;
    }

    const central = Buffer.allocUnsafe(centralSize);
    const readCentral = fs.readSync(fd, central, 0, centralSize, centralOff);
    if (readCentral < centralSize) return null;

    const names = [];
    let p = 0;
    const maxScan = Math.min(count, 4096);
    for (let i = 0; i < maxScan && p + 46 <= central.length; i++) {
      if (central.readUInt32LE(p) !== CENTRAL_SIG) return null;
      const nameLen = central.readUInt16LE(p + 28);
      const extraLen = central.readUInt16LE(p + 30);
      const commentLen = central.readUInt16LE(p + 32);
      const next = p + 46 + nameLen + extraLen + commentLen;
      if (next > central.length) return null;
      names.push(central.toString('utf8', p + 46, p + 46 + nameLen));
      p = next;
    }
    return { names, count };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore close errors */
      }
    }
  }
}

/**
 * Boundedly peek EOCD (<= 66 KiB tail) and central directory without loading > 200 MiB files into memory.
 * Returns `true` whenever root contains `manifest.json` OR any `*.zip` entry regardless of file size or manifest validity.
 * @param {string} archivePath
 * @returns {boolean}
 */
export function isPluginAssetBundle(archivePath) {
  const cd = peekCentralDirectoryNames(archivePath);
  if (!cd) return false;
  return cd.names.some((name) => {
    if (name.includes('/')) return false;
    return name === 'manifest.json' || name.toLowerCase().endsWith('.zip');
  });
}

/**
 * Layer 1: validate outer ZIP size, structure (strict 2-layer root `manifest.json` + root `*.zip`), and parse manifest JSON.
 * @param {string} archivePath
 */
export function readPluginAssetBundle(archivePath) {
  let st;
  try {
    st = fs.statSync(archivePath);
  } catch (error) {
    throw new BundleError(
      'BUNDLE_INVALID_FORMAT',
      `Asset bundle not found: ${archivePath}`,
      { archivePath },
      { cause: error },
    );
  }
  if (!st.isFile()) {
    throw new BundleError('BUNDLE_INVALID_FORMAT', `Asset bundle is not a regular file: ${archivePath}`, {
      archivePath,
    });
  }
  if (st.size > BUNDLE_LIMITS.maxBundleBytes) {
    throw new BundleError('BUNDLE_INVALID_FORMAT', `Asset bundle exceeds maximum size of 200 MiB (${st.size} bytes)`, {
      bytes: st.size,
      maxBytes: BUNDLE_LIMITS.maxBundleBytes,
    });
  }

  const cd = peekCentralDirectoryNames(archivePath);
  if (cd) {
    for (const name of cd.names) {
      if (name.includes('/')) {
        throw new BundleError(
          'BUNDLE_INVALID_FORMAT',
          `Asset bundle must have strict 2-layer structure (unexpected nested/directory entry: ${name})`,
          { entry: name },
        );
      }
    }
  }

  const buf = fs.readFileSync(archivePath);
  let entries;
  try {
    entries = readPluginZip(buf, {
      maxFiles: BUNDLE_LIMITS.maxPlugins + 1,
      maxBytes: BUNDLE_LIMITS.maxBundleBytes,
    });
  } catch (error) {
    throw new BundleError('BUNDLE_INVALID_FORMAT', `Invalid asset bundle ZIP: ${error.message}`, null, {
      cause: error,
    });
  }

  let manifestEntry = null;
  /** @type {Map<string, Buffer>} */
  const packages = new Map();
  for (const entry of entries) {
    if (entry.name.includes('/')) {
      throw new BundleError(
        'BUNDLE_INVALID_FORMAT',
        `Asset bundle must have strict 2-layer structure (unexpected path: ${entry.name})`,
        { entry: entry.name },
      );
    }
    if (entry.name === 'manifest.json') {
      manifestEntry = entry;
    } else if (entry.name.endsWith('.zip')) {
      packages.set(entry.name, entry.data);
    } else {
      throw new BundleError(
        'BUNDLE_INVALID_FORMAT',
        `Asset bundle contains unexpected non-ZIP root entry: ${entry.name}`,
        { entry: entry.name },
      );
    }
  }

  if (packages.size > BUNDLE_LIMITS.maxPlugins) {
    throw new BundleError(
      'BUNDLE_INVALID_FORMAT',
      `Asset bundle contains ${packages.size} plugins, exceeding maximum of ${BUNDLE_LIMITS.maxPlugins}`,
      { count: packages.size, maxPlugins: BUNDLE_LIMITS.maxPlugins },
    );
  }

  if (!manifestEntry) {
    throw new BundleError('BUNDLE_MANIFEST_INVALID', 'Asset bundle is missing manifest.json');
  }
  if (manifestEntry.data.length > BUNDLE_LIMITS.maxManifestBytes) {
    throw new BundleError(
      'BUNDLE_MANIFEST_INVALID',
      `Bundle manifest.json exceeds 1 MiB limit (${manifestEntry.data.length} bytes)`,
      { bytes: manifestEntry.data.length, maxBytes: BUNDLE_LIMITS.maxManifestBytes },
    );
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestEntry.data.toString('utf8'));
  } catch (error) {
    throw new BundleError('BUNDLE_MANIFEST_INVALID', 'Bundle manifest.json is not valid JSON', null, { cause: error });
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new BundleError('BUNDLE_MANIFEST_INVALID', 'Bundle manifest.json must be a JSON object');
  }

  return {
    manifest,
    packages,
    archiveBytes: buf.length,
    archiveSha256: createHash('sha256').update(buf).digest('hex'),
  };
}

/**
 * Layer 2: validate bundle manifest schema, game version compatibility, and dynamic expected first-party plugin coverage.
 * @param {any} manifest
 * @param {{ root?: string, appVersion?: string, expectedIds?: string[] }} [opts]
 */
export function validateBundleManifest(manifest, { root = '', appVersion = APP_VERSION, expectedIds } = {}) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new BundleError('BUNDLE_MANIFEST_INVALID', 'Bundle manifest must be a JSON object');
  }
  if (manifest.format !== BUNDLE_FORMAT) {
    throw new BundleError(
      'BUNDLE_MANIFEST_INVALID',
      `Unsupported bundle format "${manifest.format}" (expected "${BUNDLE_FORMAT}")`,
    );
  }
  if (manifest.schemaVersion !== BUNDLE_SCHEMA_VERSION) {
    throw new BundleError(
      'BUNDLE_MANIFEST_INVALID',
      `Unsupported bundle schemaVersion "${manifest.schemaVersion}" (expected ${BUNDLE_SCHEMA_VERSION})`,
    );
  }

  const compat = manifest.compatibleGameVersions;
  if (typeof compat !== 'string' || !compat.trim() || !isVersionRange(compat)) {
    throw new BundleError(
      'BUNDLE_MANIFEST_INVALID',
      'Bundle manifest missing or invalid compatibleGameVersions range',
      { compatibleGameVersions: compat },
    );
  }
  if (!appVersionMatches(compat, appVersion)) {
    throw new BundleError(
      'BUNDLE_INCOMPATIBLE',
      `Asset bundle is for game version "${compat}", which does not match current game version "${appVersion}"`,
      { compatibleGameVersions: compat, appVersion },
    );
  }

  if (manifest.minGameVersion !== undefined) {
    if (!isSemver(manifest.minGameVersion)) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid minGameVersion "${manifest.minGameVersion}"`, {
        minGameVersion: manifest.minGameVersion,
      });
    }
    const core = appCoreVersion(appVersion);
    if (!core || compareSemver(core, manifest.minGameVersion) < 0) {
      throw new BundleError(
        'BUNDLE_INCOMPATIBLE',
        `Asset bundle requires minimum game version ${manifest.minGameVersion}, current version is ${appVersion}`,
        { minGameVersion: manifest.minGameVersion, appVersion },
      );
    }
  }

  if (!Array.isArray(manifest.plugins)) {
    throw new BundleError('BUNDLE_MANIFEST_INVALID', 'Bundle manifest.plugins must be an array');
  }
  if (manifest.plugins.length > BUNDLE_LIMITS.maxPlugins) {
    throw new BundleError(
      'BUNDLE_INVALID_FORMAT',
      `Bundle manifest declares ${manifest.plugins.length} plugins, exceeding maximum of ${BUNDLE_LIMITS.maxPlugins}`,
    );
  }
  if (manifest.pluginCount !== undefined) {
    if (!Number.isSafeInteger(manifest.pluginCount) || manifest.pluginCount !== manifest.plugins.length) {
      throw new BundleError(
        'BUNDLE_MANIFEST_INVALID',
        `Bundle manifest pluginCount (${manifest.pluginCount}) does not match plugins length (${manifest.plugins.length})`,
      );
    }
  }

  const seenIds = new Set();
  const seenPackages = new Set();
  for (const item of manifest.plugins) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', 'Bundle manifest plugin entry must be an object');
    }
    if (typeof item.id !== 'string' || !PLUGIN_ID_RE.test(item.id)) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid plugin id in bundle manifest: ${item.id}`);
    }
    if (seenIds.has(item.id)) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Duplicate plugin id in bundle manifest: ${item.id}`);
    }
    seenIds.add(item.id);

    if (!isSemver(item.version)) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid semver version for ${item.id}: ${item.version}`);
    }
    if (typeof item.package !== 'string' || item.package.includes('/') || !item.package.endsWith('.zip')) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid package filename for ${item.id}: ${item.package}`);
    }
    if (seenPackages.has(item.package)) {
      throw new BundleError(
        'BUNDLE_MANIFEST_INVALID',
        `Duplicate package filename in bundle manifest: ${item.package}`,
      );
    }
    seenPackages.add(item.package);

    if (!Number.isSafeInteger(item.bytes) || item.bytes <= 0) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid package byte size for ${item.id}: ${item.bytes}`);
    }
    if (typeof item.sha256 !== 'string' || !SHA256_RE.test(item.sha256)) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid package sha256 for ${item.id}`);
    }
    if (item.name !== undefined && (typeof item.name !== 'string' || !item.name.trim())) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid plugin name for ${item.id}`);
    }
    if (item.formalFiles !== undefined && (!Number.isSafeInteger(item.formalFiles) || item.formalFiles < 0)) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid formalFiles count for ${item.id}`);
    }
    if (item.formalBytes !== undefined && (!Number.isSafeInteger(item.formalBytes) || item.formalBytes < 0)) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `Invalid formalBytes size for ${item.id}`);
    }
  }

  const expected = expectedIds ? [...expectedIds] : root ? managedMediaPluginIds(root) : [];
  const missing = expected.filter((id) => !seenIds.has(id));
  if (missing.length) {
    throw new BundleError(
      'BUNDLE_INCOMPATIBLE',
      `Asset bundle is missing expected first-party plugins: ${missing.join(', ')}`,
      { missing },
    );
  }

  return manifest;
}

/**
 * Layer 3 & Layer 4: verify inner ZIP packages against bundle manifest (size <= 32 MiB, exact bytes & SHA-256)
 * and against game repo authoritative locks (file <= 5 MiB, total <= 300 MiB, exact paths/bytes/SHA-256).
 * @param {{ manifest: any, packages: Map<string, Buffer> }} bundle
 * @param {{ root?: string, expectedIds?: string[] }} [opts]
 */
export function verifyBundlePackages(bundle, { root, expectedIds } = {}) {
  const { manifest, packages } = bundle;
  if (!manifest || !Array.isArray(manifest.plugins) || !(packages instanceof Map)) {
    throw new BundleError('BUNDLE_MANIFEST_INVALID', 'Invalid bundle object');
  }

  const expected = expectedIds ? [...expectedIds] : managedMediaPluginIds(root);
  const manifestIds = new Set(manifest.plugins.map((p) => p.id));
  const missingExpected = expected.filter((id) => !manifestIds.has(id));
  if (missingExpected.length) {
    throw new BundleError(
      'BUNDLE_INCOMPATIBLE',
      `Asset bundle is missing expected first-party plugins: ${missingExpected.join(', ')}`,
      { missing: missingExpected },
    );
  }

  const byPackage = new Map();
  for (const item of manifest.plugins) {
    byPackage.set(item.package, item);
    if (!packages.has(item.package)) {
      throw new BundleError(
        'BUNDLE_PACKAGE_MISSING',
        `Asset bundle is missing inner package ${item.package} for ${item.id}`,
        { id: item.id, package: item.package },
      );
    }
  }
  for (const pkgName of packages.keys()) {
    if (!byPackage.has(pkgName)) {
      throw new BundleError('BUNDLE_PACKAGE_MISSING', `Asset bundle contains unreferenced package ${pkgName}`, {
        package: pkgName,
      });
    }
  }

  const jobs = [];
  let totalFormalBytes = 0;

  for (const item of manifest.plugins) {
    const innerZip = packages.get(item.package);
    if (item.bytes > BUNDLE_LIMITS.maxInnerZipBytes || innerZip.length > BUNDLE_LIMITS.maxInnerZipBytes) {
      throw new BundleError('BUNDLE_PACKAGE_SIZE_EXCEEDED', `Package ${item.package} exceeds maximum size of 32 MiB`, {
        id: item.id,
        package: item.package,
        bytes: innerZip.length,
        declaredBytes: item.bytes,
      });
    }
    if (innerZip.length !== item.bytes) {
      throw new BundleError(
        'BUNDLE_PACKAGE_SIZE_EXCEEDED',
        `Package ${item.package} size (${innerZip.length} bytes) differs from manifest (${item.bytes} bytes)`,
        { id: item.id, package: item.package, bytes: innerZip.length, declaredBytes: item.bytes },
      );
    }
    const sha256 = createHash('sha256').update(innerZip).digest('hex');
    if (sha256 !== item.sha256) {
      throw new BundleError(
        'BUNDLE_PACKAGE_HASH_MISMATCH',
        `Package ${item.package} SHA-256 mismatch (expected ${item.sha256}, got ${sha256})`,
        { id: item.id, package: item.package, expected: item.sha256, actual: sha256 },
      );
    }

    let spec;
    try {
      spec = pluginAssetSpec(root, item.id);
    } catch (error) {
      const code = /not found/i.test(error.message) ? 'BUNDLE_INCOMPATIBLE' : 'BUNDLE_INNER_LOCK_MISMATCH';
      throw new BundleError(code, error.message, { id: item.id }, { cause: error });
    }

    for (const [rel, pin] of spec.files) {
      if (pin.bytes > BUNDLE_LIMITS.maxFormalFileBytes) {
        throw new BundleError(
          'BUNDLE_INNER_LOCK_MISMATCH',
          `${item.id}: locked formal file ${rel} (${pin.bytes} bytes) exceeds 5 MiB limit`,
          { id: item.id, rel, bytes: pin.bytes },
        );
      }
    }

    totalFormalBytes += spec.bytes;
    if (totalFormalBytes > BUNDLE_LIMITS.maxInstalledTotalBytes) {
      throw new BundleError(
        'BUNDLE_PACKAGE_SIZE_EXCEEDED',
        `Total formal installed asset size (${totalFormalBytes} bytes) exceeds 300 MiB limit`,
        { totalFormalBytes, maxBytes: BUNDLE_LIMITS.maxInstalledTotalBytes },
      );
    }

    let entries;
    try {
      entries = verifyPluginAssetArchive(innerZip, spec, {
        archiveName: item.package,
        archiveVersion: item.version,
      });
    } catch (error) {
      throw new BundleError(
        'BUNDLE_INNER_LOCK_MISMATCH',
        error.message,
        { id: item.id, package: item.package },
        { cause: error },
      );
    }

    for (const entry of entries) {
      if (entry.data.length > BUNDLE_LIMITS.maxFormalFileBytes) {
        throw new BundleError(
          'BUNDLE_INNER_LOCK_MISMATCH',
          `${item.id}: file ${entry.name} (${entry.data.length} bytes) exceeds 5 MiB limit`,
          { id: item.id, rel: entry.name, bytes: entry.data.length },
        );
      }
    }

    jobs.push({
      id: item.id,
      version: item.version,
      name: item.name || spec.id,
      packageName: item.package,
      innerZip,
      spec,
      entries,
      versionMismatch: item.version !== spec.version,
    });
  }

  return jobs;
}

/**
 * Run Layers 1–4 end-to-end on a bundle archive before any disk write.
 * @param {string} archivePath
 * @param {{ root?: string, appVersion?: string, expectedIds?: string[] }} [opts]
 */
export function resolveBundleJobs(archivePath, { root, appVersion = APP_VERSION, expectedIds } = {}) {
  const bundle = readPluginAssetBundle(archivePath);
  expectedIds ??= managedMediaPluginIds(root);
  const manifest = validateBundleManifest(bundle.manifest, { root, appVersion, expectedIds });
  const jobs = verifyBundlePackages({ manifest, packages: bundle.packages }, { root, expectedIds });
  return { manifest, jobs, archiveBytes: bundle.archiveBytes };
}
