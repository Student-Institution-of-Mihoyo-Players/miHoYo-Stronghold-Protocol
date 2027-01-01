// Run at repository root with the extracted currency-roster-test 1.3.1 assets directory as the first argument.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { parseSkel } from '../../tools/assets/skel.mjs';
import { parseAtlas } from '../../tools/assets/atlas.mjs';
import { convert, loadSpec } from '../currency-roster-art/build-stand.mjs';
import { encode41 } from '../hsr-party-spine-4.2/spine42.mjs';
import { animate } from './combat.mjs';
const folder = (p, s) => p + '/' + readdirSync(p).find((n) => n.startsWith(s));
const icons = folder('..', 'hsr_skill_icons') + '/hsr_skill_icons';
const roster = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '.cache/plugin-authoring/roster-1.3.1';
async function standing(id, num, cn, dir) {
  const spec = loadSpec(id);
  const src =
    folder('..', '星穹铁道三周年q版spine') + '/三周年spine/三周年spine/' + num + '_' + cn + '/' + num + '.json';
  spec.bones = {};
  const { doc } = convert(src, spec, id);
  for (const clip of [doc.animations.Attack, doc.animations.Skill]) {
    for (const joint of ['body', 'legFront', 'legBack']) delete clip.bones[joint];
  }
  const images = id === '055' ? folder('..', '崩坏星穹铁道Q版') + '/星铁Q版SPINE/星铁Q版/波提欧/images' : null;
  const media = await animate(doc, id, dir, images);
  return { ...media, skel: encode41(doc) };
}
for (const [slug, cn, id, num] of [
  ['boothill', '波提欧', '055', '1315'],
  ['cerydra', '刻律德菈', '057', '1412'],
  ['pearl', '真珠', '060', '1503'],
]) {
  if (process.argv.includes('--cerydra') && id !== '057') continue;
  if (process.argv.includes('--combat-only') && id === '060') continue;
  const base = 'plugins/hsr-' + slug + '/assets/';
  const output = base + 'spine/' + slug;
  mkdirSync(output, { recursive: true });
  if (!process.argv.includes('--combat-only')) {
    const art = base + 'art/' + slug + '/';
    mkdirSync(art, { recursive: true });
    for (const slot of ['avatar', 'portrait', 'illust'])
      copyFileSync(roster + '/art/' + id + '/' + slot + '.webp', art + slot + '.webp');
    copyFileSync(folder(icons, num) + '/SkillIcon_' + num + '_Ultra.png', art + 'skill.png');
  }
  const dir = roster + '/spine/' + id,
    stem = id;
  const media =
    id === '060'
      ? {
          skel: readFileSync(dir + '/060.skel'),
          atlas: readFileSync(dir + '/060.atlas', 'utf8'),
          png: readFileSync(dir + '/060.png'),
        }
      : await standing(id, num, cn, dir);
  const { skel } = media;
  const atlas = media.atlas.replace(stem + '.png', slug + '.png');
  const info = parseSkel(skel, new Set(parseAtlas(atlas).pages.flatMap((p) => p.regions)));
  console.log(slug, info.bounds, info.hits, info.missingRegions.slice(0, 5));
  assert.deepEqual(info.missingRegions, []);
  assert.ok(info.hits.Attack.length);
  writeFileSync(output + '/' + slug + '.png', media.png);
  writeFileSync(output + '/' + slug + '.atlas', atlas);
  writeFileSync(output + '/' + slug + '.skel', skel);
}
