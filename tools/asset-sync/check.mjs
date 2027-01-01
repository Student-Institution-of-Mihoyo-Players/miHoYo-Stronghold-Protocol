// Verify assets.lock.json against plugins/<id>/plugin.json, plugin.lock.json, release locks, and disk media files.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isSemver } from '../../shared/plugins/manifest.js';
import {
  managedMediaPluginIds,
  MEDIA_PATH_RE,
  PLUGIN_ID_RE,
  pluginAssetSpec,
  releaseLockPath,
} from '../assets/plugin-assets.mjs';

export const ASSETS_LOCK_FILE = 'assets.lock.json';

const SHA256_RE = /^[0-9a-f]{64}$/;
const COMMIT_RE = /^(?:local|[0-9a-f]{40})$/i;

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Match the assets repository's computeMediaDigest: UTF-8 JSON, sorted by relative path. */
export function computeMediaDigest(files) {
  const rows = [...files]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([rel, pin]) => [rel, pin.sha256, pin.bytes]);
  return sha256(JSON.stringify(rows));
}

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Validate `assets.lock.json` and check full consistency with `plugins/` and dedicated release locks.
 * @param {string} root
 * @returns {{
 *   ok: boolean,
 *   errors: string[],
 *   warnings: string[],
 *   lock: any,
 *   summary: { plugins: number, formalFiles: number, formalBytes: number, ref: string, commit: string } | null
 * }}
 */
export function checkAssetsLock(root) {
  const errors = [];
  const warnings = [];
  const lockPath = path.join(root, ASSETS_LOCK_FILE);

  if (!fs.existsSync(lockPath)) {
    return {
      ok: false,
      errors: [`Missing ${ASSETS_LOCK_FILE} at ${lockPath}`],
      warnings,
      lock: null,
      summary: null,
    };
  }

  const lock = readJsonSafe(lockPath);
  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) {
    return {
      ok: false,
      errors: [`Invalid JSON in ${ASSETS_LOCK_FILE}`],
      warnings,
      lock: null,
      summary: null,
    };
  }

  if (lock.schemaVersion !== 1) {
    errors.push(`${ASSETS_LOCK_FILE}: unsupported schemaVersion "${lock.schemaVersion}" (expected 1)`);
  }
  if (typeof lock.assetsRepo !== 'string' || !lock.assetsRepo.trim()) {
    errors.push(`${ASSETS_LOCK_FILE}: missing or invalid assetsRepo`);
  }
  if (typeof lock.ref !== 'string' || !lock.ref.trim()) {
    errors.push(`${ASSETS_LOCK_FILE}: missing or invalid ref`);
  }
  if (typeof lock.commit !== 'string' || !COMMIT_RE.test(lock.commit)) {
    errors.push(`${ASSETS_LOCK_FILE}: invalid commit "${lock.commit}" (expected 40-hex SHA or "local")`);
  }
  if (!lock.bundle || typeof lock.bundle !== 'object' || Array.isArray(lock.bundle)) {
    errors.push(`${ASSETS_LOCK_FILE}: missing bundle object`);
  } else {
    if (typeof lock.bundle.filename !== 'string' || !lock.bundle.filename.trim()) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid bundle.filename`);
    }
    if (!Number.isSafeInteger(lock.bundle.bytes) || lock.bundle.bytes <= 0) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid bundle.bytes`);
    }
    if (typeof lock.bundle.sha256 !== 'string' || !SHA256_RE.test(lock.bundle.sha256)) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid bundle.sha256`);
    }
  }

  if (!lock.plugins || typeof lock.plugins !== 'object' || Array.isArray(lock.plugins)) {
    errors.push(`${ASSETS_LOCK_FILE}: plugins must be an object`);
    return { ok: false, errors, warnings, lock, summary: null };
  }

  const pluginIds = Object.keys(lock.plugins);
  const sortedIds = [...pluginIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (pluginIds.some((id, idx) => id !== sortedIds[idx])) {
    errors.push(`${ASSETS_LOCK_FILE}: plugins keys must be sorted alphabetically`);
  }

  let totalFormalFiles = 0;
  let totalFormalBytes = 0;

  for (const id of pluginIds) {
    const entry = lock.plugins[id];
    if (!PLUGIN_ID_RE.test(id)) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid plugin id "${id}"`);
      continue;
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${ASSETS_LOCK_FILE}: plugins.${id} must be an object`);
      continue;
    }
    if (!isSemver(entry.version)) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid version for ${id}: ${entry.version}`);
    }
    const expectedPkg = `${id}-${entry.version}-assets.zip`;
    if (entry.package !== expectedPkg) {
      errors.push(`${ASSETS_LOCK_FILE}: ${id}.package "${entry.package}" does not match "${expectedPkg}"`);
    }
    if (typeof entry.packageSha256 !== 'string' || !SHA256_RE.test(entry.packageSha256)) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid packageSha256 for ${id}`);
    }
    if (!Number.isSafeInteger(entry.packageBytes) || entry.packageBytes <= 0) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid packageBytes for ${id}`);
    }
    if (!Number.isSafeInteger(entry.formalFiles) || entry.formalFiles <= 0) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid formalFiles for ${id}`);
    }
    if (!Number.isSafeInteger(entry.formalBytes) || entry.formalBytes <= 0) {
      errors.push(`${ASSETS_LOCK_FILE}: invalid formalBytes for ${id}`);
    }

    const pluginDir = path.join(root, 'plugins', id);
    const manifestPath = path.join(pluginDir, 'plugin.json');
    const localLockPath = path.join(pluginDir, 'plugin.lock.json');
    const manifest = readJsonSafe(manifestPath);
    if (!manifest) {
      errors.push(`${id}: missing or invalid plugins/${id}/plugin.json`);
      continue;
    }
    if (manifest.id !== undefined && manifest.id !== id) {
      errors.push(`${id}: plugins/${id}/plugin.json id "${manifest.id}" differs from folder id "${id}"`);
    }
    if (manifest.version !== entry.version) {
      errors.push(
        `${id}: plugins/${id}/plugin.json version "${manifest.version}" differs from ${ASSETS_LOCK_FILE} "${entry.version}"`,
      );
    }

    const localLock = readJsonSafe(localLockPath);
    if (!localLock || localLock.id !== id || !localLock.files || typeof localLock.files !== 'object') {
      errors.push(`${id}: missing or invalid plugins/${id}/plugin.lock.json`);
      continue;
    }
    if (localLock.version !== entry.version) {
      errors.push(
        `${id}: plugins/${id}/plugin.lock.json version "${localLock.version}" differs from ${ASSETS_LOCK_FILE} "${entry.version}"`,
      );
    }

    const localMedia = Object.entries(localLock.files).filter(([rel]) => MEDIA_PATH_RE.test(rel));
    const localMediaBytes = localMedia.reduce((sum, [, pin]) => sum + (Number(pin?.bytes) || 0), 0);
    if (localMedia.length !== entry.formalFiles) {
      errors.push(
        `${id}: plugin.lock.json media file count (${localMedia.length}) differs from ${ASSETS_LOCK_FILE} (${entry.formalFiles})`,
      );
    }
    if (localMediaBytes !== entry.formalBytes) {
      errors.push(
        `${id}: plugin.lock.json media byte total (${localMediaBytes}) differs from ${ASSETS_LOCK_FILE} (${entry.formalBytes})`,
      );
    }

    let spec;
    try {
      spec = pluginAssetSpec(root, id);
    } catch (error) {
      errors.push(`${id}: ${error.message}`);
      continue;
    }

    if (entry.mediaDigest !== computeMediaDigest(spec.files)) {
      errors.push(`${id}: mediaDigest differs from ${ASSETS_LOCK_FILE} or is missing`);
    }
    if (spec.files.size !== entry.formalFiles) {
      errors.push(
        `${id}: authoritative lock media count (${spec.files.size}) differs from ${ASSETS_LOCK_FILE} (${entry.formalFiles})`,
      );
    }
    if (spec.bytes !== entry.formalBytes) {
      errors.push(
        `${id}: authoritative lock media bytes (${spec.bytes}) differs from ${ASSETS_LOCK_FILE} (${entry.formalBytes})`,
      );
    }

    const relLock = releaseLockPath(root, id);
    if (relLock) {
      for (const [rel, pin] of spec.files) {
        const localPin = localLock.files[rel];
        if (!localPin || localPin.bytes !== pin.bytes || localPin.sha256 !== pin.sha256) {
          errors.push(`${id}: ${relLock} diverges from plugin.lock.json at ${rel}`);
        }
      }
    }

    for (const [rel, pin] of spec.files) {
      const target = path.join(pluginDir, ...rel.split('/'));
      const st = fs.lstatSync(target, { throwIfNoEntry: false });
      if (!st) {
        errors.push(`${id}: missing formal asset on disk: plugins/${id}/${rel}`);
        continue;
      }
      if (st.isSymbolicLink() || !st.isFile()) {
        errors.push(`${id}: formal asset is not a regular file (or is symlink): plugins/${id}/${rel}`);
        continue;
      }
      if (st.size !== pin.bytes) {
        errors.push(`${id}: byte size mismatch at plugins/${id}/${rel} (${st.size} != ${pin.bytes})`);
        continue;
      }
      const actualSha = sha256(fs.readFileSync(target));
      if (actualSha !== pin.sha256) {
        errors.push(`${id}: SHA-256 mismatch at plugins/${id}/${rel}`);
      }
    }

    totalFormalFiles += Number(entry.formalFiles) || 0;
    totalFormalBytes += Number(entry.formalBytes) || 0;
  }

  for (const id of managedMediaPluginIds(root, lock.plugins)) {
    if (!Object.hasOwn(lock.plugins, id)) {
      errors.push(`First-party media plugin "${id}" is missing from ${ASSETS_LOCK_FILE}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    lock,
    summary: {
      plugins: pluginIds.length,
      formalFiles: totalFormalFiles,
      formalBytes: totalFormalBytes,
      ref: String(lock.ref || ''),
      commit: String(lock.commit || ''),
    },
  };
}

function parseCheckArgs(argv) {
  const opts = {
    root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'),
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '-h' || arg === '--help') opts.help = true;
    else if (arg === '--root') {
      const val = argv[++i];
      if (!val || val.startsWith('--')) throw new Error('--root requires a directory path');
      opts.root = path.resolve(val);
    } else if (arg.startsWith('--root=')) {
      opts.root = path.resolve(arg.slice('--root='.length));
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

if (process.argv[1] && pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url) {
  try {
    const opts = parseCheckArgs(process.argv.slice(2));
    if (opts.help) {
      console.log('Usage: node tools/asset-sync/check.mjs [--root <dir>] [--json]');
      process.exit(0);
    }
    const result = checkAssetsLock(opts.root);
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(
        `assets:check OK — ${result.summary.plugins} plugins, ${result.summary.formalFiles} formal files (${result.summary.formalBytes} bytes), ref=${result.summary.ref}, commit=${result.summary.commit}`,
      );
    } else {
      console.error(`assets:check FAILED (${result.errors.length} error(s)):`);
      for (const err of result.errors) console.error(`  - ${err}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(`assets:check error: ${error.message}`);
    process.exitCode = 1;
  }
}
