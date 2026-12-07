import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';

const workflow = parseYaml(readFileSync(new URL('../.github/workflows/pr-title.yml', import.meta.url), 'utf8'));
const steps = workflow.jobs.title.steps;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const run = new AsyncFunction('github', 'context', 'core', steps[0].with.script);

test('the title check runs on PR updates with read-only metadata access', () => {
  assert.deepEqual(workflow.on, { pull_request: { types: ['opened', 'edited', 'reopened', 'synchronize'] } });
  assert.deepEqual(workflow.permissions, { 'pull-requests': 'read' });
  assert.equal(steps.length, 1);
  assert.match(steps[0].uses, /^actions\/github-script@[a-f0-9]{40}$/);
  assert.doesNotMatch(steps[0].with.script, /\$\{\{/);
});

test('the title check accepts documented prefixes and rejects malformed current titles', async () => {
  const repo = { owner: 'owner', repo: 'repo' };
  const context = { repo, issue: { number: 123 }, payload: { pull_request: { title: 'feat: older title' } } };
  for (const [title, valid] of [
    ['feat: add March7th plugin', true],
    ['fix: handle retry', true],
    ['test: check titles', true],
    ['refactor: simplify setup', true],
    ['chore: refresh fixtures', true],
    ['Docs(ui)：更新说明', true],
    ['bug: fix startup', true],
    ['feature: add a plugin', true],
    ['update the guide', false],
    ['other: update the guide', false],
    ['docs:update', false],
    ['docs: ', false],
    ['fix(): repair', false],
    ['feat: first\nsecond', false],
  ]) {
    const failures = [];
    const github = {
      rest: {
        pulls: {
          get: async (params) => {
            assert.deepEqual(params, { ...repo, pull_number: 123 });
            return { data: { title } };
          },
        },
      },
    };
    await run(github, context, { setFailed: (message) => failures.push(message) });
    assert.equal(failures.length, valid ? 0 : 1, JSON.stringify(title));
    if (!valid) assert.match(failures[0], /type: description/);
  }
});
