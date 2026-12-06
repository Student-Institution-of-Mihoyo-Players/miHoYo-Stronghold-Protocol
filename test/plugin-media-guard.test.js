import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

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
