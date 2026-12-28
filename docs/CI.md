# CI (Continuous Integration)

Primary CI triggers on pull request updates and pushes to `main`. Routine pushes to development branches do not trigger primary CI.

The separate **PR title format** check validates [the contribution title format](../CONTRIBUTING.md#4-commits--pull-requests)
when a PR is opened, edited, reopened, or receives new commits.

- `pr-tests` (automatic CI) runs 16 parallel shards on Ubuntu / Node 22, covering all `npm test` files except the separate Golden job, including the two battle smoke test files.
- `pr-golden` (automatic CI) runs the full `test/golden.test.js` scenario suite with 4 workers in a dedicated Ubuntu / Node 22 job, including test-file structure and error checks.
- `node24` (automatic CI) runs `npm run test:guards` on Ubuntu / Node 24, covering sharding, workflows, the test runner, and tracked plugin media.
- `tooling` (automatic CI) runs Prettier format checks, lint, import boundaries, type checking, setup checks, and server smoke tests on Ubuntu / Node 22. Lint warnings are allowed to pass.
- `test` (manual Full CI) runs 4 shards on both Ubuntu and Windows with Node 22, covering the full `npm test`, setup, and server smoke tests. The slowest completed job in the old Windows matrix took 29m 36s (run 45998283062), with a 35-minute job limit.
- `golden` (manual Full CI) runs full Golden comparisons in a dedicated Ubuntu / Node 22 job and fails with scenario/field diffs on mismatch.

Automatic CI runs 19 parallel jobs, with a 15-minute timeout for the full Golden job and a 5-minute timeout for each other job. Total wall-clock targets measure from workflow creation to completion of the last job, alongside slowest job duration and test-step timing. Runner queue wait time does not count against the job timeout. Tests requiring Chrome, local assets, or local game data keep their existing opt-in environment conditions. Automatic CI jobs can be configured as required branch-protection checks.

Before a release, select Actions -> Full CI -> Run workflow for the target branch to run full Ubuntu/Windows tests, server smoke tests, and Golden checks. A newly added workflow only appears in GitHub's manual trigger UI once it reaches the default branch. Full CI uses its own concurrency group so automatic checks will not cancel it. Always verify the run's commit SHA before accepting manual CI results.
Python 3.8 syntax checks run when unpacker tools, `tools/setup.mjs`, related tests, or workflows change, and can also be triggered manually.
The Node 24 guard always verifies that the minimum Python version matches the workflow configuration.

Locally, `npm run ci` (`node tools/ci.mjs`) runs setup, full tests, smoke tests, CI guards, Prettier format checks, lint, import boundaries, and type checks in sequence.
See [CONTRIBUTING.md](../CONTRIBUTING.md) for `--only`, `--keep-going`, and `--list`. Local test steps clear inherited shard and reporter variables; run `npm run golden` separately for full Golden verification.

The default guard also checks tracked first-party plugin inputs against the byte counts and SHA-256 digests in their committed locks. It can run without the separately distributed media.

The plugin media guard checks the Git index under `plugins/`, `local-art/`, and `public/assets/`. It reports media
and ZIP paths added to Git, with exact exceptions for the two template samples. Run `npm run test:guards` before
opening a PR that moves plugin files. [Plugin asset locations](PLUGINS.md#plugin-asset-locations)

## Sharding Contract

`ci-shards.json` stores per-file timing weights. `tools/ci-shards.mjs` reads the same `TEST_FILES` list as `tools/ci.mjs`, sorts by descending weight, and greedily assigns each file to the lightest shard (breaking weight ties by filename and load ties by shard index).

1. Every test file appears exactly once per OS in Full CI. In automatic CI, the 16 test shards plus the Golden job cover every file exactly once. Newly added files enter both CI matrices automatically using `defaultMs`.
2. In both matrices, the ratio between max and min estimated shard load must not exceed `MAX_IMBALANCE = 1.3`.
3. Shard assignment must not depend on clocks, network, or randomness.
4. Every workflow must list all shards for its matrix. Missing shards, duplicate shards, or changed OS/Node combinations fail `test/ci.test.js`.

`test/ci-shards.test.js` checks file coverage, stale keys, unmeasured weight share, and shard balance; `test/test-run.test.js` verifies environment-to-file mapping.

```bash
npm run shards -- --check
node tools/ci-shards.mjs --print 0
node tools/ci-shards.mjs --run 0
SHARD=2 npm test
PR_SHARD=2 npm test
PR_SHARD=2 node tools/test-run.mjs --list
```

`npm test` runs all tests when neither shard env var is set, and errors if both are set. `JUNIT=report.xml npm test` also outputs a JUnit report (the reporter flag must precede test filenames). CI uses `TEST_TIMINGS` on Node 22 to record per-file durations. Automatic CI artifacts are named `pr-test-timings-shard-<n>-attempt-<attempt>` (retained 3 days); Full CI artifacts are named `test-timings-<os>-shard-<n>-attempt-<attempt>`. File timings exclude install, setup, and smoke steps.

Local default `npm test` runs the two-player boss battle performance benchmark separately after parallel tests finish to avoid CPU contention; failure in either stage fails the command. CI, sharded runs, and runs with an explicit reporter execute in a single test process.

## Weight Sources & Updates

Current weights come from four complete Windows / Node 22 per-file reports in fork [CI run 45998278378](https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol/actions/runs/45998278378), covering all 1,149 test files. Based on those timings, estimated max/min shard load dropped from ~1.43 to 1.00; re-scoring against independent PR run 45998283062 Windows timings dropped the ratio from ~2.85 to 1.18 (earlier weights from #836 came from run 39617468541). Summed file weights estimate total work rather than wall-clock duration because files run in parallel; do not overwrite CI weights with local machine timings.

In run 45998278378, the old 4-shard Ubuntu test steps took roughly 12, 16, 18, and 22 minutes, and full Golden took ~8 minutes on 1 worker. Three formerly serial multiplayer configs were split into separate files, and solo seed tests were split out from other long match tests; new files were weighted from that Ubuntu run's per-case durations, still running 20 seeds per config by default. Public-repo standard Ubuntu runners have 4 vCPUs; automatic CI uses 16 test shards plus a dedicated Golden job. Organization runner concurrency depends on your GitHub plan ([GitHub runner specs](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) · [Actions concurrency limits](https://docs.github.com/en/actions/reference/limits)).

The Currency roster integration suite was split into core/early-bond and later-bond files after the combined Girls Band and Stellaron Hunters suite exceeded the automatic CI job limit. The initial weights (110s and 167s) are rounded conservative sums of the successful Ubuntu/Node 22 case timings from PR runs 52296332549 and 52290586639, taking the slower duration for shared cases. Both files retain the original assertions and are assigned independently. Re-measure from the next complete reports.

Adding new test files normally does not require re-weighting; once a file becomes noticeably slower, update weights from a CI report with file attribution:

```bash
node tools/test-timings.mjs report.xml
node tools/ci-shards.mjs --write --timings report.xml
```

The parser only accepts `<testcase file="…" time="…">`; reports without `file` attributes are rejected rather than guessing paths from case names. Per-file CI reports can be fed in directly. Multiple reports take each file's lower median; omitted files keep their existing weight. Re-weight using complete reports from the timing-constrained OS, re-check slowest wall-clock durations on both OSes, and set limits with runner load headroom.

## Modifying Workflows

The `add-only FX` case in `test/version-assets.test.js` only tests metadata merging using PNG parameters and must never import Pillow, ensuring CI without image encoders still runs it. Real WebP encoding checks are covered by Pillow-guarded texture tests (#881).

Check the target repository's branch and workflow layout first — do not bake fork-specific branch assumptions upstream. Update shard counts, matrices, and guards together, and preserve Full CI's separate manual Golden job and path-triggered Python 3.8 syntax check. The latter is pinned to `ubuntu-24.04` (`ubuntu-latest` moved to Ubuntu 26.04 on 2026-11-02 and `actions/setup-python` lacks Python 3.8 builds for it; see `history §37.96` and check `actions/python-versions` before changing runners). Document unrelated failures by source rather than hiding them by shrinking test scope. Asset tests check local non-audio files; audio behavior tests use fixtures while asset setup tools still report missing files.
