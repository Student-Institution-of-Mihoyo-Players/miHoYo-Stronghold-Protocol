// Transactional staged apply & rollback for developer asset sync.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../../server/data.js';
import { packPlugin, plainPath } from '../../server/plugins/pack.js';
import { listPluginFiles, readVanillaAssets } from '../../server/plugins/registry.js';
import { LOCK_FILE } from '../../shared/plugins/visual.js';
import { refreshCurrencyProtocolReleaseLock } from '../assets/currency-protocol.mjs';
import { MARCH7_LOCK, MARCH7_RELEASE_LOCK } from '../assets/march7.mjs';
import { MEDIA_PATH_RE } from '../assets/plugin-assets.mjs';
import { ASSETS_LOCK_FILE, checkAssetsLock } from './check.mjs';
import { BUNDLE_FILENAME, SyncError } from './stage.mjs';

const CURRENCY_PROTOCOL_RELEASE_LOCK = 'tools/assets/currency-protocol-release.json';

function writeAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = path.join(path.dirname(filePath), `.asset-sync-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, data, { flag: 'wx' });
    fs.renameSync(temp, filePath);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function updateManifestVersionText(rawText, manifestJson, nextVersion) {
  let replaced = false;
  const topLevelRe = /^(\s{2}"version"\s*:\s*)"(?:[^"\\]|\\.)*"/m;
  let updated = rawText.replace(topLevelRe, (_, prefix) => {
    replaced = true;
    return `${prefix}${JSON.stringify(nextVersion)}`;
  });
  if (!replaced) {
    const anyVersionRe = /("version"\s*:\s*)"(?:[^"\\]|\\.)*"/;
    updated = rawText.replace(anyVersionRe, (_, prefix) => {
      replaced = true;
      return `${prefix}${JSON.stringify(nextVersion)}`;
    });
  }
  if (replaced) {
    try {
      const parsed = JSON.parse(updated);
      const expected = { ...manifestJson, version: nextVersion };
      if (parsed && parsed.version === nextVersion && JSON.stringify(parsed) === JSON.stringify(expected)) {
        return updated;
      }
    } catch {
      /* fall through to JSON.stringify fallback */
    }
  }
  return `${JSON.stringify({ ...manifestJson, version: nextVersion }, null, 2)}\n`;
}

function collectMissingParents(root, targetPath) {
  const created = [];
  let cur = path.dirname(targetPath);
  const rootResolved = path.resolve(root);
  while (path.resolve(cur) !== rootResolved && cur !== path.dirname(cur)) {
    if (fs.existsSync(cur)) break;
    created.push(cur);
    cur = path.dirname(cur);
  }
  return created;
}

function rollbackOps(ops) {
  const createdDirs = new Set();
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i];
    if (op.existed && op.backupData !== null) {
      writeAtomic(op.filePath, op.backupData);
    } else if (!op.existed) {
      fs.rmSync(op.filePath, { force: true });
    }
    for (const dir of op.createdDirs || []) createdDirs.add(dir);
  }
  const sortedDirs = [...createdDirs].sort((a, b) => b.length - a.length);
  for (const dir of sortedDirs) {
    try {
      if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
        fs.rmdirSync(dir);
      }
    } catch {
      /* ignore non-empty or already removed */
    }
  }
}

/**
 * Refresh `tools/assets/march7-release.json` hermetically under `root`,
 * matching `tools/assets/march7.mjs`'s media filter and JSON format.
 * @param {string} root
 */
export function refreshMarch7ReleaseLock(root) {
  const lock = JSON.parse(fs.readFileSync(plainPath(root, MARCH7_LOCK), 'utf8'));
  const files = Object.fromEntries(Object.entries(lock.files || {}).filter(([name]) => MEDIA_PATH_RE.test(name)));
  const release = { id: lock.id, version: lock.version, files };
  const file = plainPath(root, MARCH7_RELEASE_LOCK);
  writeAtomic(file, `${JSON.stringify(release, null, 2)}\n`);
  return file;
}

function buildAssetsLockDoc(staged) {
  const plugins = {};
  const sorted = [...staged.plugins].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const p of sorted) {
    plugins[p.id] = {
      version: p.version,
      package: p.packageName,
      packageSha256: p.packageSha256,
      packageBytes: p.packageBytes,
      formalFiles: p.formalFiles,
      formalBytes: p.formalBytes,
      mediaDigest: p.mediaDigest,
    };
  }
  return {
    schemaVersion: 1,
    assetsRepo: staged.assetsRepo,
    ref: staged.ref,
    commit: staged.commit,
    bundle: {
      filename: BUNDLE_FILENAME,
      bytes: staged.bundleBytes,
      sha256: staged.bundleSha256,
    },
    plugins,
  };
}

function gitDiffSummary(root) {
  try {
    const inside = spawnSync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    if (inside.status !== 0) return [];
    const st = spawnSync('git', ['-C', root, 'status', '--short', '--', ASSETS_LOCK_FILE, 'plugins', 'tools/assets'], {
      encoding: 'utf8',
      timeout: 10000,
    });
    if (st.status !== 0 || !st.stdout) return [];
    return st.stdout.trimEnd().split(/\r?\n/).filter(Boolean);
  } catch {
    return [];
  }
}

function sortPluginsByRequires(plugins, requiresById) {
  const byId = new Map(plugins.map((p) => [p.id, p]));
  const inDegree = new Map();
  const dependents = new Map();
  for (const p of plugins) {
    inDegree.set(p.id, 0);
    dependents.set(p.id, []);
  }
  for (const p of plugins) {
    for (const dep of requiresById.get(p.id) || []) {
      if (!byId.has(dep) || dep === p.id) continue;
      inDegree.set(p.id, inDegree.get(p.id) + 1);
      dependents.get(dep).push(p.id);
    }
  }
  const ready = plugins
    .filter((p) => inDegree.get(p.id) === 0)
    .map((p) => p.id)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const ordered = [];
  while (ready.length) {
    const id = ready.shift();
    ordered.push(byId.get(id));
    for (const next of dependents.get(id)) {
      const deg = inDegree.get(next) - 1;
      inDegree.set(next, deg);
      if (deg === 0) {
        ready.push(next);
        ready.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      }
    }
  }
  if (ordered.length < plugins.length) {
    const seen = new Set(ordered.map((p) => p.id));
    for (const p of plugins) if (!seen.has(p.id)) ordered.push(p);
  }
  return ordered;
}

/**
 * Stage each plugin in an isolated directory (without live unlocked/extra media), run `packPlugin()` and
 * `checkPluginFolder()`, atomically apply updates with full backup/rollback, refresh dedicated release locks,
 * write `assets.lock.json`, and verify via `checkAssetsLock(root)`.
 * @param {string} root
 * @param {import('./stage.mjs').stageSyncSource extends (...a: any[]) => Promise<infer R> ? R : any} staged
 * @param {{
 *   dryRun?: boolean,
 *   dataDir?: string,
 *   packPluginFn?: typeof packPlugin,
 *   onAfterPluginApply?: ((id: string, ctx: { root: string }) => void) | null,
 *   onBeforeAssetsLock?: ((ctx: { root: string }) => void) | null,
 *   onBeforeVerify?: ((ctx: { root: string }) => void) | null,
 * }} [opts]
 */
export async function applyAssetSync(root, staged, opts = {}) {
  const {
    dryRun = false,
    dataDir = fs.existsSync(path.join(root, 'data')) ? path.join(root, 'data') : DATA_DIR,
    packPluginFn = packPlugin,
    onAfterPluginApply = null,
    onBeforeAssetsLock = null,
    onBeforeVerify = null,
  } = opts;

  const stageBase = path.join(root, '.cache', 'asset-sync', `tx-${randomUUID()}`);
  const stagePluginsDir = path.join(stageBase, 'plugins');

  try {
    fs.mkdirSync(stagePluginsDir, { recursive: true });
    const vanilla = readVanillaAssets(dataDir);

    /** @type {Map<string, { plugin: any, liveDir: string, stageDir: string, versionChanged: boolean, liveManifestData: Buffer | null, nextManifestData: Buffer | null }>} */
    const prepared = new Map();
    /** @type {Map<string, string[]>} */
    const requiresById = new Map();

    // 1. Construct clean per-plugin staging directories (only non-media files + verified bundle media).
    for (const p of staged.plugins) {
      const liveDir = plainPath(root, `plugins/${p.id}`);
      const manifestPath = plainPath(liveDir, 'plugin.json');
      if (!fs.existsSync(manifestPath)) {
        throw new SyncError('SYNC_PLUGIN_MISSING', `Plugin manifest not found: plugins/${p.id}/plugin.json`, {
          id: p.id,
        });
      }

      const stageDir = path.join(stagePluginsDir, p.id);
      fs.mkdirSync(stageDir, { recursive: true });

      const listed = listPluginFiles(liveDir);
      for (const f of listed) {
        if (f.link) {
          throw new SyncError('SYNC_UNSAFE_FILE', `plugins/${p.id}/${f.rel} is a symbolic link`, {
            id: p.id,
            rel: f.rel,
          });
        }
        if (f.rel === LOCK_FILE || MEDIA_PATH_RE.test(f.rel)) continue;
        const dest = path.join(stageDir, ...f.rel.split('/'));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(plainPath(liveDir, f.rel), dest);
      }

      const liveManifestBuf = fs.readFileSync(manifestPath);
      const liveManifestText = liveManifestBuf.toString('utf8');
      const manifestJson = JSON.parse(liveManifestText);
      requiresById.set(
        p.id,
        manifestJson.requires && typeof manifestJson.requires === 'object' ? Object.keys(manifestJson.requires) : [],
      );
      const versionChanged = manifestJson.version !== p.version;
      let nextManifestData = null;
      if (versionChanged) {
        const nextText = updateManifestVersionText(liveManifestText, manifestJson, p.version);
        nextManifestData = Buffer.from(nextText, 'utf8');
        writeAtomic(path.join(stageDir, 'plugin.json'), nextManifestData);
      }

      for (const entry of p.entries) {
        const dest = path.join(stageDir, ...entry.name.split('/'));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, entry.data);
      }

      prepared.set(p.id, {
        plugin: p,
        liveDir,
        stageDir,
        versionChanged,
        liveManifestData: liveManifestBuf,
        nextManifestData,
      });
    }

    // 2. Run packPlugin (which also calls checkPluginFolder) on every clean staged directory BEFORE touching live files.
    // Pack required dependencies first so dependents (e.g. currency-roster-test requiring a script plugin) see their fresh locks.
    const plannedPlugins = [];
    for (const p of sortPluginsByRequires(staged.plugins, requiresById)) {
      const info = prepared.get(p.id);
      const packResult = packPluginFn(info.stageDir, {
        vanilla,
        dataDir,
        where: `plugins/${p.id}/`,
      });
      if (!packResult?.wrote || packResult.build?.problems?.length) {
        const reasons = packResult?.build?.problems?.join('; ') || 'packPlugin did not write lock';
        throw new SyncError('SYNC_PACK_FAILED', `packPlugin failed for ${p.id}: ${reasons}`, {
          id: p.id,
          problems: packResult?.build?.problems || [],
        });
      }
      if (!packResult.check || packResult.check.problems?.length) {
        const reasons = packResult.check?.problems?.join('; ') || 'checkPluginFolder failed';
        throw new SyncError('SYNC_CHECK_FAILED', `checkPluginFolder failed for ${p.id}: ${reasons}`, {
          id: p.id,
          problems: packResult.check?.problems || [],
        });
      }

      const stageLockBuf = fs.readFileSync(path.join(info.stageDir, LOCK_FILE));
      const liveLockPath = plainPath(info.liveDir, LOCK_FILE);
      const liveLockBuf = fs.existsSync(liveLockPath) ? fs.readFileSync(liveLockPath) : null;
      const liveLockJson = liveLockBuf ? readJsonSafe(liveLockPath) : null;
      const lockChanged = !liveLockBuf || Buffer.compare(stageLockBuf, liveLockBuf) !== 0;

      const changedMedia = [];
      const newMediaPaths = new Set();
      for (const entry of p.entries) {
        newMediaPaths.add(entry.name);
        const liveMediaPath = plainPath(info.liveDir, entry.name);
        const existing = fs.existsSync(liveMediaPath) ? fs.readFileSync(liveMediaPath) : null;
        if (!existing || Buffer.compare(existing, entry.data) !== 0) {
          changedMedia.push({ rel: entry.name, data: entry.data, filePath: liveMediaPath });
        }
      }

      // Only remove media entries that were previously in plugin.lock.json and are no longer in the formal bundle;
      // never touch unlocked archive files or extra user files.
      const removedMedia = [];
      if (liveLockJson?.files && typeof liveLockJson.files === 'object') {
        for (const rel of Object.keys(liveLockJson.files)) {
          if (MEDIA_PATH_RE.test(rel) && !newMediaPaths.has(rel)) {
            const target = plainPath(info.liveDir, rel);
            if (fs.existsSync(target)) {
              removedMedia.push({ rel, filePath: target });
            }
          }
        }
      }

      plannedPlugins.push({
        id: p.id,
        fromVersion: liveLockJson?.version || null,
        toVersion: p.version,
        versionChanged: info.versionChanged,
        nextManifestData: info.nextManifestData,
        lockChanged,
        stageLockBuf,
        changedMedia,
        removedMedia,
        liveDir: info.liveDir,
      });
    }
    plannedPlugins.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const nextAssetsLockDoc = buildAssetsLockDoc(staged);
    const nextAssetsLockBuf = Buffer.from(`${JSON.stringify(nextAssetsLockDoc, null, 2)}\n`, 'utf8');
    const assetsLockPath = path.join(root, ASSETS_LOCK_FILE);
    const oldAssetsLockBuf = fs.existsSync(assetsLockPath) ? fs.readFileSync(assetsLockPath) : null;
    const assetsLockChanged = !oldAssetsLockBuf || Buffer.compare(oldAssetsLockBuf, nextAssetsLockBuf) !== 0;

    const changedPlugins = plannedPlugins
      .filter((p) => p.versionChanged || p.lockChanged || p.changedMedia.length > 0 || p.removedMedia.length > 0)
      .map((p) => ({
        id: p.id,
        fromVersion: p.fromVersion,
        toVersion: p.toVersion,
        versionChanged: p.versionChanged,
        lockChanged: p.lockChanged,
        updatedMedia: p.changedMedia.length,
        removedMedia: p.removedMedia.length,
      }));

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        ref: staged.ref,
        commit: staged.commit,
        bundleBytes: staged.bundleBytes,
        bundleSha256: staged.bundleSha256,
        pluginCount: staged.plugins.length,
        changedPlugins,
        assetsLockChanged,
        refreshedReleaseLocks: [],
        gitSummary: [],
      };
    }

    // 3. Atomic apply with full backup & rollback on any error.
    /** @type {{ filePath: string, existed: boolean, backupData: Buffer | null, createdDirs: string[] }[]} */
    const appliedOps = [];
    const createdDirSet = new Set();

    const recordAndWrite = (filePath, data) => {
      const existed = fs.existsSync(filePath);
      const st = existed ? fs.lstatSync(filePath) : null;
      if (st && st.isSymbolicLink()) {
        throw new SyncError('SYNC_UNSAFE_FILE', `Refusing to write through symbolic link: ${filePath}`, { filePath });
      }
      const backupData = existed ? fs.readFileSync(filePath) : null;
      const createdDirs = collectMissingParents(root, filePath).filter((d) => !createdDirSet.has(d));
      for (const d of createdDirs) createdDirSet.add(d);
      appliedOps.push({ filePath, existed, backupData, createdDirs });
      writeAtomic(filePath, data);
    };

    const recordAndDelete = (filePath) => {
      if (!fs.existsSync(filePath)) return;
      const st = fs.lstatSync(filePath);
      if (st.isSymbolicLink()) {
        throw new SyncError('SYNC_UNSAFE_FILE', `Refusing to delete symbolic link: ${filePath}`, { filePath });
      }
      const backupData = fs.readFileSync(filePath);
      appliedOps.push({ filePath, existed: true, backupData, createdDirs: [] });
      fs.rmSync(filePath, { force: true });
    };

    const backupExistingBeforeExternalWrite = (filePath) => {
      const existed = fs.existsSync(filePath);
      const backupData = existed ? fs.readFileSync(filePath) : null;
      const createdDirs = collectMissingParents(root, filePath).filter((d) => !createdDirSet.has(d));
      for (const d of createdDirs) createdDirSet.add(d);
      appliedOps.push({ filePath, existed, backupData, createdDirs });
    };

    const refreshedReleaseLocks = [];

    try {
      for (const plan of plannedPlugins) {
        if (plan.versionChanged && plan.nextManifestData) {
          recordAndWrite(plainPath(plan.liveDir, 'plugin.json'), plan.nextManifestData);
        }
        for (const item of plan.changedMedia) {
          recordAndWrite(item.filePath, item.data);
        }
        for (const item of plan.removedMedia) {
          recordAndDelete(item.filePath);
        }
        if (plan.lockChanged) {
          recordAndWrite(plainPath(plan.liveDir, LOCK_FILE), plan.stageLockBuf);
        }
        if (typeof onAfterPluginApply === 'function') {
          onAfterPluginApply(plan.id, { root });
        }
      }

      // Refresh dedicated release locks when affected (or out of sync).
      const march7Plan = plannedPlugins.find((p) => p.id === 'hsr-march-test');
      const march7RelPath = path.join(root, MARCH7_RELEASE_LOCK);
      if (march7Plan && fs.existsSync(march7RelPath)) {
        const march7Changed =
          march7Plan.versionChanged ||
          march7Plan.lockChanged ||
          march7Plan.changedMedia.length > 0 ||
          march7Plan.removedMedia.length > 0 ||
          readJsonSafe(march7RelPath)?.version !== march7Plan.toVersion;
        if (march7Changed) {
          backupExistingBeforeExternalWrite(march7RelPath);
          refreshMarch7ReleaseLock(root);
          refreshedReleaseLocks.push(MARCH7_RELEASE_LOCK);
        }
      }

      const cpPlan = plannedPlugins.find((p) => p.id === 'currency-protocol');
      const cpRelPath = path.join(root, CURRENCY_PROTOCOL_RELEASE_LOCK);
      if (cpPlan && fs.existsSync(cpRelPath)) {
        const cpChanged =
          cpPlan.versionChanged ||
          cpPlan.lockChanged ||
          cpPlan.changedMedia.length > 0 ||
          cpPlan.removedMedia.length > 0 ||
          readJsonSafe(cpRelPath)?.version !== cpPlan.toVersion;
        if (cpChanged) {
          backupExistingBeforeExternalWrite(cpRelPath);
          refreshCurrencyProtocolReleaseLock(root);
          refreshedReleaseLocks.push(CURRENCY_PROTOCOL_RELEASE_LOCK);
        }
      }

      if (typeof onBeforeAssetsLock === 'function') {
        onBeforeAssetsLock({ root });
      }

      if (assetsLockChanged) {
        recordAndWrite(assetsLockPath, nextAssetsLockBuf);
      }

      if (typeof onBeforeVerify === 'function') {
        onBeforeVerify({ root });
      }

      const check = checkAssetsLock(root);
      if (!check.ok) {
        throw new SyncError('SYNC_VERIFY_FAILED', `Post-sync assets:check failed: ${check.errors.join('; ')}`, {
          errors: check.errors,
        });
      }
    } catch (error) {
      rollbackOps(appliedOps);
      throw error;
    }

    return {
      ok: true,
      dryRun: false,
      ref: staged.ref,
      commit: staged.commit,
      bundleBytes: staged.bundleBytes,
      bundleSha256: staged.bundleSha256,
      pluginCount: staged.plugins.length,
      changedPlugins,
      assetsLockChanged,
      refreshedReleaseLocks,
      gitSummary: gitDiffSummary(root),
    };
  } finally {
    fs.rmSync(stageBase, { recursive: true, force: true });
    if (staged?.cleanupStageDir) {
      fs.rmSync(staged.cleanupStageDir, { recursive: true, force: true });
    }
  }
}
