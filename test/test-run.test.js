// test/test-run.test.js — tools/test-run.mjs, which is `npm test`: the whole suite when SHARD is unset (a local run,
// `npm run ci`), one shard of the chosen suite when a matrix sets SHARD or PR_SHARD.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, TEST_FILES } from '../tools/ci.mjs';
import { PR_SHARD_COUNT, SHARD_COUNT, prShardsOf, shardsOf } from '../tools/ci-shards.mjs';
import { runArgs, testBatches } from '../tools/test-run.mjs';
import { perFileMs } from '../tools/test-timings.mjs';

test('SHARD unset: node --test over TEST_FILES, the globs the runner expands itself', () => {
  assert.deepEqual(runArgs({}), ['--test', ...TEST_FILES]);
  assert.deepEqual(runArgs({ SHARD: '' }), ['--test', ...TEST_FILES], 'an empty SHARD is no shard');
});

test('local npm test runs the boss benchmark after the parallel suite', () => {
  const [parallel, benchmark] = testBatches({});
  assert.deepEqual(parallel.slice(2), TEST_FILES);
  assert.match(parallel[1], /^--test-skip-pattern=/);
  assert.deepEqual(benchmark, [
    '--test',
    parallel[1].replace('skip-pattern', 'name-pattern'),
    'test/sim/robustness.test.js',
  ]);
  for (const env of [
    { CI: 'true' },
    { PR_SHARD: '15' },
    { SHARD: '0' },
    { JUNIT: 'out.xml' },
    { TEST_TIMINGS: 'times.xml' },
  ]) {
    assert.deepEqual(testBatches(env), [runArgs(env)]);
  }
});

test("SHARD=n: exactly that shard's files, and the shards together are the whole suite", () => {
  const split = shardsOf();
  const seen = [];
  for (let n = 0; n < SHARD_COUNT; n++) {
    const args = runArgs({ SHARD: String(n) });
    assert.deepEqual(args, ['--test', ...split.files[n]]);
    seen.push(...args.slice(1));
  }
  assert.deepEqual(seen.sort(), split.files.flat().sort(), 'no file runs twice and none is left out');
});

test('a shard outside the matrix is refused, not silently run as the whole suite', () => {
  for (const bad of ['4', '9', '-1', '1.5', 'two']) assert.throws(() => runArgs({ SHARD: bad }), /SHARD=/);
  for (const bad of [String(PR_SHARD_COUNT), '-1', '1.5', 'two'])
    assert.throws(() => runArgs({ PR_SHARD: bad }), /PR_SHARD=/);
  assert.throws(() => runArgs({ SHARD: '0', PR_SHARD: '0' }), /Set only one/);
});

test('PR_SHARD=n selects exactly that shard of automatic CI', () => {
  const pr = prShardsOf();
  for (let n = 0; n < PR_SHARD_COUNT; n++) {
    assert.deepEqual(runArgs({ PR_SHARD: String(n) }), ['--test', ...pr.files[n]]);
  }
});

test('JUNIT: a report beside the normal output, and nothing extra without it', () => {
  const args = runArgs({ SHARD: '1', JUNIT: 'junit-a.xml' });
  const split = shardsOf();
  assert.deepEqual(
    args.slice(0, 5),
    [
      '--test',
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=junit',
      '--test-reporter-destination=junit-a.xml',
    ],
    'the reporters come before the files: node ignores a --test-reporter after a positional test file',
  );
  assert.deepEqual(args.slice(5), split.files[1], 'and the files are still exactly that shard');
  assert.deepEqual(runArgs({}), ['--test', ...TEST_FILES], 'no JUNIT, no reporter arguments');
});

test('the command line: --list prints the selected files, and a bad shard exits 2', () => {
  const run = (shardEnv = {}) => {
    const env = { ...process.env };
    delete env.SHARD;
    delete env.PR_SHARD;
    return spawnSync(process.execPath, ['tools/test-run.mjs', '--list'], {
      cwd: ROOT,
      env: { ...env, ...shardEnv },
      encoding: 'utf8',
    });
  };
  const split = shardsOf();
  const full = run();
  assert.equal(full.status, 0, full.stderr);
  assert.deepEqual(full.stdout.trim().split('\n'), split.files.flat().sort(), 'no SHARD lists the whole suite');
  const two = run({ SHARD: '2' });
  assert.equal(two.status, 0, two.stderr);
  assert.deepEqual(two.stdout.trim().split('\n'), split.files[2]);
  const pr = run({ PR_SHARD: '15' });
  assert.equal(pr.status, 0, pr.stderr);
  assert.deepEqual(pr.stdout.trim().split('\n'), prShardsOf().files[15]);
  const bad = run({ SHARD: '9' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /SHARD=9/);
});

test('TEST_TIMINGS writes one duration per file alongside TAP', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-timings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const report = path.join(dir, 'timings.xml');
  const file = 'test/ci-shards.test.js';
  const args = runArgs({ TEST_TIMINGS: report });
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [...args.slice(0, 5), file], { cwd: ROOT, env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /TAP version/);
  const timings = perFileMs(fs.readFileSync(report, 'utf8'));
  assert.deepEqual(Object.keys(timings), [file]);
  assert.ok(timings[file] > 0);
});
