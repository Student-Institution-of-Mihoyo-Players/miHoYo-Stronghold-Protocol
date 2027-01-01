// Check first-party plugins from the repository root. Never edit source or refresh pins implicitly.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { impact } from './check-plugin-impact.mjs';

const { values, positionals: ids } = parseArgs({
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
const report = impact(ids, values.base);
function run(...args) {
  console.log('node', ...args);
  execFileSync(process.execPath, args, { stdio: 'inherit' });
}
if (report.checkRoster) run('tools/build-currency-roster-test.mjs', '--check');
const suites = new Set(report.tests);
for (const file of values.test ?? []) {
  if (!/^test\/[a-z0-9_./-]+\.test\.js$/i.test(file) || file.includes('..') || !existsSync(file))
    throw Error('Expected a test/*.test.js path: ' + file);
  suites.add(file);
}
if (report.unmatched.length && !values.test)
  throw Error(
    'No matching suite for ' + report.unmatched.join(', ') + '. Add a media-free suite or specify --test <path>.',
  );
const gaps = [];
for (const p of report.plugins) {
  if (p.stale.length) gaps.push(p.id + ' stale pins: ' + p.stale.join(', '));
  if (p.absent.length) gaps.push(p.id + ' missing locked media: ' + p.absent.length);
}
if (gaps.length) console.warn(gaps.join('\n'));
run(
  '--test',
  ...suites,
  'test/plugin-media-guard.test.js',
  'test/plugin-package.test.js',
  'test/ci-shards.test.js',
  'test/docs-consistency.test.js',
  'test/docs-paths.test.js',
);
if (gaps.length) throw Error('Restore missing media or repack changed inputs, then rerun verification.');
for (const p of report.plugins) {
  run('tools/plugin.mjs', 'check', p.id, '--strict');
  if (!ids.includes(p.id)) continue;
  const dir = 'plugins/' + p.id + '/test';
  if (existsSync(dir) && readdirSync(dir).some((f) => f.endsWith('.test.js'))) {
    if (values.author) run('tools/plugin.mjs', 'test', p.id);
    else console.warn('Author tests not run. Use --author for reviewed local tests: ' + p.id);
  }
  if (values.media && p.mediaFiles) {
    const zip = resolve('.cache/plugin-assets', p.id + '-' + p.version + '-assets.zip');
    run('tools/assets/plugin-assets.mjs', 'pack', p.id);
    run('tools/setup.mjs', '--no-assets', '--no-local', '--no-scenes', '--plugin-assets', zip);
    run('tools/plugin.mjs', 'check', p.id, '--strict');
    console.log('Verified legacy per-plugin ZIP', zip);
    console.warn(
      'Reminder: store canonical first-party media in ../miHoYo-Stronghold-Protocol-assets, not only .cache/plugin-assets/.',
    );
  }
}
if (values.bundle || values.bundlePath) {
  const bundle = resolve(
    values.bundlePath ?? '../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip',
  );
  if (!existsSync(bundle)) {
    throw Error('V5 asset bundle not found: ' + bundle + ' (build it in ../miHoYo-Stronghold-Protocol-assets first).');
  }
  run('tools/setup.mjs', '--no-assets', '--no-local', '--no-scenes', '--plugin-assets', bundle);
  run('tools/asset-sync/pull.mjs', '--local', bundle, '--dry-run');
  for (const p of report.plugins) run('tools/plugin.mjs', 'check', p.id, '--strict');
  console.log('Verified V5 asset bundle', bundle);
}

if (report.simChanged) console.warn('Simulation code changed. Check golden results per the skill.');
if (report.otherEditedPlugins.length) console.warn('Other edited plugins outside this run:', report.otherEditedPlugins);
