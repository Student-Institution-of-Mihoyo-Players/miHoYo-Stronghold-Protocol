// Media-free unit tests for the currency-wars-ui-qa workspace skill and its capture helper script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BUILTIN_SCREENS,
  ROOT,
  assertSafeOutputDir,
  buildChromeArgs,
  buildSummaryMarkdown,
  computeBoxDiffs,
  parseArgs,
  parseViewport,
  resolveTargets,
  shotFilename,
  symlinksForWorktree,
} from '../../.agents/skills/currency-wars-ui-qa/scripts/capture.mjs';

const SKILL_DIR = path.join(ROOT, '.agents/skills/currency-wars-ui-qa');

test('currency-wars-ui-qa skill files exist with expected frontmatter and sections', () => {
  const skillMd = readFileSync(path.join(SKILL_DIR, 'SKILL.md'), 'utf8');
  assert.match(skillMd, /^---\nname: currency-wars-ui-qa\n/);
  assert.match(skillMd, /Route A/);
  assert.match(skillMd, /Route B/);
  assert.match(skillMd, /--mute-audio/);
  assert.match(skillMd, /gh pr edit/);
  assert.ok(existsSync(path.join(SKILL_DIR, 'references/screen-matrix.md')));
  assert.ok(existsSync(path.join(SKILL_DIR, 'references/visual-audit-checklist.md')));
  assert.ok(existsSync(path.join(SKILL_DIR, 'scripts/capture.mjs')));
});

test('parseViewport infers mobile flag from compact phone sizes and honors explicit suffixes', () => {
  assert.deepEqual(parseViewport('1280x720'), { width: 1280, height: 720, mobile: false, label: '1280x720' });
  assert.deepEqual(parseViewport('844x390'), { width: 844, height: 390, mobile: true, label: '844x390' });
  assert.deepEqual(parseViewport('1024x600:mobile'), { width: 1024, height: 600, mobile: true, label: '1024x600' });
  assert.deepEqual(parseViewport('844x390:desktop'), { width: 844, height: 390, mobile: false, label: '844x390' });
  assert.throws(() => parseViewport('wide'), /Invalid viewport/);
});

test('parseArgs validates flags, themes, text sizes, and built-in/custom screens', () => {
  const parsed = parseArgs([
    '--before',
    'origin/main',
    '--screens',
    'uikit,prep,custom=url:/dev/game-mock.html?shot=1&phase=UNITE',
    '--themes',
    'astral,classic,official',
    '--langs',
    'en,zh,ko',
    '--text-sizes',
    'md,xl',
    '--viewports',
    '1600x900,844x390',
    '--render',
    'fallback',
    '--no-assets',
    '--check-overflow',
    '--check-boxes',
    '.rs-top,.rs-go',
  ]);
  assert.equal(parsed.before, 'origin/main');
  assert.equal(parsed.noAssets, true);
  assert.equal(parsed.checkOverflow, true);
  assert.deepEqual(parsed.checkBoxes, ['.rs-top', '.rs-go']);
  assert.equal(parsed.targets.length, 3);
  assert.equal(parsed.targets[1].path, '/dev/game-mock.html?shot=1&phase=PREP&render=fallback');
  assert.equal(parsed.targets[2].id, 'custom');
  assert.equal(parsed.targets[2].path, '/dev/game-mock.html?shot=1&phase=UNITE');

  assert.throws(() => parseArgs(['--themes', 'neon']), /Invalid theme/);
  assert.throws(() => parseArgs(['--text-sizes', 'xxl']), /Invalid text size/);
  assert.throws(() => parseArgs(['--screens', 'nonexistent']), /Unknown screen/);
  assert.throws(() => parseArgs(['--unknown-flag']), /Unknown option/);
});

test('resolveTargets exposes all documented built-in screen IDs', () => {
  const allIds = Object.keys(BUILTIN_SCREENS);
  assert.ok(allIds.includes('uikit'));
  assert.ok(allIds.includes('prep'));
  assert.ok(allIds.includes('room'));
  assert.ok(allIds.includes('result-intro'));
  assert.ok(allIds.includes('result-team'));
  assert.ok(allIds.includes('result-detail'));
  assert.ok(allIds.includes('result-defeat'));
  assert.equal(resolveTargets(allIds).length, allIds.length);
});

test('buildChromeArgs always includes --mute-audio and deterministic scale factor', () => {
  const args = buildChromeArgs();
  assert.ok(args.includes('--mute-audio'));
  assert.ok(args.includes('--force-device-scale-factor=1'));
  assert.ok(args.includes('--no-first-run'));
});

test('assertSafeOutputDir blocks tracked repo paths unless explicitly overridden', () => {
  assert.ok(assertSafeOutputDir(path.join(ROOT, '.work/ui-qa/run1')).endsWith('.work/ui-qa/run1'));
  assert.ok(assertSafeOutputDir(path.join(os.tmpdir(), 'ui-qa-check')).includes('ui-qa-check'));
  assert.throws(() => assertSafeOutputDir(path.join(ROOT, 'public/screenshots')), /Refusing to write screenshots/);
  assert.equal(
    assertSafeOutputDir(path.join(ROOT, 'public/screenshots'), { allowOutsideWork: true }),
    path.join(ROOT, 'public/screenshots'),
  );
});

test('computeBoxDiffs flags layout drift exceeding 2 px and ignores <= 2 px jitter', () => {
  const off = {
    '.a': [{ left: 10, top: 20, width: 100, height: 40 }],
    '.b': [{ left: 0, top: 0, width: 50, height: 20 }],
  };
  const on = {
    '.a': [{ left: 12, top: 20, width: 99, height: 40 }],
    '.b': [{ left: 0, top: 5, width: 50, height: 20 }],
  };
  const diffs = computeBoxDiffs(off, on, 2);
  assert.equal(diffs.length, 1);
  assert.match(diffs[0], /\.b\[0\]\.top: official=0 vs astral=5/);
});

test('symlinksForWorktree only links existing root entries missing in worktree', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'cw-qa-wt-'));
  try {
    const fakeRoot = path.join(tmp, 'root');
    const fakeWt = path.join(tmp, 'wt');
    mkdirSync(path.join(fakeRoot, 'public/assets'), { recursive: true });
    mkdirSync(path.join(fakeRoot, 'node_modules'), { recursive: true });
    mkdirSync(path.join(fakeWt, 'node_modules'), { recursive: true });
    writeFileSync(path.join(fakeRoot, 'data-flag'), '1');
    const links = symlinksForWorktree(fakeRoot, fakeWt, ['node_modules', 'public/assets', 'public/fonts']);
    assert.deepEqual(
      links.map((l) => l.rel),
      ['public/assets'],
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('buildSummaryMarkdown formats side-by-side before/after table and findings', () => {
  const file = shotFilename({
    screen: 'prep',
    theme: 'astral',
    lang: 'en',
    textSize: 'md',
    viewport: '1280x720',
    noAssets: false,
  });
  assert.equal(file, 'prep__astral__en__md__1280x720.png');
  const md = buildSummaryMarkdown({
    createdAt: '2026-12-10T00:00:00.000Z',
    headSha: 'abc1234',
    beforeRef: 'origin/main',
    beforeSha: 'def5678',
    options: {
      screens: ['prep'],
      themes: ['astral'],
      langs: ['en'],
      textSizes: ['md'],
      viewports: ['1280x720'],
      noAssets: false,
    },
    shots: [
      {
        side: 'before',
        screen: 'prep',
        theme: 'astral',
        lang: 'en',
        textSize: 'md',
        viewport: '1280x720',
        file,
        errors: [],
      },
      {
        side: 'after',
        screen: 'prep',
        theme: 'astral',
        lang: 'en',
        textSize: 'md',
        viewport: '1280x720',
        file,
        errors: [],
        overflows: ['button.sbtn "Back" scrollW=140 > clientW=120'],
        boxDiffs: [],
      },
    ],
  });
  assert.match(md, /\| Case \| Before \| After \| Checks \|/);
  assert.match(md, /!\[before\]\(\.\/before\/prep__astral__en__md__1280x720\.png\)/);
  assert.match(md, /!\[after\]\(\.\/after\/prep__astral__en__md__1280x720\.png\)/);
  assert.match(md, /1 issue\(s\)/);
  assert.match(md, /overflow: button\.sbtn/);
});

test('capture.mjs --help exits cleanly with usage instructions', () => {
  const out = execFileSync(process.execPath, [path.join(SKILL_DIR, 'scripts/capture.mjs'), '--help'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.match(out, /Usage: node \.agents\/skills\/currency-wars-ui-qa\/scripts\/capture\.mjs/);
  assert.match(out, /--before <git-ref>/);
  assert.match(out, /--no-assets/);
});
