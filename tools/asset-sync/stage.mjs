// Stage and verify asset bundle sources (--local or --tag) for developer asset sync.
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readPluginZip } from '../../server/plugins/zip.js';
import { APP_VERSION } from '../../shared/constants.js';
import { isPackPath } from '../../shared/plugins/manifest.js';
import { MEDIA_PATH_RE } from '../assets/plugin-assets.mjs';
import { BUNDLE_LIMITS, BundleError, readPluginAssetBundle, validateBundleManifest } from '../assets/plugin-bundle.mjs';
import { computeMediaDigest } from './check.mjs';

export const DEFAULT_ASSETS_REPO = 'Student-Institution-of-Mihoyo-Players/miHoYo-Stronghold-Protocol-assets';
export const BUNDLE_FILENAME = 'miHoYo-Stronghold-Protocol-assets.zip';

const COMMIT_SHA_RE = /^[0-9a-f]{40}$/i;
const SAFE_TAG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export class SyncError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {unknown} [details]
   * @param {ErrorOptions} [options]
   */
  constructor(code, message, details = null, options = undefined) {
    super(message, options);
    this.name = 'SyncError';
    this.code = code;
    this.details = details;
  }
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function resolveAppVersion(root) {
  const pkg = readJsonSafe(path.join(root, 'package.json'));
  return typeof pkg?.version === 'string' && pkg.version.trim() ? pkg.version.trim() : APP_VERSION;
}

function resolveAssetsRepoSlug(root) {
  const lock = readJsonSafe(path.join(root, 'assets.lock.json'));
  return typeof lock?.assetsRepo === 'string' && lock.assetsRepo.trim() ? lock.assetsRepo.trim() : DEFAULT_ASSETS_REPO;
}

function defaultGitExec(args, cwd) {
  return spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 30000 });
}

function readGitMeta(repoDir, gitExec = defaultGitExec) {
  let commit = 'local';
  let ref = 'local';
  try {
    const rev = gitExec(['rev-parse', '--verify', 'HEAD'], repoDir);
    if (rev && rev.status === 0) {
      const sha = String(rev.stdout || '').trim();
      if (COMMIT_SHA_RE.test(sha)) commit = sha.toLowerCase();
    }
    const branch = gitExec(['symbolic-ref', '--short', 'HEAD'], repoDir);
    if (branch && branch.status === 0 && String(branch.stdout || '').trim()) {
      ref = String(branch.stdout).trim();
    } else if (commit !== 'local') {
      const tag = gitExec(['describe', '--tags', '--exact-match', 'HEAD'], repoDir);
      if (tag && tag.status === 0 && String(tag.stdout || '').trim()) {
        ref = String(tag.stdout).trim();
      }
    }
  } catch {
    // Fall back to local when git metadata is unavailable or repo has no commits yet.
  }
  return { commit, ref };
}

function resolveLocalAssetsRepoDir(bundlePath, explicitAssetsRepo) {
  if (explicitAssetsRepo) return path.resolve(explicitAssetsRepo);
  const bundleDir = path.dirname(bundlePath);
  if (path.basename(bundleDir) === 'dist') {
    return path.resolve(bundleDir, '..');
  }
  return bundleDir;
}

function verifyInnerPackagesForSync(bundle) {
  const { manifest, packages } = bundle;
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

  let totalFormalBytes = 0;
  const plugins = [];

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
    const pkgSha = sha256(innerZip);
    if (pkgSha !== item.sha256) {
      throw new BundleError(
        'BUNDLE_PACKAGE_HASH_MISMATCH',
        `Package ${item.package} SHA-256 mismatch (expected ${item.sha256}, got ${pkgSha})`,
        { id: item.id, package: item.package, expected: item.sha256, actual: pkgSha },
      );
    }

    let entries;
    try {
      entries = readPluginZip(innerZip, { maxBytes: BUNDLE_LIMITS.maxInstalledTotalBytes, maxFiles: 5000 });
    } catch (error) {
      throw new BundleError(
        'BUNDLE_INVALID_FORMAT',
        `${item.package}: invalid inner plugin ZIP: ${error.message}`,
        null,
        {
          cause: error,
        },
      );
    }
    if (!entries.length) {
      throw new BundleError('BUNDLE_MANIFEST_INVALID', `${item.package}: inner plugin ZIP has no entries`, {
        id: item.id,
      });
    }

    let formalBytes = 0;
    for (const entry of entries) {
      if (!MEDIA_PATH_RE.test(entry.name) || !isPackPath(entry.name)) {
        throw new BundleError(
          'BUNDLE_INVALID_FORMAT',
          `${item.id}: invalid formal media entry path "${entry.name}" in ${item.package}`,
          { id: item.id, rel: entry.name },
        );
      }
      if (entry.data.length <= 0 || entry.data.length > BUNDLE_LIMITS.maxFormalFileBytes) {
        throw new BundleError(
          'BUNDLE_INNER_LOCK_MISMATCH',
          `${item.id}: formal file ${entry.name} (${entry.data.length} bytes) violates size limits (1..5 MiB)`,
          { id: item.id, rel: entry.name, bytes: entry.data.length },
        );
      }
      formalBytes += entry.data.length;
    }

    totalFormalBytes += formalBytes;
    if (totalFormalBytes > BUNDLE_LIMITS.maxInstalledTotalBytes) {
      throw new BundleError(
        'BUNDLE_PACKAGE_SIZE_EXCEEDED',
        `Total formal asset size (${totalFormalBytes} bytes) exceeds 300 MiB limit`,
        { totalFormalBytes, maxBytes: BUNDLE_LIMITS.maxInstalledTotalBytes },
      );
    }

    if (item.formalFiles !== undefined && entries.length !== item.formalFiles) {
      throw new BundleError(
        'BUNDLE_MANIFEST_INVALID',
        `${item.id}: inner ZIP entry count (${entries.length}) differs from manifest formalFiles (${item.formalFiles})`,
        { id: item.id },
      );
    }
    if (item.formalBytes !== undefined && formalBytes !== item.formalBytes) {
      throw new BundleError(
        'BUNDLE_MANIFEST_INVALID',
        `${item.id}: inner ZIP formal byte total (${formalBytes}) differs from manifest formalBytes (${item.formalBytes})`,
        { id: item.id },
      );
    }

    plugins.push({
      id: item.id,
      version: item.version,
      name: item.name || item.id,
      packageName: item.package,
      packageBytes: innerZip.length,
      packageSha256: pkgSha,
      formalFiles: entries.length,
      formalBytes,
      innerZip,
      entries,
    });
  }

  plugins.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return plugins;
}

function defaultFetchManifest({ assetsRepo, commit, file }) {
  const result = spawnSync(
    'gh',
    ['api', '-H', 'Accept: application/vnd.github.raw+json', `repos/${assetsRepo}/contents/${file}?ref=${commit}`],
    { encoding: 'utf8', timeout: 30000, maxBuffer: BUNDLE_LIMITS.maxManifestBytes },
  );
  if (result.status !== 0) {
    const detail = result.stderr?.trim() || result.error?.message || 'gh api failed';
    throw new SyncError('SYNC_FETCH_FAILED', `Cannot fetch ${assetsRepo}@${commit}/${file}: ${detail}`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    throw new SyncError('SYNC_FETCH_FAILED', `Invalid JSON at ${assetsRepo}@${commit}/${file}`, null, { cause: error });
  }
}

// Both sources use the same checks. Only the manifest reader changes, and file names come from validated IDs.
async function verifySyncBundle(bundlePath, { root, appVersion, readManifest, mode }) {
  const bundle = readPluginAssetBundle(bundlePath);
  const manifest = validateBundleManifest(bundle.manifest, { root, appVersion });
  const bundleBytes = bundle.archiveBytes;
  const bundleSha256 = bundle.archiveSha256;
  const untrusted = (reason, details = null) =>
    new SyncError(
      mode === 'tag' ? 'SYNC_UNTRUSTED_RELEASE_BUNDLE' : 'SYNC_UNTRUSTED_LOCAL_BUNDLE',
      `Untrusted ${mode === 'tag' ? 'release' : 'local'} bundle: ${reason}`,
      details,
    );

  const master = await readManifest('manifests/manifest.json');
  if (
    master?.format !== 'stronghold-plugin-assets-index' ||
    master.schemaVersion !== 1 ||
    !Array.isArray(master.plugins) ||
    master.plugins.some((p) => typeof p?.id !== 'string')
  ) {
    throw untrusted('invalid assets repo master manifest at manifests/manifest.json');
  }
  // Local source manifests may precede the first build. Releases must always pin the complete ZIP.
  const requireBundlePin = mode === 'tag' || master.bundleSha256 != null || master.bundleBytes != null;
  if (requireBundlePin && (master.bundleSha256 !== bundleSha256 || master.bundleBytes !== bundleBytes)) {
    throw untrusted('bundle SHA-256 or byte size does not match assets repo manifests/manifest.json', {
      expectedSha256: master.bundleSha256,
      actualSha256: bundleSha256,
      expectedBytes: master.bundleBytes,
      actualBytes: bundleBytes,
    });
  }

  if (manifest.plugins.length !== master.plugins.length) {
    throw untrusted(
      `plugin count (${manifest.plugins.length}) does not match manifests/manifest.json (${master.plugins.length})`,
    );
  }

  const plugins = verifyInnerPackagesForSync({ manifest, packages: bundle.packages });
  const masterById = new Map(master.plugins.map((p) => [p.id, p]));
  for (const plugin of plugins) {
    const mp = masterById.get(plugin.id);
    if (
      !mp ||
      mp.version !== plugin.version ||
      mp.package !== plugin.packageName ||
      mp.formalFiles !== plugin.formalFiles ||
      mp.formalBytes !== plugin.formalBytes
    ) {
      throw untrusted(`${plugin.id} metadata mismatches manifests/manifest.json`, { id: plugin.id });
    }

    const file = `manifests/plugins/${plugin.id}.json`;
    const pm = await readManifest(file);
    if (pm?.schemaVersion !== 1 || pm.id !== plugin.id || pm.version !== plugin.version) {
      throw untrusted(`${file} missing or version mismatch`, { id: plugin.id });
    }
    const formalFiles = pm.formal?.files;
    if (
      !formalFiles ||
      typeof formalFiles !== 'object' ||
      Array.isArray(formalFiles) ||
      pm.formal.count !== plugin.formalFiles ||
      pm.formal.bytes !== plugin.formalBytes ||
      Object.keys(formalFiles).length !== plugin.entries.length
    ) {
      throw untrusted(`${file} file counts/bytes mismatch`, { id: plugin.id });
    }
    for (const entry of plugin.entries) {
      const pin = formalFiles[entry.name];
      if (!pin || pin.bytes !== entry.data.length || sha256(entry.data) !== pin.sha256) {
        throw untrusted(`${plugin.id}/${entry.name} does not match ${file}`, { id: plugin.id, rel: entry.name });
      }
    }
    plugin.mediaDigest = computeMediaDigest(Object.entries(formalFiles));
    if (pm.mediaDigest !== plugin.mediaDigest || mp.mediaDigest !== plugin.mediaDigest) {
      throw untrusted(`${plugin.id} mediaDigest mismatch in assets repo manifests`, { id: plugin.id });
    }
  }

  return { manifest, plugins, bundleBytes, bundleSha256 };
}

function defaultDownloadRelease({ tag, assetsRepo, destDir, filename }) {
  const res = spawnSync(
    'gh',
    ['release', 'download', tag, '--repo', assetsRepo, '--pattern', filename, '--dir', destDir, '--clobber'],
    { encoding: 'utf8', timeout: 120000 },
  );
  if (res.error || res.status !== 0) {
    const detail = (res.stderr || res.stdout || res.error?.message || '').trim();
    throw new SyncError(
      'SYNC_FETCH_FAILED',
      `Failed to download ${filename} for tag ${tag} from ${assetsRepo}${detail ? `: ${detail}` : ''}`,
      { tag, assetsRepo },
    );
  }
  return path.join(destDir, filename);
}

function defaultResolveTagCommit({ tag, assetsRepo }) {
  const remoteUrl = `https://github.com/${assetsRepo}.git`;
  const ls = spawnSync('git', ['ls-remote', '--tags', remoteUrl, `refs/tags/${tag}^{}`, `refs/tags/${tag}`], {
    encoding: 'utf8',
    timeout: 30000,
  });
  if (!ls.error && ls.status === 0 && ls.stdout) {
    const lines = ls.stdout.trim().split(/\r?\n/).filter(Boolean);
    const deref = lines.find((line) => line.endsWith(`refs/tags/${tag}^{}`));
    const direct = lines.find((line) => line.endsWith(`refs/tags/${tag}`));
    const chosen = deref || direct;
    if (chosen) {
      const sha = chosen.split(/\s+/)[0];
      if (COMMIT_SHA_RE.test(sha)) return sha.toLowerCase();
    }
  }

  const ghRef = spawnSync('gh', ['api', `repos/${assetsRepo}/git/ref/tags/${tag}`], {
    encoding: 'utf8',
    timeout: 30000,
  });
  if (!ghRef.error && ghRef.status === 0 && ghRef.stdout) {
    try {
      const parsed = JSON.parse(ghRef.stdout);
      if (parsed?.object?.type === 'commit' && COMMIT_SHA_RE.test(parsed.object.sha || '')) {
        return parsed.object.sha.toLowerCase();
      }
      if (parsed?.object?.type === 'tag' && COMMIT_SHA_RE.test(parsed.object.sha || '')) {
        const ghTag = spawnSync('gh', ['api', `repos/${assetsRepo}/git/tags/${parsed.object.sha}`], {
          encoding: 'utf8',
          timeout: 30000,
        });
        if (!ghTag.error && ghTag.status === 0 && ghTag.stdout) {
          const tagObj = JSON.parse(ghTag.stdout);
          if (COMMIT_SHA_RE.test(tagObj?.object?.sha || '')) return tagObj.object.sha.toLowerCase();
        }
      }
    } catch {
      /* fall through to error */
    }
  }

  throw new SyncError('SYNC_FETCH_FAILED', `Could not resolve commit SHA for tag ${tag} on ${assetsRepo}`, {
    tag,
    assetsRepo,
  });
}

/**
 * Stage and verify an asset bundle from `--local [path]` or `--tag <tag>`.
 * @param {string} root
 * @param {{
 *   local?: boolean | string,
 *   assetsRepo?: string,
 *   tag?: string,
 *   appVersion?: string,
 *   downloadRelease?: (opts: { tag: string, assetsRepo: string, destDir: string, filename: string }) => Promise<string | Buffer> | string | Buffer,
 *   resolveTagCommit?: (opts: { tag: string, assetsRepo: string }) => Promise<string> | string,
 *   fetchManifest?: (opts: { assetsRepo: string, commit: string, file: string }) => any,
 *   gitExec?: (args: string[], cwd: string) => { status: number | null, stdout?: string },
 * }} [opts]
 */
export async function stageSyncSource(root, opts = {}) {
  const hasLocal = opts.local !== undefined && opts.local !== false;
  const hasTag = opts.tag !== undefined && opts.tag !== false;
  if (hasLocal && hasTag) {
    throw new SyncError('SYNC_INVALID_SOURCE', 'Specify either --local or --tag, not both');
  }
  if (!hasLocal && !hasTag) {
    throw new SyncError('SYNC_INVALID_SOURCE', 'Specify --local [path] or --tag <tag>');
  }

  const appVersion = opts.appVersion || resolveAppVersion(root);
  const assetsRepoSlug = resolveAssetsRepoSlug(root);

  if (hasTag) {
    const tag = typeof opts.tag === 'string' ? opts.tag.trim() : '';
    if (!tag || tag.toLowerCase() === 'latest') {
      throw new SyncError(
        'SYNC_FLOATING_TAG',
        'Floating or empty tag rejected; pass an explicit release tag such as --tag v0.4.0-assets.1',
        { tag },
      );
    }
    if (!SAFE_TAG_RE.test(tag) || tag.includes('..')) {
      throw new SyncError('SYNC_INVALID_TAG', `Invalid release tag: ${tag}`, { tag });
    }

    const stageDir = path.join(root, '.cache', 'asset-sync', `tag-${tag}-${randomUUID()}`);
    fs.mkdirSync(stageDir, { recursive: true });
    try {
      const downloader = opts.downloadRelease || defaultDownloadRelease;
      const fetched = await downloader({
        tag,
        assetsRepo: assetsRepoSlug,
        destDir: stageDir,
        filename: BUNDLE_FILENAME,
      });
      let bundlePath = path.join(stageDir, BUNDLE_FILENAME);
      if (Buffer.isBuffer(fetched)) {
        fs.writeFileSync(bundlePath, fetched);
      } else if (typeof fetched === 'string' && fetched.trim()) {
        bundlePath = path.resolve(fetched);
      }
      if (!fs.existsSync(bundlePath) || !fs.statSync(bundlePath).isFile()) {
        throw new SyncError('SYNC_FETCH_FAILED', `Downloaded bundle not found at ${bundlePath}`, { bundlePath });
      }

      const resolver = opts.resolveTagCommit || defaultResolveTagCommit;
      const commit = String(await resolver({ tag, assetsRepo: assetsRepoSlug }))
        .trim()
        .toLowerCase();
      if (!COMMIT_SHA_RE.test(commit)) {
        throw new SyncError('SYNC_FETCH_FAILED', `Invalid commit SHA resolved for tag ${tag}: ${commit}`, {
          tag,
          commit,
        });
      }

      const fetchManifest = opts.fetchManifest || defaultFetchManifest;
      const verified = await verifySyncBundle(bundlePath, {
        root,
        appVersion,
        mode: 'tag',
        readManifest: (file) => fetchManifest({ assetsRepo: assetsRepoSlug, commit, file }),
      });

      return {
        mode: 'tag',
        bundlePath,
        cleanupStageDir: stageDir,
        assetsRepo: assetsRepoSlug,
        assetsRepoDir: null,
        ref: tag,
        commit,
        ...verified,
      };
    } catch (error) {
      fs.rmSync(stageDir, { recursive: true, force: true });
      throw error;
    }
  }

  // --local mode
  const bundlePath =
    typeof opts.local === 'string' && opts.local.trim()
      ? path.resolve(root, opts.local)
      : path.resolve(root, '..', 'miHoYo-Stronghold-Protocol-assets', 'dist', BUNDLE_FILENAME);

  let st;
  try {
    st = fs.statSync(bundlePath);
  } catch (error) {
    throw new SyncError(
      'SYNC_SOURCE_NOT_FOUND',
      `Local asset bundle not found: ${bundlePath}`,
      { bundlePath },
      { cause: error },
    );
  }
  if (!st.isFile()) {
    throw new SyncError('SYNC_SOURCE_NOT_FOUND', `Local asset bundle is not a regular file: ${bundlePath}`, {
      bundlePath,
    });
  }

  const assetsRepoDir = resolveLocalAssetsRepoDir(bundlePath, opts.assetsRepo);
  const masterManifestPath = path.join(assetsRepoDir, 'manifests', 'manifest.json');
  const pluginManifestsDir = path.join(assetsRepoDir, 'manifests', 'plugins');
  if (!fs.existsSync(masterManifestPath) || !fs.existsSync(pluginManifestsDir)) {
    throw new SyncError(
      'SYNC_UNTRUSTED_LOCAL_BUNDLE',
      `Untrusted local bundle: verifiable assets repo manifests/ not found under ${assetsRepoDir}`,
      { assetsRepoDir },
    );
  }
  const verified = await verifySyncBundle(bundlePath, {
    root,
    appVersion,
    mode: 'local',
    readManifest: (file) => readJsonSafe(path.join(assetsRepoDir, file)),
  });

  const gitMeta = readGitMeta(assetsRepoDir, opts.gitExec || defaultGitExec);

  return {
    mode: 'local',
    bundlePath,
    cleanupStageDir: null,
    assetsRepo: assetsRepoSlug,
    assetsRepoDir,
    ref: gitMeta.ref,
    commit: gitMeta.commit,
    ...verified,
  };
}
