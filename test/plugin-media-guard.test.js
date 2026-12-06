import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { MEDIA_PATH_RE } from '../tools/assets/plugin-assets.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const MEDIA_DIRS = ['plugins/', 'local-art/', 'public/assets/'];
const MEDIA_EXTENSIONS = new Set([
  '.avif',
  '.bmp',
  '.dds',
  '.gif',
  '.ico',
  '.jpeg',
  '.jpg',
  '.ktx',
  '.ktx2',
  '.png',
  '.psd',
  '.svg',
  '.tga',
  '.tif',
  '.tiff',
  '.webp',
  '.atlas',
  '.skel',
  '.spine',
  '.blend',
  '.dae',
  '.fbx',
  '.glb',
  '.gltf',
  '.obj',
  '.ab',
  '.assetbundle',
  '.unitypackage',
  '.aac',
  '.flac',
  '.m4a',
  '.mp3',
  '.mp4',
  '.oga',
  '.ogg',
  '.opus',
  '.wav',
  '.webm',
  '.zip',
]);
const TEMPLATE_SAMPLES = new Set([
  'plugins/_template/cosmetic/media/sample.ogg',
  'plugins/_template/cosmetic/media/sample.png',
]);

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function assertNoTrackedPluginMedia(root) {
  const violations = git(root, 'ls-files', '--cached', '-z', '--', ...MEDIA_DIRS)
    .split('\0')
    .filter((file) => MEDIA_EXTENSIONS.has(extname(file).toLowerCase()) && !TEMPLATE_SAMPLES.has(file));
  assert.equal(
    violations.length,
    0,
    [
      'Move these files out of Git and package the character media in a separate release ZIP.',
      'See docs/PLUGINS.md#plugin-asset-locations for the ZIP workflow.',
      ...violations.map((file) => `  - ${file}`),
    ].join('\n'),
  );
}

test('character media and release ZIPs stay out of the repository', () => {
  assertNoTrackedPluginMedia(ROOT);
});

test('the media guard checks the Git index and only exempts the named template samples', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'sp-plugin-media-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '--quiet');
  const put = (relativePath, body = 'fixture') => {
    const file = join(root, relativePath);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, body);
  };

  put('.gitignore', '/public/assets/\n/.cache/\n');
  const allowed = [
    ...TEMPLATE_SAMPLES,
    'plugins/character/plugin.json',
    'plugins/character/plugin.lock.json',
    'plugins/character/fx/light.json',
    'docs/example.png',
    'test/fixtures/example.zip',
  ];
  for (const file of allowed) put(file);
  git(root, 'add', '--', '.gitignore', ...allowed);
  put('public/assets/local/avatar.png');
  put('.cache/plugin-assets/character.zip');
  assertNoTrackedPluginMedia(root);

  const blocked = [
    'plugins/character/assets/art/portrait.PNG',
    'plugins/character/assets/spine/model.skel',
    'plugins/character/assets/spine/model.atlas',
    'plugins/character/voice/voice clip.ogg',
    'plugins/_template/cosmetic/media/portrait.png',
    'local-art/character/character-assets.ZIP',
    'public/assets/local/avatar.png',
  ];
  for (const file of blocked) put(file);
  git(root, 'add', '--force', '--', ...blocked);
  assert.throws(
    () => assertNoTrackedPluginMedia(root),
    (error) => {
      assert.match(error.message, /separate release ZIP/);
      const lines = error.message.split('\n');
      for (const file of blocked) assert.ok(lines.includes(`  - ${file}`), file);
      return true;
    },
  );
});

function assertTrackedLocks(root) {
  const tracked = git(root, 'ls-files', '-z', '--', 'plugins').split('\0').filter(Boolean);
  const manifests = tracked.filter((file) => /^plugins\/[^_/][^/]*\/plugin\.json$/.test(file));
  for (const manifest of manifests) {
    const folder = manifest.slice(0, -'plugin.json'.length);
    const lockPath = folder + 'plugin.lock.json';
    assert.ok(tracked.includes(lockPath), lockPath);
    const { files } = JSON.parse(readFileSync(join(root, lockPath), 'utf8'));
    const inputs = new Set(
      tracked
        .filter((file) => file.startsWith(folder) && file !== lockPath)
        .map((file) => file.slice(folder.length))
        .filter((rel) => !rel.split('/').some((part) => part.startsWith('.'))),
    );
    for (const rel of inputs) {
      const bytes = readFileSync(join(root, folder, rel));
      assert.deepEqual(
        files[rel],
        { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') },
        folder + rel,
      );
    }
    for (const rel of Object.keys(files)) {
      if (!MEDIA_PATH_RE.test(rel)) assert.ok(inputs.has(rel), folder + rel);
    }
  }
}

test('committed first-party plugin inputs match their release locks', () => assertTrackedLocks(ROOT));

test('lock guard catches a same-length edit and a new unlisted file without installed media', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'sp-plugin-lock-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '--quiet');
  const folder = join(root, 'plugins', 'example');
  mkdirSync(folder, { recursive: true });
  const manifest = join(folder, 'plugin.json');
  writeFileSync(manifest, '{}');
  const pin = { bytes: 2, sha256: createHash('sha256').update('{}').digest('hex') };
  writeFileSync(
    join(folder, 'plugin.lock.json'),
    JSON.stringify({ files: { 'plugin.json': pin, 'assets/icon.png': pin } }),
  );
  git(root, 'add', 'plugins');
  assertTrackedLocks(root);
  writeFileSync(manifest, '[]');
  assert.throws(() => assertTrackedLocks(root), /plugins\/example\/plugin\.json/);
  writeFileSync(manifest, '{}');
  writeFileSync(join(folder, 'new.json'), '{}');
  git(root, 'add', 'plugins');
  assert.throws(() => assertTrackedLocks(root), /plugins\/example\/new\.json/);
});
