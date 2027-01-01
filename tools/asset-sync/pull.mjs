// CLI and programmatic entry for pulling verified first-party plugin asset bundles into the game repo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stageSyncSource, SyncError } from './stage.mjs';
import { applyAssetSync } from './transaction.mjs';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function parsePullArgs(argv) {
  const opts = {
    root: DEFAULT_ROOT,
    local: /** @type {boolean | string | undefined} */ (undefined),
    assetsRepo: /** @type {string | undefined} */ (undefined),
    tag: /** @type {string | undefined} */ (undefined),
    dryRun: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--local') {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        opts.local = next;
        i++;
      } else {
        opts.local = true;
      }
    } else if (arg.startsWith('--local=')) {
      const val = arg.slice('--local='.length);
      opts.local = val || true;
    } else if (arg === '--assets-repo') {
      const next = argv[++i];
      if (!next || next.startsWith('--'))
        throw new SyncError('SYNC_INVALID_SOURCE', '--assets-repo requires a directory');
      opts.assetsRepo = next;
    } else if (arg.startsWith('--assets-repo=')) {
      opts.assetsRepo = arg.slice('--assets-repo='.length);
    } else if (arg === '--tag') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        opts.tag = '';
      } else {
        opts.tag = next;
        i++;
      }
    } else if (arg.startsWith('--tag=')) {
      opts.tag = arg.slice('--tag='.length);
    } else if (arg === '--root') {
      const next = argv[++i];
      if (!next || next.startsWith('--')) throw new SyncError('SYNC_INVALID_SOURCE', '--root requires a directory');
      opts.root = path.resolve(next);
    } else if (arg.startsWith('--root=')) {
      opts.root = path.resolve(arg.slice('--root='.length));
    } else {
      throw new SyncError('SYNC_INVALID_SOURCE', `Unknown option: ${arg}`);
    }
  }

  return opts;
}

/**
 * Pull and transactionally apply a verified plugin asset bundle into `root`.
 * @param {{
 *   root?: string,
 *   local?: boolean | string,
 *   assetsRepo?: string,
 *   tag?: string,
 *   dryRun?: boolean,
 *   appVersion?: string,
 *   dataDir?: string,
 *   downloadRelease?: any,
 *   resolveTagCommit?: any,
 *   fetchManifest?: any,
 *   gitExec?: any,
 *   packPluginFn?: any,
 *   onAfterPluginApply?: any,
 *   onBeforeAssetsLock?: any,
 *   onBeforeVerify?: any,
 * }} [opts]
 */
export async function pullAssets(opts = {}) {
  const root = opts.root ? path.resolve(opts.root) : DEFAULT_ROOT;
  const staged = await stageSyncSource(root, opts);
  return applyAssetSync(root, staged, opts);
}

function formatSummaryText(result) {
  const lines = [];
  const prefix = result.dryRun ? 'assets:pull (dry-run)' : 'assets:pull';
  lines.push(
    `${prefix} OK — ${result.pluginCount} plugins, ref=${result.ref}, commit=${result.commit}, bundle=${result.bundleBytes} bytes (${result.bundleSha256.slice(0, 12)}...)`,
  );
  if (result.changedPlugins.length === 0) {
    lines.push('Plugins: no changes');
  } else {
    lines.push(`Changed plugins (${result.changedPlugins.length}):`);
    for (const p of result.changedPlugins) {
      const ver = p.versionChanged ? `${p.fromVersion} -> ${p.toVersion}` : p.toVersion;
      lines.push(
        `  - ${p.id}@${ver}: ${p.updatedMedia} media updated, ${p.removedMedia} removed, lock=${p.lockChanged ? 'updated' : 'unchanged'}`,
      );
    }
  }
  if (result.refreshedReleaseLocks.length) {
    lines.push(`Refreshed release locks: ${result.refreshedReleaseLocks.join(', ')}`);
  }
  lines.push(
    `assets.lock.json: ${result.assetsLockChanged ? (result.dryRun ? 'would update' : 'updated') : 'unchanged'}`,
  );
  if (result.gitSummary.length) {
    lines.push('Git status summary:');
    for (const line of result.gitSummary) lines.push(`  ${line}`);
  }
  return lines.join('\n');
}

if (process.argv[1] && pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url) {
  try {
    const opts = parsePullArgs(process.argv.slice(2));
    if (opts.help) {
      console.log(
        'Usage: node tools/asset-sync/pull.mjs (--local [bundle.zip] [--assets-repo <dir>] | --tag <tag>) [--dry-run] [--json] [--root <dir>]',
      );
      process.exit(0);
    }
    const result = await pullAssets(opts);
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(formatSummaryText(result));
    }
  } catch (error) {
    const code = error?.code ? `[${error.code}] ` : '';
    console.error(`assets:pull failed: ${code}${error.message}`);
    process.exitCode = 1;
  }
}
