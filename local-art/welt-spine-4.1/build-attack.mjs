// Usage: node local-art/welt-spine-4.1/build-attack.mjs [source.skel] [output.skel]
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseSkel } from '../../tools/assets/skel.mjs';

const repo = new URL('../../', import.meta.url);
const require = createRequire(import.meta.url);
const spine = require('@pixi-spine/runtime-4.1');
const { BinaryInput, MixBlend, MixDirection } = require('@pixi-spine/base');
const source = process.argv[2] ?? new URL('.cache/plugin-authoring/hsr-welt/welt.skel', repo);
const output = process.argv[3] ?? new URL('plugins/hsr-welt/assets/spine/welt/welt.skel', repo);
const base = readFileSync(source);

const times = [0, 0.1, 0.22, 0.31, 0.39, 0.52, 0.66];
const release = times[3];
const rotations = {
  站上臂: [0, 22, 92, 74, 70, 32, 0],
  '站小臂-1': [0, 18, 38, 14, 18, 18, 0],
  站左手: [0, -8, 5, -14, -10, -2, 0],
  站大臂: [0, -5, -14, -10, -7, -3, 0],
  站小臂: [0, -4, -8, -6, -3, 0, 0],
};

function uint(value) {
  const bytes = [];
  value >>>= 0;
  while (value > 127) {
    bytes.push((value & 127) | 128);
    value >>>= 7;
  }
  bytes.push(value);
  return Buffer.from(bytes);
}

function string(text) {
  const bytes = Buffer.from(text);
  return Buffer.concat([uint(bytes.length + 1), bytes]);
}

function floats(...values) {
  const bytes = Buffer.alloc(values.length * 4);
  for (const [index, value] of values.entries()) bytes.writeFloatBE(value, index * 4);
  return bytes;
}

const loader = Object.fromEntries(
  ['Region', 'Mesh', 'BoundingBox', 'Path', 'Point', 'Clipping'].map((kind) => [
    `new${kind}Attachment`,
    (_skin, name) => {
      const attachment = new spine[`${kind}Attachment`](name);
      // Only slot selection and bone transforms are needed during authoring.
      if (kind === 'Region') attachment.updateRegion = () => {};
      return attachment;
    },
  ]),
);

// Let the runtime locate the binary sections. All original clips and attachments retain their original bytes.
class ClipLocator extends spine.SkeletonBinary {
  readAnimation(input, name, data) {
    this.firstClip ??= input.index - string(name).length;
    this.strings = input.strings;
    const animation = super.readAnimation(input, name, data);
    this.end = input.index;
    return animation;
  }
}

const bytes = new Uint8Array(base);
const parser = new ClipLocator(loader);
const data = parser.readSkeletonData(bytes);
assert.match(data.version, /^4\.1\./);
assert.equal(parser.end, base.length);
assert.equal(data.events.length, 0);
assert.equal(data.findAnimation('Attack'), null);
assert.ok(data.animations.length < 128);
assert.equal(base[parser.firstClip - 2], 0);
assert.equal(base[parser.firstClip - 1], data.animations.length);

const header = new BinaryInput(bytes);
header.readInt32();
header.readInt32(); // hash
header.readString(); // version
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
assert.equal(stringCount, parser.strings.length);

const idle = new spine.Skeleton(data);
const setup = new spine.Skeleton(data);
const original = data.findAnimation('Move_Stand_Idle');
original.apply(idle, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
idle.updateWorldTransform();
const attachments = new Map(data.defaultSkin.getAttachments().map((entry) => [entry.attachment, entry.name]));
const slots = idle.slots.filter((slot) => slot.attachment !== setup.slots[slot.data.index].attachment);
const zero = uint(0),
  one = uint(1);
const slotTimelines = slots.map((slot) => {
  const ref = parser.strings.indexOf(attachments.get(slot.attachment)) + 1;
  assert.ok(!slot.attachment || ref, `Missing attachment key for ${slot.data.name}`);
  return Buffer.concat([uint(slot.data.index), one, zero, one, floats(0), uint(ref)]);
});

function boneTimeline(type, frames, values) {
  const parts = [uint(type), uint(frames.length), zero];
  for (const [index, time] of frames.entries()) {
    parts.push(floats(time, ...values[index]));
    if (index > 0) parts.push(zero); // linear interpolation
  }
  return Buffer.concat(parts);
}

const bones = [];
let boneTimelineCount = 0;
for (const bone of idle.bones) {
  const { index, name } = bone.data;
  const origin = setup.bones[index];
  const timelines = [];
  const angle = bone.rotation - origin.rotation;
  const motion = rotations[name];
  if (motion)
    timelines.push(
      boneTimeline(
        0,
        times,
        motion.map((offset) => [angle + offset]),
      ),
    );
  else if (angle) timelines.push(boneTimeline(0, [0], [[angle]]));
  if (bone.x !== origin.x || bone.y !== origin.y) {
    timelines.push(boneTimeline(1, [0], [[bone.x - origin.x, bone.y - origin.y]]));
  }
  if (bone.scaleX !== origin.scaleX || bone.scaleY !== origin.scaleY) {
    timelines.push(boneTimeline(4, [0], [[bone.scaleX / origin.scaleX, bone.scaleY / origin.scaleY]]));
  }
  if (timelines.length) {
    bones.push(Buffer.concat([uint(index), uint(timelines.length), ...timelines]));
    boneTimelineCount += timelines.length;
  }
}

const drawIndices = new Map(idle.drawOrder.map((slot, index) => [slot, index]));
const movedSlots = idle.slots.filter((slot) => drawIndices.get(slot) !== slot.data.index);
const drawOrder = movedSlots.length
  ? Buffer.concat([
      one,
      floats(0),
      uint(movedSlots.length),
      ...movedSlots.flatMap((slot) => [uint(slot.data.index), uint(drawIndices.get(slot) - slot.data.index)]),
    ])
  : zero;
const clip = Buffer.concat([
  string('Attack'),
  uint(slots.length + boneTimelineCount + Number(movedSlots.length > 0) + 1),
  uint(slots.length),
  ...slotTimelines,
  uint(bones.length),
  ...bones,
  zero,
  zero,
  zero,
  zero, // IK, transform, path, deform
  drawOrder,
  one,
  floats(release),
  zero,
  zero,
  floats(0),
  zero, // OnAttack event at the release pose
]);
const result = Buffer.concat([
  base.subarray(0, stringCountAt),
  uint(stringCount + 1),
  base.subarray(stringsAt, header.index),
  string('OnAttack'),
  base.subarray(header.index, parser.firstClip - 2),
  one,
  uint(stringCount + 1),
  zero,
  floats(0),
  zero,
  zero, // one event definition with no audio
  uint(data.animations.length + 1),
  base.subarray(parser.firstClip),
  clip,
]);

const built = parseSkel(result);
assert.equal(built.hits.Attack.length, 1);
assert.ok(Math.abs(built.hits.Attack[0] - release) < 0.0001);
const verifyData = new spine.SkeletonBinary(loader).readSkeletonData(new Uint8Array(result));
const pose = new spine.Skeleton(verifyData);
const attack = verifyData.findAnimation('Attack');
attack.apply(pose, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
assert.deepEqual(
  pose.slots.map((slot) => slot.attachment?.name),
  idle.slots.map((slot) => slot.attachment?.name),
);
assert.deepEqual(
  pose.drawOrder.map((slot) => slot.data.index),
  idle.drawOrder.map((slot) => slot.data.index),
);
attack.apply(pose, 0, release, false, [], 1, MixBlend.setup, MixDirection.mixIn);
pose.updateWorldTransform();
const hand = pose.findBone('站左手').matrix;
const idleHand = idle.findBone('站左手').matrix;
assert.ok(hand.tx > idleHand.tx + 100 && hand.ty < idleHand.ty - 200, 'The casting hand must rise and reach forward');
writeFileSync(output, result);
console.log(`Wrote Attack (${times.at(-1)}s), with OnAttack at ${release}s`);
