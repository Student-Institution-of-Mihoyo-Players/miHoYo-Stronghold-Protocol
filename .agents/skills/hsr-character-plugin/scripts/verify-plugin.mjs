// Check first-party plugins from the repository root. Never edit source or refresh pins implicitly.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { impact } from './check-plugin-impact.mjs';

export function staleGaps(report) {
  return report.plugins.filter((p) => p.stale.length).map((p) => p.id + ' stale pins: ' + p.stale.join(', '));
}

export function missingMediaGaps(report) {
  return report.plugins.filter((p) => p.absent.length).map((p) => p.id + ' missing locked media: ' + p.absent.length);
}

export function assertNoBundlePluginDrift(rawJson) {
  let result;
  try {
    result = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  } catch (err) {
    throw Error('Failed to parse assets:pull --dry-run --json output: ' + err.message);
  }
  if (!result || result.ok !== true || !Array.isArray(result.changedPlugins)) {
    throw Error('Unexpected assets:pull --dry-run --json output.');
  }
  if (result.changedPlugins.length > 0) {
    const details = result.changedPlugins
      .map((p) => {
        const ver = p.versionChanged ? `${p.fromVersion} -> ${p.toVersion}` : p.toVersion;
        return `${p.id}@${ver} (media: +${p.updatedMedia}/-${p.removedMedia}, lock: ${p.lockChanged ? 'changed' : 'unchanged'})`;
      })
      .join('; ');
    throw Error('V5 asset bundle drift detected in assets:pull --dry-run: ' + details);
  }
  return result;
}

export async function verifyPlugins(argv = process.argv.slice(2), deps = {}) {
  const { values, positionals: ids } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      base: { type: 'string' },
      bundle: { type: 'boolean' },
      bundlePath: { type: 'string' },
      media: { type: 'boolean' },
      author: { type: 'boolean' },
      test: { type: 'string', multiple: true },
    },
  });
  const impactFn = deps.impact ?? impact;
  const cwd = deps.cwd ?? process.cwd();
  const log = deps.log ?? console.log;
  const warn = deps.warn ?? console.warn;
  const run =
    deps.run ??
    ((...args) => {
      log('node', ...args);
      execFileSync(process.execPath, args, { stdio: 'inherit' });
    });
  const runCapture =
    deps.runCapture ??
    ((...args) => {
      log('node', ...args);
      return execFileSync(process.execPath, args, { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] });
    });

  let report = impactFn(ids, values.base);
  if (report.checkRoster) await run('tools/build-currency-roster-test.mjs', '--check');
  const suites = new Set(report.tests);
  for (const file of values.test ?? []) {
    if (!/^test\/[a-z0-9_./-]+\.test\.js$/i.test(file) || file.includes('..') || !existsSync(resolve(cwd, file)))
      throw Error('Expected a test/*.test.js path: ' + file);
    suites.add(file);
  }
  if (report.unmatched.length && !values.test)
    throw Error(
      'No matching suite for ' + report.unmatched.join(', ') + '. Add a media-free suite or specify --test <path>.',
    );

  const hasBundle = Boolean(values.bundle || values.bundlePath);
  const initialStale = staleGaps(report);
  const initialMissing = missingMediaGaps(report);
  if (initialStale.length) warn(initialStale.join('\n'));
  if (initialMissing.length && !hasBundle) warn(initialMissing.join('\n'));

  await run(
    '--test',
    ...suites,
    'test/plugin-media-guard.test.js',
    'test/plugin-package.test.js',
    'test/ci-shards.test.js',
    'test/docs-consistency.test.js',
    'test/docs-paths.test.js',
  );

  // Stale source pins remain fatal even when verifying against a V5 bundle.
  if (initialStale.length)
    throw Error('Stale source pins: ' + initialStale.join('; ') + '. Repack changed inputs, then rerun verification.');

  let dryRun = null;
  if (hasBundle) {
    const bundle = resolve(
      cwd,
      values.bundlePath ?? '../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip',
    );
    if (!existsSync(bundle)) {
      throw Error(
        'V5 asset bundle not found: ' + bundle + ' (build it in ../miHoYo-Stronghold-Protocol-assets first).',
      );
    }
    await run('tools/setup.mjs', '--no-assets', '--no-local', '--no-scenes', '--plugin-assets', bundle);
    const pullJson = await runCapture('tools/asset-sync/pull.mjs', '--local', bundle, '--dry-run', '--json');
    dryRun = assertNoBundlePluginDrift(pullJson);
    if (dryRun.assetsLockChanged) {
      log(
        'assets:pull --dry-run: no plugin drift (root assets.lock.json drift only, expected until companion assets PR merges).',
      );
    }
    report = impactFn(ids, values.base);
    log('Verified V5 asset bundle', bundle);
  }

  const remainingGaps = [...staleGaps(report), ...missingMediaGaps(report)];
  if (remainingGaps.length) {
    warn(remainingGaps.join('\n'));
    throw Error('Restore missing media or repack changed inputs, then rerun verification.');
  }

  for (const p of report.plugins) {
    await run('tools/plugin.mjs', 'check', p.id, '--strict');
    if (!ids.includes(p.id)) continue;
    const dir = resolve(cwd, 'plugins', p.id, 'test');
    if (existsSync(dir) && readdirSync(dir).some((f) => f.endsWith('.test.js'))) {
      if (values.author) await run('tools/plugin.mjs', 'test', p.id);
      else warn('Author tests not run. Use --author for reviewed local tests: ' + p.id);
    }
    if (values.media && p.mediaFiles) {
      const zip = resolve(cwd, '.cache/plugin-assets', p.id + '-' + p.version + '-assets.zip');
      await run('tools/assets/plugin-assets.mjs', 'pack', p.id);
      await run('tools/setup.mjs', '--no-assets', '--no-local', '--no-scenes', '--plugin-assets', zip);
      await run('tools/plugin.mjs', 'check', p.id, '--strict');
      log('Verified legacy per-plugin ZIP', zip);
      warn(
        'Reminder: store canonical first-party media in ../miHoYo-Stronghold-Protocol-assets, not only .cache/plugin-assets/.',
      );
    }
  }

  if (report.simChanged) warn('Simulation code changed. Check golden results per the skill.');
  if (report.otherEditedPlugins.length) warn('Other edited plugins outside this run:', report.otherEditedPlugins);
  return { report, dryRun };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await verifyPlugins();
}
