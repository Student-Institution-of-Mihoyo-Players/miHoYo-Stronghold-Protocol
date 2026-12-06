// Install published March 7th (Preservation) Chinese clips into the local installation of the content plugin.
import { cp, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packPlugin } from '../../server/plugins/pack.js';
import { readVanillaAssets } from '../../server/plugins/registry.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const plugins = path.join(root, 'plugins');
const id = 'hsr-march-test';
const legacy = path.join(plugins, 'hsr-march-voices');
const target = path.join(plugins, id);
const charId = 'char_x_hsr_march_test_one';
// [ASSUMED] Match the existing game cues to the closest published Honkai: Star Rail contexts.
const clips = {
  select: ['VO_ZH_Archive_March_7th_6.ogg'],
  place: ['VO_ZH_Archive_March_7th_1.ogg'],
  start: ['VO_ZH_March_7th_Battle_Begins_-_Danger_Alert_01.ogg'],
  faceEnemy: ['VO_ZH_March_7th_Battle_Begins_-_Weakness_Break_01.ogg'],
  attack: ['VO_ZH_March_7th_Basic_ATK_01.ogg'],
  skill1: ['VO_ZH_March_7th_Skill_01.ogg', 'VO_ZH_March_7th_Skill_02.ogg'],
  die: ['VO_ZH_March_7th_Downed_01.ogg'],
};

async function readClip(name, source) {
  try {
    const bytes = await readFile(path.join(source, name));
    if (bytes.subarray(0, 4).toString() !== 'OggS' || !/(vorbis|OpusHead)/.test(bytes.subarray(0, 128).toString())) {
      throw new Error('Expected Ogg Vorbis or Opus audio');
    }
    return bytes;
  } catch (error) {
    throw new Error(`${name}: ${error.message}`, { cause: error });
  }
}

async function install(source) {
  const names = Object.values(clips).flat();
  const audio = await Promise.all(names.map((name) => readClip(name, source)));
  const stagingDir = await mkdtemp(path.join(plugins, '_march-voices-'));
  const stage = path.join(stagingDir, id);
  const backup = path.join(stagingDir, 'previous');
  let installed = false;
  try {
    await cp(target, stage, { recursive: true });
    await mkdir(path.join(stage, 'voice'), { recursive: true });
    await Promise.all(names.map((name, i) => writeFile(path.join(stage, 'voice', name), audio[i])));
    const voice = Object.fromEntries(
      Object.entries(clips).map(([slot, files]) => [slot, files.map((name) => `voice/${name}`)]),
    );
    const manifestPath = path.join(stage, 'plugin.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    const assets = manifest.assets;
    const audioAssets = (assets.audio ??= {});
    (audioAssets.voice ??= {})[charId] = voice;
    if (audioAssets.sfx?.units?.[charId]) delete audioAssets.sfx.units[charId].die;
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    const dataDir = path.join(root, 'data');
    const packed = packPlugin(stage, { dataDir, vanilla: readVanillaAssets(dataDir), where: `plugins/${id}/` });
    const issues = [packed.build, packed.check].flatMap((result) => result?.issues ?? []);
    if (!packed.wrote || issues.length) throw new Error(JSON.stringify(issues));
    await rename(target, backup);
    try {
      await rename(stage, target);
      installed = true;
    } catch (error) {
      await rename(backup, target);
      throw error;
    }
    const old = await lstat(legacy).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (old) await rename(legacy, path.join(stagingDir, 'previous-voice-addon'));
  } finally {
    // Preserve a backup if the installation succeeded or restoring the original failed.
    if (
      !installed &&
      !(await lstat(backup).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      }))
    )
      await rm(stagingDir, { recursive: true, force: true });
  }
  console.log(`Installed voices into ${id}. Reload the plugin in the room and select Chinese voice. Backup: ${backup}`);
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 1) throw new Error('Usage: node install-voices.mjs <directory of local Ogg files>');
  await install(args[0]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
