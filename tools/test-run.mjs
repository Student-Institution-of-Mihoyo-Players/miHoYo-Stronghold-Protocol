#!/usr/bin/env node
// tools/test-run.mjs — run the whole suite or select a Full CI or automatic CI shard.
//
//   npm test                         every test file, with the local boss benchmark run separately
//   SHARD=2 npm test                 shard 2 of Full CI
//   PR_SHARD=2 npm test              shard 2 of automatic CI
//   node tools/test-run.mjs --list   the files a run here would execute, and run nothing
//
// Full CI shards partition the whole suite. Automatic CI runs Golden in a dedicated job alongside its shards.
// A shard passes concrete paths to node --test. With both shard variables unset or empty, the runner passes
// TEST_FILES as globs so node --test runs the full suite.

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, TEST_FILES } from './ci.mjs';
import { PR_SHARD_COUNT, SHARD_COUNT, prShardsOf, shardsOf, testFileList } from './ci-shards.mjs';

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} root
 */
function shardFiles(env, root) {
  if (env.SHARD && env.PR_SHARD) throw new Error('Set only one of SHARD and PR_SHARD');
  const key = env.PR_SHARD ? 'PR_SHARD' : 'SHARD';
  const shard = env[key];
  if (!shard) return null;
  const count = key === 'PR_SHARD' ? PR_SHARD_COUNT : SHARD_COUNT;
  if (!/^\d+$/.test(shard) || Number(shard) >= count) {
    throw new Error(`${key}=${shard}: expected 0..${count - 1} (or unset for the whole suite)`);
  }
  const split = key === 'PR_SHARD' ? prShardsOf(root) : shardsOf(root);
  const files = split.files[Number(shard)];
  if (!files.length) throw new Error(`${key}=${shard}: no tests assigned`);
  return files;
}

/**
 * The arguments `node` is started with: `--test` and the files of the run.
 *
 * `JUNIT=<path>` adds a JUnit report beside the normal output (the reporter that carries `file` and `time` per case, see
 * tools/test-timings.mjs). CI does not ask for one: its matrix is node 22, whose reporter writes no `file` attribute, so
 * the report would weigh nothing. It is how the shard table is re-weighed from a node 24 run (`JUNIT=out.xml npm test`).
 * @param {Record<string, string | undefined>} [env]
 * @param {string} [root]
 * @returns {string[]}
 */
export function runArgs(env = process.env, root = ROOT) {
  // the reporters must come before the file list: node ignores a --test-reporter after a positional test file
  const reporters =
    env.JUNIT || env.TEST_TIMINGS
      ? [`--test-reporter=${env.TEST_TIMINGS ? 'tap' : 'spec'}`, '--test-reporter-destination=stdout']
      : [];
  if (env.JUNIT) reporters.push('--test-reporter=junit', `--test-reporter-destination=${env.JUNIT}`);
  if (env.TEST_TIMINGS)
    reporters.push(
      '--test-reporter=./tools/test-timing-reporter.mjs',
      `--test-reporter-destination=${env.TEST_TIMINGS}`,
    );
  return ['--test', ...reporters, ...(shardFiles(env, root) ?? TEST_FILES)];
}

/** @param {Record<string, string | undefined>} env */
export function testBatches(env = process.env) {
  const args = runArgs(env);
  if (env.CI || env.SHARD || env.PR_SHARD || env.JUNIT || env.TEST_TIMINGS) return [args];

  const bossBenchmark = '^performance: heavy 2-player boss field';
  return [
    ['--test', `--test-skip-pattern=${bossBenchmark}`, ...TEST_FILES],
    ['--test', `--test-name-pattern=${bossBenchmark}`, 'test/sim/robustness.test.js'],
  ];
}

function main() {
  if (process.argv.includes('--list')) {
    const files = shardFiles(process.env, ROOT) ?? testFileList(ROOT);
    process.stdout.write(files.map((f) => `${f}\n`).join(''));
    return 0;
  }
  // A report that weighs nothing is worse than no report: on node 22 the JUnit reporter writes no file attribute.
  if (process.env.JUNIT && Number(process.versions.node.split('.')[0]) < 24) {
    console.error(
      `JUNIT=${process.env.JUNIT}: node ${process.versions.node}'s JUnit reporter writes no file attribute, so tools/test-timings.mjs cannot weigh this report (node 24 does)`,
    );
  }
  let status = 0;
  for (const args of testBatches()) {
    const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
    if (result.signal || result.error) return 1;
    status ||= result.status ?? 1;
  }
  return status;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
  }
}
