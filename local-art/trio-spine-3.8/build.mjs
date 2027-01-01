// Run at repository root after installing verified currency-roster-test 1.3.0 media.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { parseSkel } from '../../tools/assets/skel.mjs';
import { parseAtlas } from '../../tools/assets/atlas.mjs';
import { convert, loadSpec } from '../currency-roster-art/build-stand.mjs';
import { encode41 } from '../hsr-party-spine-4.2/spine42.mjs';
const require = createRequire(import.meta.url);
const spine = require('@pixi-spine/runtime-3.8');
const { settings, MixBlend, MixDirection } = require('@pixi-spine/base');
settings.yDown = false;
const folder = (p, s) => p + '/' + readdirSync(p).find((n) => n.startsWith(s));
const source = folder('..', '崩坏星穹铁道Q版') + '/星铁Q版SPINE/星铁Q版';
const icons = folder('..', 'hsr_skill_icons') + '/hsr_skill_icons';
const roster = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '.cache/plugin-authoring/trio/roster-1.3.0';
const tmp = '.cache/plugin-authoring/trio';
mkdirSync(tmp, { recursive: true });
const loader = Object.fromEntries(
  ['Region', 'Mesh', 'BoundingBox', 'Path', 'Point', 'Clipping'].map((k) => [
    'new' + k + 'Attachment',
    (_, n) => {
      const a = new spine[k + 'Attachment'](n);
      if (k === 'Region')
        a.region = { originalWidth: 1, originalHeight: 1, width: 1, height: 1, offsetX: 0, offsetY: 0 };
      return a;
    },
  ]),
);
function measure(bytes, clip) {
  const data = new spine.SkeletonBinary(loader).readSkeletonData(new Uint8Array(bytes));
  const s = new spine.Skeleton(data);
  let l = Infinity,
    r = -Infinity,
    b = Infinity,
    t = -Infinity;
  for (let i = 0; i <= 10; i++) {
    s.setToSetupPose();
    data.findAnimation(clip).apply(s, -1, i * 0.06, false, [], 1, MixBlend.setup, MixDirection.mixIn);
    s.updateWorldTransform();
    for (const slot of s.slots) {
      const a = slot.attachment;
      if (!a || slot.color.a < 0.05) continue;
      const points = [];
      if (a instanceof spine.MeshAttachment) a.computeWorldVertices(slot, 0, a.worldVerticesLength, points, 0, 2);
      else if (a instanceof spine.RegionAttachment) a.computeWorldVertices(slot.bone, points, 0, 2);
      else continue;
      for (let k = 0; k < points.length; k += 2) {
        l = Math.min(l, points[k]);
        r = Math.max(r, points[k]);
        b = Math.min(b, points[k + 1]);
        t = Math.max(t, points[k + 1]);
      }
    }
  }
  assert.ok(Number.isFinite(t - b) && t > b);
  return { x: l, y: b, width: r - l, height: t - b };
}
function encode(doc) {
  const file = tmp + '/model';
  writeFileSync(file + '.json', JSON.stringify(doc));
  execFileSync(process.execPath, ['local-art/anaxa-spine-3.8/export-skeleton.mjs', file + '.json', file + '.skel'], {
    stdio: 'inherit',
  });
  return readFileSync(file + '.skel');
}
function rig(doc, slug) {
  const pet = slug === 'numby',
    jing = slug === 'jing-yuan';
  const stand = 'Move_Stand_Idle';
  const skin = doc.skins[0];
  for (const [k, v] of Object.entries(doc.skins.find((s) => s.name === stand)?.attachments ?? {}))
    skin.attachments[k] = { ...skin.attachments[k], ...v };
  for (const [slot, parts] of Object.entries(skin.attachments)) {
    for (const [name, a] of Object.entries(parts)) {
      if (a.type !== 'linkedmesh') continue;
      const parent = doc.skins.find((s) => s.name === (a.skin ?? 'default'))?.attachments[slot]?.[a.parent];
      assert.ok(parent?.vertices, name);
      parts[name] = { ...parent, path: a.path ?? name };
    }
  }
  if (jing) {
    // The exported mole still uses the seated face. Bind it to the standing eye's bone.
    const v = skin.attachments['A痣']['A痣'].vertices;
    for (let i = 0; i < v.length; i += 5) {
      v[i + 1] = doc.bones.findIndex((b) => b.name === 'B身体29');
      v[i + 2] += 800;
      v[i + 3] += 512;
    }
  }
  doc.skins = [skin];
  const idle = doc.animations[pet ? 'RunIdle' : stand];
  if (idle.deform) idle.deform = { default: idle.deform[stand] ?? idle.deform.default };
  for (const timeline of Object.values(idle.slots ?? {})) delete timeline.color;
  doc.events = { OnAttack: {} };
  doc.animations = { Idle: idle, AimRange: idle };
  Object.assign(doc.skeleton, { x: 0, y: 0, width: 1, height: 1 });
  const bounds = measure(encode(doc), 'Idle');
  const root = doc.bones[0],
    scale = (pet ? 235 : 425) / bounds.height;
  root.scaleX = root.scaleY = scale;
  for (const b of doc.bones)
    if (b.transform?.startsWith('noScale')) {
      b.scaleX = (b.scaleX ?? 1) * scale;
      b.scaleY = (b.scaleY ?? 1) * scale;
    }
  root.x = ((root.x ?? 0) - bounds.x - bounds.width / 2) * scale;
  root.y = ((root.y ?? 0) - bounds.y) * scale;
  for (const [name, power] of [
    ['Attack', 1],
    ['Skill', 1.45],
    ['Start', 0],
    ['Die', 0],
    ['Move', 0],
  ]) {
    const clip = structuredClone(idle);
    // Preserve setup keys, but don't lock a short combat action to the full breathing loop.
    function trim(group) {
      for (const [key, value] of Object.entries(group)) {
        if (Array.isArray(value)) {
          const kept = value.filter((f) => (f.time ?? 0) <= 0.65);
          if (kept.length) group[key] = kept;
          else delete group[key];
        } else trim(value);
      }
    }
    trim(clip);
    doc.animations[name] = clip;
    const frames = [0, 0.14, 0.28, 0.46, 0.65];
    const sequence = (values, key) => frames.map((time, i) => ({ time, [key]: values[i] }));
    const rotate = (angles) => sequence(angles, 'angle');
    const offsets = (xs, ys) => xs.map((x, i) => ({ time: frames[i], x, y: ys[i] }));
    const bone = (clip.bones.root = {});
    if (power && pet) {
      // The board moves Numby across the two tiles. Both attack slots use the same
      // running pose, with no second lunge or recoil relative to the board position.
      clip.bones['账账2'].rotate = [
        { time: 0, angle: -7 },
        { time: 0.15, angle: -9 },
        { time: 0.3, angle: -7 },
        { time: 0.45, angle: -9 },
        { time: 0.6, angle: -7 },
      ];
      if (name === 'Attack') clip.events = [{ time: 0.28, name: 'OnAttack' }];
    } else if (power && slug === 'topaz') {
      const raise = name === 'Skill' ? 1.12 : 1;
      for (const [joint, angles] of [
        ['右大臂2', [0, 22, 55, 46, 0]],
        ['右大臂3', [0, 39, 7, 15, 0]],
        ['右大臂4', [0, -8, -5, 3, 0]],
      ]) {
        const track = clip.bones[joint];
        const rest = track.rotate[0].angle ?? 0;
        track.rotate = rotate(angles.map((a) => rest + a * raise));
      }
      if (name === 'Attack') clip.events = [{ time: 0.28, name: 'OnAttack' }];
    } else if (power) {
      bone.translate = offsets(
        [0, -14, 30, 12, 0].map((x) => x * power),
        [0, -8, 10, 4, 0],
      );
      bone.rotate = rotate([0, 6, -9, -4, 0]);
      const limb = 'B身体35';
      const motion = (clip.bones[limb] ??= {});
      const angle = motion.rotate?.[0]?.angle ?? 0;
      motion.rotate = rotate([0, 22, -40, -12, 0].map((v) => v * power + angle));
      if (name === 'Attack') clip.events = [{ time: 0.28, name: 'OnAttack' }];
    } else if (name === 'Start') bone.translate = offsets([0, 0, 0, 0, 0], [105, 53, -9, 6, 0]);
    else if (name === 'Die') bone.rotate = rotate([0, 5, 20, 57, 80]);
    else bone.translate = offsets([0, 0, 0, 0, 0], [0, 12, 0, 12, 0]);
  }
  const buf = encode(doc);
  Object.assign(doc.skeleton, measure(buf, 'Idle'));
  for (const clip of Object.keys(doc.animations)) measure(buf, clip);
  return encode(doc);
}
function fugueRig() {
  const spec = loadSpec('053');
  const src = folder('..', '星穹铁道三周年q版spine') + '/三周年spine/三周年spine/1225_忘归人/1225.json';
  // Pose the weighted arm on the source skeleton before flattening the standing rig.
  spec.bones = {};
  spec.attack = { 身体9: [0, 32, 74, 65, 0], 身体10: [0, 58, 30, 36, 0], 身体11: [0, 12, 20, 14, 0] };
  spec.skill = { 身体9: 81, 身体10: 35, 身体11: 19 };
  const { doc } = convert(src, spec, '053');
  for (const clip of [doc.animations.Attack, doc.animations.Skill]) {
    for (const joint of ['body', 'legFront', 'legBack']) delete clip.bones[joint];
  }
  return encode41(doc);
}
for (const [slug, cn, id, num] of [
  ['fugue', '忘归人', '053', '1225'],
  ['topaz', '托帕', '048', '1112'],
  ['jing-yuan', '景元', '049', '1204'],
  ['numby', '账账'],
]) {
  if (process.argv.includes('--casters') && !['topaz', 'fugue'].includes(slug)) continue;
  if (process.argv.includes('--numby-only') && slug !== 'numby') continue;
  const base = 'plugins/hsr-' + (id ? slug : 'topaz') + '/assets/';
  const output = base + 'spine/' + slug;
  mkdirSync(output, { recursive: true });
  if (id) {
    const art = base + 'art/' + slug + '/';
    mkdirSync(art, { recursive: true });
    for (const slot of ['avatar', 'portrait', 'illust'])
      copyFileSync(roster + '/art/' + id + '/' + slot + '.webp', art + slot + '.webp');
    copyFileSync(folder(icons, num) + '/SkillIcon_' + num + '_Ultra.png', art + 'skill.png');
  }
  const fugue = slug === 'fugue';
  const stem = fugue ? id : num ? 'UI_Spine_Avater_' + num : 'UI_Spine_PlanetFes_Zhangzhang';
  const dir = fugue ? roster + '/spine/' + id : source + '/' + cn;
  const skel = fugue
    ? fugueRig()
    : rig(JSON.parse(readFileSync(dir + '/' + stem + '_导出/' + stem + '.json', 'utf8')), slug);
  const atlas = readFileSync(dir + '/' + stem + '.atlas', 'utf8').replace(stem + '.png', slug + '.png');
  const info = parseSkel(skel, new Set(parseAtlas(atlas).pages.flatMap((p) => p.regions)));
  console.log(slug, info.bounds, info.hits, info.missingRegions.slice(0, 5));
  assert.deepEqual(info.missingRegions, []);
  assert.ok(info.hits.Attack.length);
  copyFileSync(dir + '/' + stem + '.png', output + '/' + slug + '.png');
  writeFileSync(output + '/' + slug + '.atlas', atlas);
  writeFileSync(output + '/' + slug + '.skel', skel);
}
