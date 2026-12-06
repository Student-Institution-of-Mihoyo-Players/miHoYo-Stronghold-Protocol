// The newcomer docs name only paths that exist: every repository path in docs/ARCHITECTURE.md and CONTRIBUTING.md
// (inline code, the diagrams and commands in fenced blocks) and tracked Markdown inline links to local files and headings. A path with a
// placeholder (`<codename>`, `{a,b}`) or a glob (`*`) is checked up to its last fixed directory; a path ending in `/`
// must be a directory. Outputs that a fresh checkout does not have (downloaded art, vendored libraries) are exempt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAYER_MARKDOWN, rewritePlayerDoc, selectTracked, trackedFiles } from '../tools/package.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Each document with the least number of paths it names (a guard against an extraction that finds nothing). */
const DOCS = [
  ['docs/ARCHITECTURE.md', 100],
  ['CONTRIBUTING.md', 15],
];
/** A repository path starts with one of these top-level directories … */
const TOP = /^(?:server|shared|public|data|sources|tools|test|docs|types|scripts|\.github)\//;
/** … or is one of these root files (README.md is left out: a bare `README.md` often means a folder's own). */
const ROOT_FILES = new Set(['package.json', 'eslint.config.js', 'jsconfig.json', 'CHANGELOG.md', 'CONTRIBUTING.md']);
/** Git-ignored or made at install time. */
const EXEMPT = ['public/assets/', 'public/fonts/', 'public/vendor/', 'data/local-assets.json'];

/** Repository paths named in a Markdown text (inline code and fenced blocks), without duplicates. */
function namedPaths(md) {
  const spans = [];
  const fenced = md.split(/^```.*$/m);
  fenced.forEach((part, i) => {
    if (i % 2 === 1)
      spans.push(part); // a fenced block: every word
    else for (const m of part.matchAll(/`([^`\n]+)`/g)) spans.push(m[1]);
  });
  const out = new Set();
  for (const span of spans) {
    for (let token of span.match(/[A-Za-z0-9_.\/*<>{}@-]+/g) ?? []) {
      token = token.replace(/\.+$/, '');
      if (TOP.test(token) || ROOT_FILES.has(token)) out.add(token);
    }
  }
  return [...out];
}

/** The part of a path that must exist: up to the last directory before a placeholder or a glob. */
function fixedPart(path) {
  const parts = path.split('/');
  const i = parts.findIndex((p) => /[*<>{}]/.test(p));
  if (i < 0) return { path, dir: path.endsWith('/') };
  return { path: parts.slice(0, i).join('/') + '/', dir: true };
}

function missing(path) {
  if (EXEMPT.some((e) => path === e || path.startsWith(e) || `${path}/` === e)) return null;
  const { path: fixed, dir } = fixedPart(path);
  const abs = join(ROOT, fixed.replace(/\/$/, ''));
  if (!existsSync(abs)) return `${path}: not found`;
  if (dir && !statSync(abs).isDirectory()) return `${path}: not a directory`;
  return null;
}

for (const [docPath, least] of DOCS) {
  const md = readFileSync(join(ROOT, docPath), 'utf8');

  test(`${docPath}: every repository path it names exists`, () => {
    const paths = namedPaths(md);
    assert.ok(paths.length >= least, `only ${paths.length} paths found — is the extraction broken?`);
    const bad = paths.map(missing).filter(Boolean);
    assert.deepEqual(bad, [], `stale paths in ${docPath}`);
  });
}

// GitHub removes heading punctuation and adds a numeric suffix for duplicate IDs.
function markdownAnchors(md) {
  const anchors = new Set();
  const headings = new Set();
  for (const line of md.split('\n')) {
    const explicit = line.match(/<a\s+(?:name|id)="([^"]+)"/i);
    if (explicit) anchors.add(explicit[1]);
    const heading = line.match(/^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!heading) continue;
    const base = heading[1]
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '')
      .replace(/ /g, '-');
    let id = base;
    for (let suffix = 1; headings.has(id); suffix++) id = `${base}-${suffix}`;
    headings.add(id);
    anchors.add(id);
  }
  return anchors;
}

function withoutFences(md) {
  return md.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, '');
}

test('tracked Markdown resolves local file links and headings and keeps the retired design directories absent', () => {
  for (const dir of ['docs/design', 'docs/history', 'docs/research']) {
    assert.ok(!existsSync(join(ROOT, dir)), `${dir} is part of the retired design corpus`);
  }
  const docs = trackedFiles(ROOT).filter((path) => path.endsWith('.md'));
  const bad = [];
  const markdown = new Map(docs.map((path) => [path, withoutFences(readFileSync(join(ROOT, path), 'utf8'))]));
  const anchors = new Map([...markdown].map(([path, md]) => [path, markdownAnchors(md)]));
  for (const [docPath, md] of markdown) {
    for (const m of md.matchAll(/\]\((?:<([^>]+)>|([^)\s]+))\)/g)) {
      const href = m[1] || m[2];
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) continue;
      const [file, fragment] = href.split('#');
      const target = file ? normalize(join(dirname(docPath), decodeURIComponent(file))) : docPath;
      if (/^(?:\.\.\/)+releases\/latest$/.test(target)) continue;
      const absent = target === '..' || target.startsWith('../') || !existsSync(join(ROOT, target));
      const missingAnchor = fragment && anchors.has(target) && !anchors.get(target).has(decodeURIComponent(fragment));
      if (absent || missingAnchor) bad.push(`${docPath} → ${href}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('the path extraction: placeholders, globs, directories and the exemptions', () => {
  const md =
    'a `server/sim/content/kits/ops/op-<codename>.js` b `data/*.json` c `node tools/golden.mjs --update`\n' +
    '```\nnpm test → test/golden.test.js; public/assets/ README.md\n```\n';
  assert.deepEqual(
    namedPaths(md).sort(),
    [
      'data/*.json',
      'public/assets/',
      'server/sim/content/kits/ops/op-<codename>.js',
      'test/golden.test.js',
      'tools/golden.mjs',
    ].sort(),
  );
  assert.deepEqual(fixedPart('server/sim/content/kits/ops/op-<codename>.js'), {
    path: 'server/sim/content/kits/ops/',
    dir: true,
  });
  assert.equal(missing('public/assets/'), null);
  for (const path of ['public/fonts', 'public/fonts/', 'public/fonts/fonts.css', 'public/fonts/*.woff2']) {
    assert.equal(missing(path), null, `${path} is downloaded, not required in a checkout`);
  }
  assert.equal(missing('public/fonts-missing/'), 'public/fonts-missing/: not found');
  assert.equal(missing('server/no-such-file.js'), 'server/no-such-file.js: not found');
  assert.equal(missing('server/index.js/'), 'server/index.js/: not a directory');
});

test('shipped markdown: a source link exists or is releases/latest, and the packaged copy only links to shipped files', () => {
  const shipped = new Set(selectTracked(trackedFiles(ROOT)).keep);
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  assert.ok(PLAYER_MARKDOWN.length >= 6, PLAYER_MARKDOWN.join(' '));
  for (const rel of PLAYER_MARKDOWN) {
    const md = readFileSync(join(ROOT, rel), 'utf8');
    for (const m of md.matchAll(/\]\((?:<([^>]+)>|([^)\s]+))\)/g)) {
      const href = m[1] || m[2];
      if (/^(?:[a-z]+:|#)/i.test(href)) continue;
      const raw = href.replace(/#.*$/, '');
      const norm = normalize(join(dirname(rel), raw))
        .split('\\')
        .join('/');
      if (norm.startsWith('..')) assert.match(norm, /^(?:\.\.\/)+releases\/latest$/, `${rel} → ${href}`);
      else assert.ok(existsSync(join(ROOT, norm)), `${rel} → ${href}`);
    }
    const next = rewritePlayerDoc(md, rel, shipped, version);
    for (const m of next.matchAll(/\]\(([^)\s]+)\)/g)) {
      const href = m[1];
      if (/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(href)) continue;
      const raw = href.replace(/#.*$/, '');
      const norm = normalize(join(dirname(rel), raw))
        .split('\\')
        .join('/');
      assert.ok(shipped.has(norm), `${rel} packaged link ${href} (${norm}) is not in the zip`);
    }
  }
});
