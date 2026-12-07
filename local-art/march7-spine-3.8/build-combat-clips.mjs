// Rebuild the plugin's Spine 3.8 model from the local seated conversion.
// Usage: node local-art/march7-spine-3.8/build-combat-clips.mjs [output.skel]
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const repo = new URL('../../', import.meta.url);
const require = createRequire(new URL('package.json', repo));
const spine = require('@pixi-spine/runtime-3.8');
const { BinaryInput, MixBlend, MixDirection } = require('@pixi-spine/base');
const { parseSkel } = await import(new URL('tools/assets/skel.mjs', repo));

const localRig = new URL('march7.skel', import.meta.url);
const base = readFileSync(existsSync(localRig) ? localRig : new URL('.cache/march7-authoring/march7.skel', repo));
const output = process.argv[2] ?? new URL('plugins/hsr-march-test/assets/spine/march7/march7.skel', repo);

// Rotation offsets in degrees, relative to frame zero of the original seated idle. Rows share 30 fps frame numbers.
// The attack leads with her screen-right hand. Frostguard opens both arms and leads with the opposite hand.
const clips = [
  {
    name: 'Attack',
    frames: [0, 3, 6, 8, 10, 14, 18],
    release: 8,
    rotations: {
      '1身体2': [0, 3, 6, -7, -4, 2, 0],
      '1右大臂': [0, -12, -19, 38, 32, 10, 0],
      '1右大臂3': [0, -19, -37, 24, 17, 6, 0],
      '1右大臂4': [0, 8, 19, -18, -7, 5, 0],
      '1左大臂': [0, -4, -9, 7, 5, -2, 0],
      '1领子脖子9': [0, 2, 4, -5, -1, 2, 0],
      '1相机': [0, 2, 3, -4, -10, 3, 0],
      '1后发3': [0, 2, 5, 1, -9, 3, 0],
      '1发带2': [0, 0, 4, 5, -10, 4, 0],
    },
  },
  {
    name: 'Skill_1',
    frames: [0, 3, 7, 12, 16, 21, 25],
    rotations: {
      '1身体2': [0, -3, 7, 6, 3, -2, 0],
      '1左大臂': [0, 12, -49, -53, -39, -8, 0],
      '1左大臂5': [0, 14, -31, -25, -19, 4, 0],
      '1左大臂6': [0, 21, 22, 33, 24, 8, 0],
      '1右大臂': [0, -10, 24, 27, 18, 3, 0],
      '1右大臂3': [0, -26, 17, 19, 10, -7, 0],
      '1领子脖子9': [0, -3, 3, 7, 5, -2, 0],
      '1相机': [0, 2, -4, -6, 5, 3, 0],
      '1后发3': [0, -4, -5, 9, 3, -3, 0],
      '1发带2': [0, -2, -10, 14, 6, -5, 0],
    },
  },
  {
    name: 'Die',
    frames: [0, 3, 8, 14, 19, 24],
    rotations: {
      '1身体': [0, 6, -28, -75, -67, -70],
      '1身体2': [0, 8, -13, -19, -11, -13],
      '1左大臂': [0, -12, 34, 54, 40, 43],
      '1右大臂': [0, 14, -18, -41, -31, -33],
      '1领子脖子9': [0, -7, 11, 21, 13, 15],
      '1相机': [0, 5, -9, 14, 8, 8],
      '1后发3': [0, -4, 8, 22, 12, 14],
    },
  },
];

function varint(value) {
  const bytes = [];
  while (value > 127) {
    bytes.push((value & 127) | 128);
    value >>>= 7;
  }
  bytes.push(value);
  return Buffer.from(bytes);
}

function string(value) {
  const bytes = Buffer.from(value, 'utf8');
  return Buffer.concat([varint(bytes.length + 1), bytes]);
}

function floats(...values) {
  const bytes = Buffer.alloc(values.length * 4);
  for (const [index, value] of values.entries()) bytes.writeFloatBE(value, index * 4);
  return bytes;
}

const loader = Object.fromEntries(
  ['Region', 'Mesh', 'BoundingBox', 'Path', 'Point', 'Clipping'].map((kind) => [
    `new${kind}Attachment`,
    (_skin, name) => new spine[`${kind}Attachment`](name),
  ]),
);

// Keep the converted attachment and original animation bytes intact. The runtime tells us where the original clips
// start. In this base there are zero event definitions and seven clips, so both counts occupy one byte.
class ClipLocator extends spine.SkeletonBinary {
  readAnimation(input, name, data) {
    this.firstClip ??= input.index - string(name).length;
    const clip = super.readAnimation(input, name, data);
    this.end = input.index;
    return clip;
  }
}

const bytes = new Uint8Array(base);
const parser = new ClipLocator(loader);
const data = parser.readSkeletonData(bytes);
assert.equal(parser.end, base.length);
assert.equal(data.events.length, 0);
assert.equal(data.animations.length, 7);
assert.equal(base[parser.firstClip - 2], 0);
assert.equal(base[parser.firstClip - 1], data.animations.length);

const header = new BinaryInput(bytes);
header.readString(); // hash
assert.match(header.readString(), /^3\.8\./);
for (let i = 0; i < 4; i++) header.readFloat(); // x, y, width, height
if (header.readBoolean()) {
  header.readFloat(); // editor FPS
  header.readString(); // images path
  header.readString(); // audio path
}
const stringCountAt = header.index;
const stringCount = header.readInt(true);
const stringsAt = header.index;
for (let i = 0; i < stringCount; i++) header.readString();

const idle = new spine.Skeleton(data);
data.findAnimation('Idle').apply(idle, 0, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
const zero = varint(0);
const ease = Buffer.concat([Buffer.from([spine.SkeletonBinary.CURVE_BEZIER]), floats(0.33, 0, 0.67, 1)]);
const linear = Buffer.from([spine.SkeletonBinary.CURVE_LINEAR]);

function encodeClip({ name, frames, rotations, release }) {
  const bones = Object.entries(rotations);
  const parts = [string(name), zero, varint(bones.length)]; // slot timeline count, bone groups
  for (const [name, offsets] of bones) {
    const bone = idle.findBone(name);
    assert.ok(bone, `Unknown animation bone ${name}`);
    assert.equal(offsets.length, frames.length);
    const idleAngle = bone.rotation - bone.data.rotation;
    parts.push(varint(bone.data.index), varint(1), varint(spine.SkeletonBinary.BONE_ROTATE), varint(frames.length));
    for (const [index, frame] of frames.entries()) {
      parts.push(floats(frame / 30, idleAngle + offsets[index]));
      if (index < frames.length - 1) parts.push(frames[index + 1] === release ? linear : ease);
    }
  }
  parts.push(zero, zero, zero, zero, zero); // IK, transform, path, deform, draw order
  if (release === undefined) parts.push(zero);
  else parts.push(varint(1), floats(release / 30), zero, zero, floats(0), zero); // one event, its index/value, no string override
  return Buffer.concat(parts);
}

const result = Buffer.concat([
  base.subarray(0, stringCountAt),
  varint(stringCount + 1),
  base.subarray(stringsAt, header.index),
  string('OnAttack'),
  base.subarray(header.index, parser.firstClip - 2),
  varint(1),
  varint(stringCount + 1),
  zero,
  floats(0),
  zero,
  zero, // one event definition with no audio
  varint(data.animations.length + clips.length),
  base.subarray(parser.firstClip),
  ...clips.map(encodeClip),
]);

const original = parseSkel(base);
const built = parseSkel(result);
assert.deepEqual(built.animations, [...original.animations, ...clips.map((clip) => clip.name)]);
for (const name of original.animations) assert.equal(built.durations[name], original.durations[name]);
assert.deepEqual(built.hits, { Attack: [0.267] });
assert.equal(built.durations.Attack, 0.6);
assert.equal(built.durations.Skill_1, 0.833);
assert.equal(built.durations.Die, 0.8);
writeFileSync(output, result);
console.log('Seated idle, six emotes, Attack 0.600 s (release 0.267 s), Frostguard 0.833 s, Die 0.800 s.');
