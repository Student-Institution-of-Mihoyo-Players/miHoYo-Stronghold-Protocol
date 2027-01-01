// §8.4 compatibility/conflict detection & §8.5 transactional installer for plugin asset bundles.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { APP_VERSION } from '../../shared/constants.js';
import { formatVersionMismatchWarning } from './plugin-assets.mjs';
import { BundleError, resolveBundleJobs } from './plugin-bundle.mjs';

const validPin = (pin) => Number.isSafeInteger(pin?.bytes) && pin.bytes > 0 && /^[0-9a-f]{64}$/.test(pin.sha256);
const matches = (data, pin) =>
  data.length === pin.bytes && createHash('sha256').update(data).digest('hex') === pin.sha256;

function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), `.bundle-tx-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, data, { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readLocalLockFiles(spec) {
  const localLock = path.join(spec.dir, 'plugin.lock.json');
  if (!fs.existsSync(localLock)) return {};
  const lock = readJsonSafe(localLock);
  return lock && lock.id === spec.id && lock.files && typeof lock.files === 'object' ? lock.files : {};
}

/**
 * Inspect `dir/rel` without following symbolic links.
 * Throws `BUNDLE_LOCAL_CONFLICT` if any path segment is a symlink.
 */
function inspectPlainTarget(dir, rel, id) {
  const parts = String(rel).split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) {
    throw new BundleError('BUNDLE_INVALID_FORMAT', `${id}: invalid asset path "${rel}"`, { id, rel });
  }
  let cur = dir;
  for (const part of parts) {
    cur = path.join(cur, part);
    const st = fs.lstatSync(cur, { throwIfNoEntry: false });
    if (!st) return { targetPath: path.join(dir, ...parts), st: null };
    if (st.isSymbolicLink()) {
      throw new BundleError('BUNDLE_LOCAL_CONFLICT', `${id}: ${rel} traverses or targets a symbolic link`, { id, rel });
    }
  }
  return { targetPath: cur, st: fs.lstatSync(cur, { throwIfNoEntry: false }) };
}

function collectMissingParents(root, targetPath) {
  const created = [];
  let cur = path.dirname(targetPath);
  const rootResolved = path.resolve(root);
  while (path.resolve(cur) !== rootResolved && cur !== path.dirname(cur)) {
    if (fs.existsSync(cur)) break;
    created.push(path.relative(root, cur).split(path.sep).join('/'));
    cur = path.dirname(cur);
  }
  return created;
}

function rollbackJournalOps(root, txDir, journal) {
  const ops = Array.isArray(journal?.ops) ? journal.ops : [];
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    const targetPath = path.join(root, op.relPath);
    if (op.existed && op.backupRel) {
      const backupPath = path.join(txDir, op.backupRel);
      if (fs.existsSync(backupPath)) {
        writeAtomic(targetPath, fs.readFileSync(backupPath));
      }
    } else {
      fs.rmSync(targetPath, { force: true });
    }
  }
  const createdDirs = new Set();
  for (const op of ops) {
    if (Array.isArray(op.createdDirs)) {
      for (const dirRel of op.createdDirs) createdDirs.add(dirRel);
    }
  }
  // Remove deepest created empty directories first.
  const sortedDirs = [...createdDirs].sort((a, b) => b.length - a.length);
  for (const dirRel of sortedDirs) {
    const abs = path.join(root, dirRel);
    try {
      const entries = fs.readdirSync(abs);
      if (entries.length === 0) fs.rmdirSync(abs);
    } catch {
      /* ignore missing or non-empty dirs */
    }
  }
}

/**
 * Recover any interrupted bundle transactions under `.cache/plugin-assets/tx-*`.
 * @param {string} root
 */
export function recoverPendingBundleTransactions(root) {
  const cacheDir = path.join(root, '.cache', 'plugin-assets');
  if (!fs.existsSync(cacheDir)) return { recovered: 0 };
  let recovered = 0;
  for (const entry of fs.readdirSync(cacheDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('tx-')) continue;
    const txDir = path.join(cacheDir, entry.name);
    const journalPath = path.join(txDir, 'journal.json');
    const journal = readJsonSafe(journalPath);
    if (journal && journal.state === 'applying') {
      rollbackJournalOps(root, txDir, journal);
      recovered++;
    }
    fs.rmSync(txDir, { recursive: true, force: true });
  }
  return { recovered };
}

/**
 * §8.4 compatibility & local conflict verification + §8.5 transactional install + Layer 5 post-install verification.
 * Never modifies `plugin.json`, `plugin.lock.json`, or `assets.lock.json`.
 * Never caches the outer bundle ZIP, and never writes cache on `--check`.
 * @param {string} root
 * @param {string} archivePath
 * @param {{ check?: boolean, cache?: boolean, appVersion?: string, log?: ((msg: string) => void) | null, onBeforePostVerify?: ((ctx: { root: string, jobs: any[], txDir: string, ops: any[] }) => void | Promise<void>) | null }} [opts]
 */
export async function setupPluginAssetBundle(root, archivePath, opts = {}) {
  const { check = false, cache = true, appVersion = APP_VERSION, log = null, onBeforePostVerify = null } = opts;

  // Layers 1–4 before any disk write or transaction recovery.
  const { jobs } = resolveBundleJobs(archivePath, { root, appVersion });

  if (!check) {
    recoverPendingBundleTransactions(root);
  }

  /** @type {{ id: string, rel: string, targetPath: string, data: Buffer, pin: { bytes: number, sha256: string } }[]} */
  const installOps = [];
  /** @type {{ id: string, targetPath: string, rel: string, expectedPin: { bytes: number, sha256: string }, kind: 'installed' | 'ready' | 'preserved' }[]} */
  const postVerifyItems = [];
  const warnings = [];
  const pluginSummaries = [];
  let readyFiles = 0;
  let preservedFiles = 0;

  // §8.4 Compatibility & local conflict detection across ALL plugins before writing anything.
  for (const job of jobs) {
    const localFiles = readLocalLockFiles(job.spec);
    const entryByRel = new Map(job.entries.map((e) => [e.name, e.data]));
    let pluginInstalled = 0;
    let pluginReady = 0;
    let pluginPreserved = 0;

    if (job.versionMismatch) {
      warnings.push(formatVersionMismatchWarning(job.id, job.version, job.spec.version));
    }

    for (const [rel, pin] of job.spec.files) {
      const { targetPath, st } = inspectPlainTarget(job.spec.dir, rel, job.id);
      if (!st) {
        const data = entryByRel.get(rel);
        if (!data) {
          throw new BundleError('BUNDLE_INNER_LOCK_MISMATCH', `${job.id}: missing ${rel} in inner archive`, {
            id: job.id,
            rel,
          });
        }
        installOps.push({ id: job.id, rel, targetPath, data, pin });
        postVerifyItems.push({ id: job.id, targetPath, rel, expectedPin: pin, kind: 'installed' });
        pluginInstalled++;
        continue;
      }

      if (!st.isFile()) {
        throw new BundleError('BUNDLE_LOCAL_CONFLICT', `${job.id}: ${rel} exists and is not a regular file`, {
          id: job.id,
          rel,
        });
      }

      const diskData = fs.readFileSync(targetPath);
      if (matches(diskData, pin)) {
        readyFiles++;
        pluginReady++;
        postVerifyItems.push({ id: job.id, targetPath, rel, expectedPin: pin, kind: 'ready' });
        continue;
      }

      const localPin = localFiles[rel];
      if (validPin(localPin) && matches(diskData, localPin)) {
        preservedFiles++;
        pluginPreserved++;
        postVerifyItems.push({ id: job.id, targetPath, rel, expectedPin: localPin, kind: 'preserved' });
        continue;
      }

      throw new BundleError(
        'BUNDLE_LOCAL_CONFLICT',
        `${job.id}: existing local file ${rel} matches neither authoritative lock nor local plugin.lock.json`,
        { id: job.id, rel },
      );
    }

    pluginSummaries.push({
      id: job.id,
      version: job.version,
      expectedVersion: job.spec.version,
      installed: pluginInstalled,
      ready: pluginReady,
      preserved: pluginPreserved,
      total: job.spec.files.size,
    });
  }

  if (check) {
    return {
      status: installOps.length > 0 ? 'missing' : 'ready',
      pluginCount: jobs.length,
      installedFiles: 0,
      missingFiles: installOps.length,
      readyFiles,
      preservedFiles,
      cachedPackages: 0,
      warnings,
      plugins: pluginSummaries,
    };
  }

  // §8.5 Transactional staging, apply, and Layer 5 post-install verification.
  if (installOps.length > 0) {
    const cacheDir = path.join(root, '.cache', 'plugin-assets');
    const txDir = path.join(cacheDir, `tx-${randomUUID()}`);
    const journalPath = path.join(txDir, 'journal.json');
    const journalOps = [];
    const createdDirSet = new Set();

    try {
      fs.mkdirSync(txDir, { recursive: true });
      for (const op of installOps) {
        const relPath = path.relative(root, op.targetPath).split(path.sep).join('/');
        const existed = fs.existsSync(op.targetPath);
        const stageRel = path.posix.join('stage', op.id, op.rel);
        const backupRel = existed ? path.posix.join('backup', op.id, op.rel) : null;

        writeAtomic(path.join(txDir, stageRel), op.data);
        if (existed && backupRel) {
          writeAtomic(path.join(txDir, backupRel), fs.readFileSync(op.targetPath));
        }

        const missingParents = collectMissingParents(root, op.targetPath).filter((d) => !createdDirSet.has(d));
        for (const d of missingParents) createdDirSet.add(d);

        journalOps.push({
          id: op.id,
          rel: op.rel,
          relPath,
          stageRel,
          backupRel,
          existed,
          createdDirs: missingParents,
          bytes: op.pin.bytes,
          sha256: op.pin.sha256,
        });
      }

      writeAtomic(
        journalPath,
        JSON.stringify({ state: 'staging', createdAt: new Date().toISOString(), ops: journalOps }, null, 2),
      );
      writeAtomic(
        journalPath,
        JSON.stringify({ state: 'applying', createdAt: new Date().toISOString(), ops: journalOps }, null, 2),
      );

      for (const op of journalOps) {
        const stagePath = path.join(txDir, op.stageRel);
        const targetPath = path.join(root, op.relPath);
        writeAtomic(targetPath, fs.readFileSync(stagePath));
      }

      if (typeof onBeforePostVerify === 'function') {
        await onBeforePostVerify({ root, jobs, txDir, ops: journalOps });
      }

      // Layer 5: verify every installed/ready/preserved file on disk matches its expected size & SHA-256.
      for (const item of postVerifyItems) {
        const st = fs.lstatSync(item.targetPath, { throwIfNoEntry: false });
        if (!st || st.isSymbolicLink() || !st.isFile()) {
          throw new BundleError(
            'BUNDLE_POST_INSTALL_MISMATCH',
            `${item.id}: post-install verification failed for ${item.rel} (missing or non-regular file)`,
            { id: item.id, rel: item.rel },
          );
        }
        if (st.size !== item.expectedPin.bytes) {
          throw new BundleError(
            'BUNDLE_POST_INSTALL_MISMATCH',
            `${item.id}: post-install size mismatch for ${item.rel} (${st.size} != ${item.expectedPin.bytes})`,
            { id: item.id, rel: item.rel },
          );
        }
        const written = fs.readFileSync(item.targetPath);
        if (!matches(written, item.expectedPin)) {
          throw new BundleError(
            'BUNDLE_POST_INSTALL_MISMATCH',
            `${item.id}: post-install SHA-256 mismatch for ${item.rel}`,
            { id: item.id, rel: item.rel },
          );
        }
      }

      writeAtomic(
        journalPath,
        JSON.stringify({ state: 'committed', createdAt: new Date().toISOString(), ops: journalOps }, null, 2),
      );
      fs.rmSync(txDir, { recursive: true, force: true });
    } catch (error) {
      try {
        rollbackJournalOps(root, txDir, { ops: journalOps });
      } catch (rollbackError) {
        throw new BundleError(
          'BUNDLE_TRANSACTION_FAILED',
          `Bundle install failed and rollback encountered an error: ${rollbackError.message}`,
          { causeMessage: error.message },
          { cause: rollbackError },
        );
      } finally {
        fs.rmSync(txDir, { recursive: true, force: true });
      }
      if (error instanceof BundleError) throw error;
      throw new BundleError('BUNDLE_TRANSACTION_FAILED', `Bundle transaction failed: ${error.message}`, null, {
        cause: error,
      });
    }
  }

  // Cache verified inner plugin ZIPs (NEVER cache the outer bundle ZIP).
  let cachedPackages = 0;
  if (cache) {
    for (const job of jobs) {
      const targetCache = job.spec.cache;
      const expectedSha = createHash('sha256').update(job.innerZip).digest('hex');
      let alreadyCached = false;
      try {
        const existing = fs.readFileSync(targetCache);
        if (
          existing.length === job.innerZip.length &&
          createHash('sha256').update(existing).digest('hex') === expectedSha
        ) {
          alreadyCached = true;
        }
      } catch {
        /* cache miss */
      }
      if (!alreadyCached) {
        writeAtomic(targetCache, job.innerZip);
      }
      cachedPackages++;
    }
  }

  if (typeof log === 'function') {
    log(
      `Bundle install complete: ${jobs.length} plugins (${installOps.length} installed, ${readyFiles} ready, ${preservedFiles} preserved)`,
    );
  }

  return {
    status: installOps.length > 0 ? 'installed' : 'ready',
    pluginCount: jobs.length,
    installedFiles: installOps.length,
    missingFiles: 0,
    readyFiles,
    preservedFiles,
    cachedPackages,
    warnings,
    plugins: pluginSummaries,
  };
}
