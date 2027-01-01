// Unified hash-verified packager and installer for Git-ignored first-party plugin media.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readPluginZip, zipFiles } from '../../server/plugins/zip.js';
import { isPackPath } from '../../shared/plugins/manifest.js';
import { BundleError, isPluginAssetBundle, readPluginAssetBundle, validateBundleManifest } from './plugin-bundle.mjs';

function plainPath(dir, rel) {
  const parts = String(rel).split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) {
    throw Object.assign(new Error(`${String(rel).slice(0, 80)}: not a plain path`), { code: 'EPATH' });
  }
  let cur = dir;
  for (const part of parts) {
    cur = path.join(cur, part);
    const st = fs.lstatSync(cur, { throwIfNoEntry: false });
    if (!st) break;
    if (st.isSymbolicLink()) {
      throw Object.assign(
        new Error(`${String(rel).slice(0, 80)}: a symbolic link (a plugin's files are plain files inside its folder)`),
        { code: 'ELINK' },
      );
    }
  }
  return path.join(dir, ...parts);
}

export const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
export const MEDIA_PATH_RE = /^(assets|fx|voice)\//;

const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const validPin = (pin) => Number.isSafeInteger(pin?.bytes) && pin.bytes > 0 && /^[0-9a-f]{64}$/.test(pin.sha256);
const validVersion = (version) => typeof version === 'string' && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version);
const matches = (data, pin) =>
  data.length === pin.bytes && createHash('sha256').update(data).digest('hex') === pin.sha256;

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), `.plugin-asset-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, data, { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function readBounded(file, maxBytes, versionInfo = null) {
  const st = fs.statSync(file);
  if (!st.isFile() || st.size > maxBytes) {
    const versionNote =
      versionInfo?.archiveVersion && versionInfo.archiveVersion !== versionInfo.expectedVersion
        ? ` (version ${versionInfo.archiveVersion}, expected ${versionInfo.expectedVersion})`
        : '';
    throw new Error(`Invalid plugin asset archive: ${path.basename(file)}${versionNote}`);
  }
  return fs.readFileSync(file);
}

/** Extract `<version>` from `<id>-<version>-assets.zip` when it matches a valid semver string, or `''`. */
export function parseArchiveVersion(filename, id) {
  const base = path.basename(String(filename || ''));
  const prefix = `${id}-`;
  const suffix = '-assets.zip';
  if (!base.startsWith(prefix) || !base.endsWith(suffix)) return '';
  if (base.length <= prefix.length + suffix.length) return '';
  const version = base.slice(prefix.length, -suffix.length);
  return validVersion(version) ? version : '';
}

function compareSemver(a, b) {
  const parse = (v) => {
    const dash = v.indexOf('-');
    const core = (dash === -1 ? v : v.slice(0, dash)).split('.').map(Number);
    const pre = dash === -1 ? [] : v.slice(dash + 1).split('.');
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

/** Format a human-readable warning when an asset archive's filename version differs from the plugin's version. */
export function formatVersionMismatchWarning(id, archiveVersion, expectedVersion) {
  return `${id}: asset pack version (${archiveVersion}) differs from plugin version (${expectedVersion}); verified against ${expectedVersion} lock`;
}

/** Optional dedicated release lock path relative to root, or '' when the plugin's own plugin.lock.json is authoritative. */
export function releaseLockPath(root, id) {
  const candidates = [`tools/assets/${id}-release.json`];
  if (id === 'hsr-march-test') candidates.push('tools/assets/march7-release.json');
  for (const standard of candidates) {
    if (fs.existsSync(path.join(root, standard))) return standard;
  }
  return '';
}

function countParentDirs(names) {
  const dirs = new Set();
  for (const name of names) {
    const parts = name.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  return dirs.size;
}

/**
 * Resolve the locked media specification for a first-party plugin under `plugins/<id>/`.
 * Uses a dedicated release lock when present, otherwise extracts media entries (`assets/`, `fx/`, `voice/`)
 * from `plugins/<id>/plugin.lock.json`.
 */
export function pluginAssetSpec(root, id) {
  if (typeof id !== 'string' || !PLUGIN_ID_RE.test(id)) throw new Error(`Invalid plugin id: ${id}`);
  const dir = plainPath(root, `plugins/${id}`);
  const manifestFile = plainPath(dir, 'plugin.json');
  const localLockFile = plainPath(dir, 'plugin.lock.json');
  if (!fs.existsSync(manifestFile)) throw new Error(`Plugin manifest not found: plugins/${id}/plugin.json`);
  const manifest = json(manifestFile);
  if (!validVersion(manifest.version)) throw new Error(`Invalid plugin version for ${id}`);

  const relLock = releaseLockPath(root, id);
  let files;
  if (relLock) {
    const release = json(plainPath(root, relLock));
    if (release.id !== id || !validVersion(release.version) || release.version !== manifest.version) {
      throw new Error(`Invalid release lock for ${id}: ${relLock}`);
    }
    files = new Map(Object.entries(release.files || {}));
    if (
      !files.size ||
      [...files].some(([name, pin]) => !MEDIA_PATH_RE.test(name) || !isPackPath(name) || !validPin(pin))
    ) {
      throw new Error(`Invalid media entries in ${relLock}`);
    }
  } else {
    if (!fs.existsSync(localLockFile)) throw new Error(`Plugin lock not found: plugins/${id}/plugin.lock.json`);
    const lock = json(localLockFile);
    if (lock.id !== id || !validVersion(lock.version) || lock.version !== manifest.version) {
      throw new Error(`Plugin lock version mismatch for ${id}`);
    }
    files = new Map(Object.entries(lock.files || {}).filter(([name]) => MEDIA_PATH_RE.test(name)));
    if (!files.size || [...files].some(([name, pin]) => !isPackPath(name) || !validPin(pin))) {
      throw new Error(`No valid locked media entries found in plugins/${id}/plugin.lock.json`);
    }
  }

  const version = manifest.version;
  const name = `${id}-${version}-assets.zip`;
  const bytes = [...files.values()].reduce((sum, pin) => sum + pin.bytes, 0);
  // ZIP headers, filenames, and optional directory records created by external zip tools fit in this allowance.
  const maxEntries = files.size + countParentDirs(files.keys());
  const zipBytes = bytes + Math.max(64 * 1024, maxEntries * 512);
  return {
    id,
    dir,
    version,
    name,
    files,
    bytes,
    maxEntries,
    zipBytes,
    releaseLock: relLock,
    cache: path.join(root, '.cache', 'plugin-assets', name),
  };
}

/** Return sorted media specs for all plugins under `plugins/` that declare locked media files. */
export function listLockedMediaPlugins(root, include = null) {
  const pluginsDir = path.join(root, 'plugins');
  if (!fs.existsSync(pluginsDir)) return [];
  const specs = [];
  for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('_') || entry.name.startsWith('.'))
      continue;
    if (!PLUGIN_ID_RE.test(entry.name) || (include && !include(entry.name))) continue;
    const dir = path.join(pluginsDir, entry.name);
    if (!fs.existsSync(path.join(dir, 'plugin.json')) || !fs.existsSync(path.join(dir, 'plugin.lock.json'))) continue;
    try {
      specs.push(pluginAssetSpec(root, entry.name));
    } catch {
      // Skip plugins without locked media entries (e.g. data-only or template plugins).
    }
  }
  return specs.sort((a, b) => a.id.localeCompare(b.id));
}

/** Releases ship the root inventory. In a checkout, also catch newly tracked media missing from it. */
export function managedMediaPluginIds(root, inventory) {
  const lockPath = path.join(root, 'assets.lock.json');
  if (inventory === undefined && fs.existsSync(lockPath)) inventory = json(lockPath).plugins;
  const ids = new Set(Object.keys(inventory || {}));
  let tracked = new Set();
  if (fs.existsSync(path.join(root, '.git'))) {
    const result = spawnSync('git', ['ls-files', '-z', '--', 'plugins/*/plugin.lock.json'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 5000,
    });
    if (result.status === 0) tracked = new Set(result.stdout.split('\0'));
  }
  const additional = (id) =>
    !ids.has(id) && (tracked.has(`plugins/${id}/plugin.lock.json`) || releaseLockPath(root, id));
  for (const spec of listLockedMediaPlugins(root, additional)) ids.add(spec.id);
  return [...ids].sort();
}

function readLocalLockFiles(spec) {
  const localLock = plainPath(spec.dir, 'plugin.lock.json');
  if (!fs.existsSync(localLock)) return {};
  const lock = json(localLock);
  return lock.id === spec.id ? (lock.files ?? {}) : {};
}

function missingAssets(spec, localFiles) {
  return [...spec.files]
    .filter(([name, pin]) => {
      const file = plainPath(spec.dir, name);
      const st = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!st) return true;
      if (!st.isFile()) throw new Error(`${spec.id}: ${name} is not a regular file`);
      const localPin = localFiles[name];
      if (st.size !== pin.bytes && (!validPin(localPin) || st.size !== localPin.bytes)) return true;
      const data = fs.readFileSync(file);
      return !matches(data, pin) && (!validPin(localPin) || !matches(data, localPin));
    })
    .map(([name]) => name);
}

/** Verify every entry in a ZIP matches the plugin's locked media set (count, paths, bytes, sha256). */
export function verifyPluginAssetArchive(zip, spec, { archiveName = '', archiveVersion = '' } = {}) {
  const entries = readPluginZip(zip, { maxBytes: spec.bytes, maxFiles: spec.maxEntries });
  const seen = new Set();
  const extra = [];
  const mismatch = [];
  for (const { name, data } of entries) {
    seen.add(name);
    const pin = spec.files.get(name);
    if (!pin) extra.push(name);
    else if (!matches(data, pin)) mismatch.push(name);
  }
  const missing = [...spec.files.keys()].filter((name) => !seen.has(name));
  if (missing.length || extra.length || mismatch.length) {
    const details = [
      missing.length ? `missing: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? '…' : ''}` : '',
      extra.length ? `unexpected: ${extra.slice(0, 4).join(', ')}${extra.length > 4 ? '…' : ''}` : '',
      mismatch.length ? `sha256 mismatch: ${mismatch.slice(0, 4).join(', ')}${mismatch.length > 4 ? '…' : ''}` : '',
    ]
      .filter(Boolean)
      .join('; ');
    const label = archiveName || spec.name;
    const versionNote =
      archiveVersion && archiveVersion !== spec.version ? ` (version ${archiveVersion}, expected ${spec.version})` : '';
    throw new Error(`${label}${versionNote} does not match ${spec.id}@${spec.version} media lock (${details})`);
  }
  return entries;
}

/** Parse `<id>=<zip>` or `<zip|dir>` passed to `--plugin-assets`. */
export function parsePluginAssetArg(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('--plugin-assets 需要一个本地 ZIP 或目录路径');
  const eq = raw.indexOf('=');
  if (eq > 0) {
    const maybeId = raw.slice(0, eq);
    const rest = raw.slice(eq + 1);
    if (PLUGIN_ID_RE.test(maybeId) && rest) {
      return { id: maybeId, target: path.resolve(rest) };
    }
  }
  return { id: '', target: path.resolve(raw) };
}

function inferSpecForArchive(archive, specs) {
  const base = path.basename(archive);
  const byName = specs.find((s) => s.name === base);
  if (byName) return { spec: byName, archiveVersion: byName.version };
  if (!specs.length) throw new Error(`No plugins with locked media found under plugins/ for ${base}`);
  // Relax version matching: accept `<id>-<other-version>-assets.zip` for a known plugin (longest id first).
  const byLongestId = [...specs].sort((a, b) => b.id.length - a.id.length);
  for (const spec of byLongestId) {
    const archiveVersion = parseArchiveVersion(base, spec.id);
    if (archiveVersion) return { spec, archiveVersion };
  }
  const maxZipBytes = Math.max(...specs.map((s) => s.zipBytes));
  const maxFiles = Math.max(...specs.map((s) => s.maxEntries));
  const maxBytes = Math.max(...specs.map((s) => s.bytes));
  const zip = readBounded(archive, maxZipBytes);
  const entries = readPluginZip(zip, { maxBytes, maxFiles });
  const names = new Set(entries.map((e) => e.name));
  const candidates = specs.filter((s) => s.files.size === names.size && [...s.files.keys()].every((k) => names.has(k)));
  if (candidates.length === 1) return { spec: candidates[0], archiveVersion: '' };
  throw new Error(`Cannot identify plugin for ${base}; name it <id>-<version>-assets.zip or pass <id>=<zip>`);
}

function findArchiveInDirectory(target, dirFiles, spec) {
  const exact = path.join(target, spec.name);
  if (fs.existsSync(exact) && fs.statSync(exact).isFile()) {
    return { archive: exact, archiveVersion: spec.version };
  }
  const alternates = [];
  for (const file of dirFiles) {
    const version = parseArchiveVersion(file, spec.id);
    if (version) alternates.push({ file, version });
  }
  if (!alternates.length) return null;
  alternates.sort((a, b) => compareSemver(b.version, a.version));
  return { archive: path.join(target, alternates[0].file), archiveVersion: alternates[0].version };
}

/**
 * Resolve one or more `--plugin-assets` arguments (ZIP paths, `<id>=<zip>`, or directories of `*-assets.zip`)
 * into deduplicated `{ id, archive, spec, archiveVersion, versionMismatch }` install jobs.
 */
export function resolvePluginAssetInputs(root, rawArgs) {
  const specs = listLockedMediaPlugins(root);
  const byId = new Map();
  for (const raw of rawArgs) {
    const { id, target } = typeof raw === 'string' ? parsePluginAssetArg(raw) : raw;
    let st;
    try {
      st = fs.statSync(target);
    } catch {
      throw new Error(`Plugin asset path not found: ${target}`);
    }
    if (st.isDirectory()) {
      if (id) throw new Error(`Cannot pair plugin id "${id}" with a directory: ${target}`);
      const dirFiles = fs
        .readdirSync(target, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name);
      let matched = 0;
      for (const spec of specs) {
        const found = findArchiveInDirectory(target, dirFiles, spec);
        if (found) {
          byId.set(spec.id, {
            id: spec.id,
            archive: found.archive,
            spec,
            archiveVersion: found.archiveVersion,
            versionMismatch: Boolean(found.archiveVersion && found.archiveVersion !== spec.version),
          });
          matched++;
        }
      }
      if (!matched) {
        const expected = specs.map((s) => s.name).join(', ') || '<id>-<version>-assets.zip';
        throw new Error(`No matching plugin asset ZIP found in ${target} (expected: ${expected})`);
      }
      continue;
    }
    if (!st.isFile()) throw new Error(`Invalid plugin asset path: ${target}`);
    const resolved = id
      ? (() => {
          const spec = pluginAssetSpec(root, id);
          return { spec, archiveVersion: parseArchiveVersion(path.basename(target), spec.id) };
        })()
      : inferSpecForArchive(target, specs);
    byId.set(resolved.spec.id, {
      id: resolved.spec.id,
      archive: target,
      spec: resolved.spec,
      archiveVersion: resolved.archiveVersion,
      versionMismatch: Boolean(resolved.archiveVersion && resolved.archiveVersion !== resolved.spec.version),
    });
  }
  return [...byId.values()];
}

/**
 * Resolve `--plugin-assets` arguments into bundle archives and/or legacy per-plugin install jobs.
 * - Renamed bundle ZIPs are detected via `isPluginAssetBundle` and never fall back to single-plugin heuristics.
 * - Directories containing 1 bundle select that bundle; >1 bundles throw `BUNDLE_MULTIPLE_FOUND`; 0 bundles fall back
 *   to `resolvePluginAssetInputs`.
 * - Rejects `<id>=<bundle.zip>` with `BUNDLE_INVALID_FORMAT` and overlapping bundle/single-plugin targets with
 *   `BUNDLE_DUPLICATE_TARGET`.
 * @param {string} root
 * @param {(string | { id: string, target: string })[]} rawArgs
 * @param {{ appVersion?: string }} [opts]
 */
export function preparePluginAssetInstall(root, rawArgs, opts = {}) {
  const bundles = [];
  const singleInputs = [];

  for (const raw of rawArgs) {
    const { id, target } = typeof raw === 'string' ? parsePluginAssetArg(raw) : raw;
    let st;
    try {
      st = fs.statSync(target);
    } catch {
      throw new Error(`Plugin asset path not found: ${target}`);
    }
    if (st.isDirectory()) {
      if (id) throw new Error(`Cannot pair plugin id "${id}" with a directory: ${target}`);
      const dirZips = fs
        .readdirSync(target, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.zip'))
        .map((entry) => path.join(target, entry.name))
        .sort();
      const foundBundles = dirZips.filter((zipPath) => isPluginAssetBundle(zipPath));
      if (foundBundles.length === 1) {
        bundles.push({ archive: foundBundles[0], source: target });
      } else if (foundBundles.length > 1) {
        throw new BundleError(
          'BUNDLE_MULTIPLE_FOUND',
          `Multiple asset bundles found in ${target}: ${foundBundles.map((p) => path.basename(p)).join(', ')}. Specify one explicitly with --plugin-assets <path/to/bundle.zip>`,
          { dir: target, bundles: foundBundles },
        );
      } else {
        singleInputs.push({ id: '', target });
      }
      continue;
    }
    if (!st.isFile()) throw new Error(`Invalid plugin asset path: ${target}`);
    if (isPluginAssetBundle(target)) {
      if (id) {
        throw new BundleError(
          'BUNDLE_INVALID_FORMAT',
          `Cannot pair plugin id "${id}" with an asset bundle: ${path.basename(target)}`,
          { id, archive: target },
        );
      }
      bundles.push({ archive: target, source: target });
    } else {
      singleInputs.push({ id, target });
    }
  }

  const singleJobs = singleInputs.length ? resolvePluginAssetInputs(root, singleInputs) : [];

  if (bundles.length > 1 || (bundles.length > 0 && singleJobs.length > 0)) {
    const seenTargets = new Map();
    for (const job of singleJobs) {
      seenTargets.set(job.id, path.basename(job.archive));
    }
    const duplicates = new Set();
    for (const bundleInfo of bundles) {
      const parsed = readPluginAssetBundle(bundleInfo.archive);
      validateBundleManifest(parsed.manifest, { root, appVersion: opts.appVersion });
      for (const p of parsed.manifest.plugins) {
        if (seenTargets.has(p.id)) duplicates.add(p.id);
        else seenTargets.set(p.id, path.basename(bundleInfo.archive));
      }
    }
    if (duplicates.size > 0) {
      const list = [...duplicates].sort();
      throw new BundleError(
        'BUNDLE_DUPLICATE_TARGET',
        `Duplicate plugin target(s) across bundle and single-plugin inputs: ${list.join(', ')}`,
        { duplicates: list },
      );
    }
  }

  return { bundles, singleJobs };
}

/**
 * Verify a local plugin media ZIP against the plugin's SHA-256 lock and install missing/changed files atomically.
 * Validates the entire archive before writing any file.
 */
export function setupPluginAssets(root, { id, archive, check = false, cache = true, onWarn = null } = {}) {
  const spec = pluginAssetSpec(root, id);
  const localFiles = readLocalLockFiles(spec);
  if (!archive) {
    if (!check) throw new Error(`Pass a local media ZIP with --plugin-assets <zip|dir> for ${spec.id}`);
    return missingAssets(spec, localFiles).length ? 'missing' : 'ready';
  }
  const archiveName = path.basename(archive);
  const archiveVersion = parseArchiveVersion(archiveName, spec.id);
  const versionMismatch = Boolean(archiveVersion && archiveVersion !== spec.version);
  const zip = readBounded(
    archive,
    spec.zipBytes,
    versionMismatch ? { archiveVersion, expectedVersion: spec.version } : null,
  );
  const entries = verifyPluginAssetArchive(zip, spec, { archiveName, archiveVersion });
  if (versionMismatch && typeof onWarn === 'function') {
    onWarn({
      id: spec.id,
      archive,
      archiveName,
      archiveVersion,
      expectedVersion: spec.version,
      message: formatVersionMismatchWarning(spec.id, archiveVersion, spec.version),
    });
  }
  const missing = new Set(missingAssets(spec, localFiles));
  if (check) return missing.size ? 'missing' : 'ready';
  for (const { name, data } of entries) {
    if (missing.has(name)) writeAtomic(plainPath(spec.dir, name), data);
  }
  if (cache && path.resolve(archive) !== path.resolve(spec.cache)) {
    writeAtomic(spec.cache, zip);
  }
  return missing.size ? 'installed' : 'ready';
}

/** Check installed media status for one plugin or all locked-media plugins under `plugins/`. */
export function checkPluginAssetsStatus(root, id = '') {
  const specs = id ? [pluginAssetSpec(root, id)] : listLockedMediaPlugins(root);
  return specs.map((spec) => {
    const missing = missingAssets(spec, readLocalLockFiles(spec));
    return {
      id: spec.id,
      version: spec.version,
      name: spec.name,
      ready: missing.length === 0,
      missing,
      total: spec.files.size,
    };
  });
}

/** Package a plugin's locked runtime media into `<id>-<version>-assets.zip`. */
export function packagePluginAssets(root, id, outputDir = '', { force = false } = {}) {
  const spec = pluginAssetSpec(root, id);
  const file = outputDir ? path.resolve(outputDir, spec.name) : spec.cache;
  if (file !== spec.cache && fs.existsSync(file)) {
    try {
      verifyPluginAssetArchive(readBounded(file, spec.zipBytes), spec);
      return file;
    } catch (error) {
      if (!force)
        throw new Error(`Existing attachment does not match ${spec.id}@${spec.version} media lock: ${file}`, {
          cause: error,
        });
    }
  }
  let zip;
  try {
    const cached = readBounded(spec.cache, spec.zipBytes);
    verifyPluginAssetArchive(cached, spec);
    if (file === spec.cache) return file;
    zip = cached;
  } catch {
    const entries = [...spec.files].map(([name, pin]) => {
      const data = readBounded(plainPath(spec.dir, name), pin.bytes);
      if (!matches(data, pin)) throw new Error(`${spec.id}: ${name} does not match the media lock`);
      return { name, data };
    });
    zip = zipFiles(entries);
    verifyPluginAssetArchive(zip, spec);
  }
  writeAtomic(file, zip);
  return file;
}

if (process.argv[1] && pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === 'pack') {
      const [id, out] = rest;
      if (!id) throw new Error('Usage: node tools/assets/plugin-assets.mjs pack <plugin-id> [output-dir]');
      console.log(packagePluginAssets(root, id, out || ''));
    } else if (command === 'install') {
      if (!rest.length) throw new Error('Usage: node tools/assets/plugin-assets.mjs install <zip|dir|id=zip> [...]');
      for (const job of resolvePluginAssetInputs(root, rest)) {
        const state = setupPluginAssets(root, {
          id: job.id,
          archive: job.archive,
          onWarn: ({ message }) => console.warn(`Warning: ${message}`),
        });
        console.log(`${job.id}: ${state}`);
      }
    } else if (command === 'check') {
      const statuses = checkPluginAssetsStatus(root, rest[0] || '');
      let missingAny = false;
      for (const s of statuses) {
        if (!s.ready) missingAny = true;
        console.log(`${s.ready ? 'OK' : 'MISSING'} ${s.id}@${s.version} (${s.total - s.missing.length}/${s.total})`);
      }
      if (missingAny) process.exitCode = 1;
    } else {
      throw new Error('Usage: node tools/assets/plugin-assets.mjs <pack|install|check> ...');
    }
  } catch (error) {
    console.error(`Plugin assets: ${error.message}`);
    process.exitCode = 1;
  }
}
