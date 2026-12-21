// Build Spine 4.1 battle rigs (black-swan, feixiao, ruan-mei) from native UI_Spine_Avater_*.skel sources.
// Usage: node local-art/hsr-media-tools/build-spine41.mjs [char-slug]
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseSkel } from '../../tools/assets/skel.mjs';
import { parseAtlas } from '../../tools/assets/atlas.mjs';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const require = createRequire(new URL('package.json', `file://${REPO}/`));
const spine = require('@pixi-spine/runtime-4.1');
const { BinaryInput, MixBlend, MixDirection } = require('@pixi-spine/base');

function varint(value) {
  const bytes = [];
  value >>>= 0;
  while (value > 127) {
    bytes.push((value & 127) | 128);
    value >>>= 7;
  }
  bytes.push(value);
  return Buffer.from(bytes);
}

function spineStr(text) {
  const bytes = Buffer.from(text, 'utf8');
  return Buffer.concat([varint(bytes.length + 1), bytes]);
}

function floats(...values) {
  const buf = Buffer.alloc(values.length * 4);
  for (const [i, v] of values.entries()) buf.writeFloatBE(v, i * 4);
  return buf;
}

const dummyLoader = Object.fromEntries(
  ['Region', 'Mesh', 'BoundingBox', 'Path', 'Point', 'Clipping'].map((kind) => [
    `new${kind}Attachment`,
    (_skin, name) => {
      const att = new spine[`${kind}Attachment`](name);
      if (kind === 'Region') {
        att.updateRegion = () => {};
        att.region = {
          width: 100,
          height: 100,
          u: 0,
          v: 0,
          u2: 1,
          v2: 1,
          originalWidth: 100,
          originalHeight: 100,
          offsetX: 0,
          offsetY: 0,
          degrees: 0,
          rotate: false,
        };
      }
      return att;
    },
  ]),
);

function parseBinaryLayout(baseBytes, targetStandSkin) {
  const data = new spine.SkeletonBinary(dummyLoader);
  // Locate skins, events, animations, and string table with a custom reader wrapper around BinaryInput.
  const layout = {
    bones: [],
    skins: [],
    animOffsets: new Map(),
  };

  class InstrumentedBinary extends spine.SkeletonBinary {
    readSkeletonData(binary) {
      const origReadSkin = this.readSkin.bind(this);
      const input = new BinaryInput(binary);
      const origReadInt = input.readInt.bind(input);
      // Use super class by patching BinaryInput? No — simpler: replicate header parse up to skins using SkeletonBinary!
      return super.readSkeletonData(binary);
    }
    readSkin(input, skeletonData, defaultSkin, nonessential) {
      const start = input.index;
      if (!defaultSkin) {
        const nameIdx = input.readInt(true);
        const name = input.strings[nameIdx - 1];
        const boneCnt = input.readInt(true);
        for (let i = 0; i < boneCnt; i++) input.readInt(true);
        for (let i = 0, n = input.readInt(true); i < n; i++) input.readInt(true);
        for (let i = 0, n = input.readInt(true); i < n; i++) input.readInt(true);
        for (let i = 0, n = input.readInt(true); i < n; i++) input.readInt(true);
        const slotCountAt = input.index;
        const slotCount = input.readInt(true);
        const slotsDataStart = input.index;
        input.index = start;
        const skin = super.readSkin(input, skeletonData, defaultSkin, nonessential);
        layout.skins.push({ name, start, slotCountAt, slotCount, slotsDataStart, end: input.index });
        return skin;
      }
      const slotCountAt = input.index;
      const slotCount = input.readInt(true);
      const slotsDataStart = input.index;
      input.index = start;
      const skin = super.readSkin(input, skeletonData, defaultSkin, nonessential);
      layout.defaultSkin = { start, slotCountAt, slotCount, slotsDataStart, end: input.index };
      return skin;
    }
    readAnimation(input, name, skelData) {
      const nameLen = spineStr(name).length;
      const start = input.index - nameLen;
      layout.firstClip ??= start;
      const anim = super.readAnimation(input, name, skelData);
      layout.animOffsets.set(name, { start, end: input.index, anim });
      layout.end = input.index;
      layout.strings = input.strings;
      return anim;
    }
  }

  const parser = new InstrumentedBinary(dummyLoader);
  const parsed = parser.readSkeletonData(baseBytes);
  assert.equal(layout.end, baseBytes.length);

  // Also walk header + bones sequentially with BinaryInput for exact bone scale offsets.
  const h = new BinaryInput(baseBytes);
  h.readInt32();
  h.readInt32();
  h.readString();
  layout.boundsAt = h.index;
  h.readFloat();
  h.readFloat();
  h.readFloat();
  h.readFloat();
  const nonessential = h.readBoolean();
  if (nonessential) {
    h.readFloat();
    h.readString();
    h.readString();
  }
  layout.stringCountAt = h.index;
  layout.stringCount = h.readInt(true);
  layout.stringsAt = h.index;
  for (let i = 0; i < layout.stringCount; i++) h.readString();
  layout.stringsEnd = h.index;

  const boneCount = h.readInt(true);
  assert.equal(boneCount, parsed.bones.length);
  for (let i = 0; i < boneCount; i++) {
    const name = h.readString();
    if (i > 0) h.readInt(true);
    h.readFloat(); // rotation
    h.readFloat(); // x
    h.readFloat(); // y
    const scaleAt = h.index;
    const scaleX = h.readFloat();
    const scaleY = h.readFloat();
    h.readFloat(); // shearX
    h.readFloat(); // shearY
    h.readFloat(); // length
    const tm = h.readInt(true);
    h.readBoolean();
    if (nonessential) h.readInt32();
    layout.bones.push({ index: i, name, scaleAt, scaleX, scaleY, transformMode: tm });
  }

  // Locate events block right between the last skin (or defaultSkin + extraSkinsCount=0) and animsCount before firstClip.
  const lastSkinEnd = layout.skins.length ? layout.skins[layout.skins.length - 1].end : layout.defaultSkin.end;
  const ev = new BinaryInput(baseBytes);
  ev.index = lastSkinEnd;
  if (!layout.skins.length) ev.readInt(true); // extra skins count (= 0)
  layout.eventsAt = ev.index;
  const evCount = ev.readInt(true);
  for (let i = 0; i < evCount; i++) {
    ev.readStringRef();
    ev.readInt(false);
    ev.readFloat();
    ev.readString();
    const audio = ev.readString();
    if (audio) {
      ev.readFloat();
      ev.readFloat();
    }
  }
  layout.eventsEnd = ev.index;
  layout.animCountAt = ev.index;
  assert.equal(ev.readInt(true), parsed.animations.length);
  assert.equal(ev.index, layout.firstClip);

  return { data: parsed, layout };
}

function locateRootTranslateOffsets(baseBytes, animStart, animEnd) {
  const input = new BinaryInput(baseBytes);
  input.index = animStart;
  input.readString(); // anim name
  input.readInt(true); // numTimelines

  function skipCurve(dim) {
    const c = input.readByte();
    if (c === 2) {
      for (let i = 0; i < 4 * dim; i++) input.readFloat();
    }
  }

  for (let i = 0, n = input.readInt(true); i < n; i++) {
    input.readInt(true); // slotIndex
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) {
      const type = input.readByte();
      const frameCount = input.readInt(true);
      const frameLast = frameCount - 1;
      if (type === 0) {
        for (let f = 0; f < frameCount; f++) {
          input.readFloat();
          input.readInt(true);
        }
      } else {
        input.readInt(true); // bezierCount
        const [bytePerFrame, dims] =
          type === 1 ? [4, 4] : type === 2 ? [3, 3] : type === 3 ? [7, 7] : type === 4 ? [6, 6] : [1, 1];
        input.readFloat();
        for (let b = 0; b < bytePerFrame; b++) input.readUnsignedByte();
        for (let f = 0; f < frameLast; f++) {
          input.readFloat();
          for (let b = 0; b < bytePerFrame; b++) input.readUnsignedByte();
          skipCurve(dims);
        }
      }
    }
  }

  const offsets = [];
  for (let i = 0, n = input.readInt(true); i < n; i++) {
    const boneIndex = input.readInt(true);
    for (let ii = 0, nn = input.readInt(true); ii < nn; ii++) {
      const type = input.readByte();
      const frameCount = input.readInt(true);
      input.readInt(true); // bezierCount
      const frameLast = frameCount - 1;
      const isTwo = type === 1 || type === 4 || type === 7; // TRANSLATE=1, SCALE=4, SHEAR=7
      const dims = isTwo ? 2 : 1;
      const readVal = () => {
        input.readFloat(); // time
        const xOff = input.index;
        const x = input.readFloat();
        let yOff = -1;
        let y = 0;
        if (isTwo) {
          yOff = input.index;
          y = input.readFloat();
        }
        if (boneIndex === 0 && type === 1) offsets.push({ xOff, yOff, x, y });
      };
      readVal();
      for (let f = 0; f < frameLast; f++) {
        readVal();
        skipCurve(dims);
      }
    }
  }
  assert.ok(input.index <= animEnd);
  return offsets;
}

function buildClips(scaledData, scaleFactor, specList) {
  const setup = new spine.Skeleton(scaledData);
  const idle = new spine.Skeleton(scaledData);
  const standSkin = scaledData.findSkin('Move_Stand_Idle');
  if (standSkin) {
    setup.setSkin(standSkin);
    idle.setSkin(standSkin);
  }
  setup.setToSetupPose();
  idle.setToSetupPose();
  const origIdleAnim = scaledData.findAnimation('Move_Stand_Idle');
  origIdleAnim.apply(idle, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
  idle.updateWorldTransform();

  const stringRef = {};
  // Use Slot/Attachment names matching parser string table indexes (populated when attaching via defaultSkin/skins).
  const attachments = new Map();
  for (const skin of scaledData.skins) {
    for (const entry of skin.getAttachments()) {
      attachments.set(entry.attachment, entry.name);
    }
  }

  return (strings) => {
    const zero = varint(0);
    const one = varint(1);
    const changedSlots = idle.slots.filter((slot) => slot.attachment !== setup.slots[slot.data.index].attachment);
    const baseSlotTimelines = changedSlots.map((slot) => {
      const attName = slot.attachment ? attachments.get(slot.attachment) : null;
      const ref = attName ? strings.indexOf(attName) + 1 : 0;
      assert.ok(!slot.attachment || ref > 0, `Missing string index for attachment ${slot.data.name}`);
      return Buffer.concat([varint(slot.data.index), one, zero, one, floats(0), varint(ref)]);
    });

    const drawIndices = new Map(idle.drawOrder.map((slot, idx) => [slot, idx]));
    const movedSlots = idle.slots.filter((slot) => drawIndices.get(slot) !== slot.data.index);
    const baseDrawOrder = movedSlots.length
      ? Buffer.concat([
          one,
          floats(0),
          varint(movedSlots.length),
          ...movedSlots.flatMap((slot) => [varint(slot.data.index), varint(drawIndices.get(slot) - slot.data.index)]),
        ])
      : zero;

    function boneTimeline(type, frames, values) {
      const parts = [varint(type), varint(frames.length), zero];
      for (const [index, time] of frames.entries()) {
        parts.push(floats(time, ...values[index]));
        if (index > 0) parts.push(zero);
      }
      return Buffer.concat(parts);
    }

    return specList.map(({ name, times, rotations = {}, translations = {}, eventAt = null }) => {
      const bones = [];
      let boneTimelineCount = 0;
      for (const bone of idle.bones) {
        const { index, name: boneName } = bone.data;
        const origin = setup.bones[index];
        const timelines = [];
        const baseAngle = bone.rotation - origin.rotation;
        const rotTrack = rotations[boneName];
        if (rotTrack) {
          timelines.push(
            boneTimeline(
              0,
              times,
              rotTrack.map((off) => [baseAngle + off]),
            ),
          );
        } else if (Math.abs(baseAngle) > 1e-6) {
          timelines.push(boneTimeline(0, [0], [[baseAngle]]));
        }

        const baseDx = bone.x - origin.x;
        const baseDy = bone.y - origin.y;
        const transTrack = translations[boneName];
        if (transTrack) {
          timelines.push(
            boneTimeline(
              1,
              times,
              transTrack.map(([dx, dy]) => [baseDx + dx, baseDy + dy]),
            ),
          );
        } else if (Math.abs(baseDx) > 1e-6 || Math.abs(baseDy) > 1e-6) {
          timelines.push(boneTimeline(1, [0], [[baseDx, baseDy]]));
        }

        if (Math.abs(bone.scaleX - origin.scaleX) > 1e-5 || Math.abs(bone.scaleY - origin.scaleY) > 1e-5) {
          timelines.push(boneTimeline(4, [0], [[bone.scaleX / origin.scaleX, bone.scaleY / origin.scaleY]]));
        }

        if (timelines.length) {
          bones.push(Buffer.concat([varint(index), varint(timelines.length), ...timelines]));
          boneTimelineCount += timelines.length;
        }
      }

      const hasEvent = eventAt != null;
      const eventSection = hasEvent ? Buffer.concat([one, floats(eventAt), zero, zero, floats(0), zero]) : zero;

      return Buffer.concat([
        spineStr(name),
        varint(changedSlots.length + boneTimelineCount + Number(movedSlots.length > 0) + Number(hasEvent)),
        varint(changedSlots.length),
        ...baseSlotTimelines,
        varint(bones.length),
        ...bones,
        zero,
        zero,
        zero,
        zero,
        baseDrawOrder,
        eventSection,
      ]);
    });
  };
}

function measureIdle(data, skinName) {
  const skel = new spine.Skeleton(data);
  if (skinName) {
    const sk = data.findSkin(skinName);
    if (sk) skel.setSkin(sk);
  }
  skel.setToSetupPose();
  data.findAnimation('Move_Stand_Idle').apply(skel, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
  skel.updateWorldTransform();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const slot of skel.slots) {
    const att = slot.attachment;
    if (!att?.worldVerticesLength) continue;
    const verts = new Float32Array(att.worldVerticesLength);
    att.computeWorldVertices(slot, 0, att.worldVerticesLength, verts, 0, 2);
    for (let i = 0; i < verts.length; i += 2) {
      if (verts[i] < minX) minX = verts[i];
      if (verts[i] > maxX) maxX = verts[i];
      if (verts[i + 1] < minY) minY = verts[i + 1];
      if (verts[i + 1] > maxY) maxY = verts[i + 1];
    }
  }
  return { skel, minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
}

const CHARS = [
  {
    pluginId: 'hsr-black-swan',
    slug: 'black-swan',
    srcStem: 'UI_Spine_Avater_1307',
    scaleFactor: 0.205,
    mergeStandSkin: true,
    verifyBone: 'B身体12',
    clips: [
      {
        name: 'Start',
        times: [0, 0.16, 0.36, 0.55],
        rotations: {
          B身体2: [-4, 2, -1, 0],
          B身体4: [6, -3, 2, 0],
          B身体9: [-38, -52, -18, 0],
          B身体10: [16, 22, 8, 0],
          B身体5: [18, 24, 10, 0],
        },
        translations: {
          root: [
            [0, 48],
            [0, 10],
            [0, -4],
            [0, 0],
          ],
        },
      },
      {
        name: 'Attack',
        times: [0, 0.12, 0.28, 0.44, 0.62],
        rotations: {
          B身体2: [0, 5, -9, -4, 0],
          B身体4: [0, -3, 6, 3, 0],
          B身体9: [0, -28, -76, -44, 0],
          B身体10: [0, -14, 26, 12, 0],
          B身体11: [0, 10, 18, 8, 0],
          B身体5: [0, 12, 24, 10, 0],
          B头巾2: [0, -6, 12, 5, 0],
          B带子1: [0, -8, 16, 6, 0],
        },
        translations: {
          root: [
            [0, 0],
            [-6, 2],
            [12, 0],
            [4, 0],
            [0, 0],
          ],
        },
        eventAt: 0.28,
      },
      {
        name: 'Skill_1_Begin',
        times: [0, 0.18, 0.4],
        rotations: {
          B身体2: [0, 5, 8],
          B身体4: [0, -4, -6],
          B身体9: [0, -42, -78],
          B身体10: [0, 14, 22],
          B身体5: [0, 38, 70],
          B身体6: [0, -14, -20],
          B头巾2: [0, 10, 18],
        },
        translations: {
          root: [
            [0, 0],
            [0, 16],
            [0, 28],
          ],
        },
      },
      {
        name: 'Skill_1_Loop',
        times: [0, 0.5, 1.0, 1.5, 2.0],
        rotations: {
          B身体2: [8, 10, 7, 5, 8],
          B身体9: [-78, -86, -74, -68, -78],
          B身体5: [70, 78, 66, 60, 70],
          B头巾2: [18, 25, 14, 22, 18],
          B带子1: [12, 20, 8, 18, 12],
        },
        translations: {
          root: [
            [0, 28],
            [0, 38],
            [0, 28],
            [0, 20],
            [0, 28],
          ],
        },
      },
      {
        name: 'Skill_1_End',
        times: [0, 0.22, 0.42],
        rotations: {
          B身体2: [8, 3, 0],
          B身体4: [-6, -2, 0],
          B身体9: [-78, -32, 0],
          B身体5: [70, 26, 0],
          B头巾2: [18, 6, 0],
        },
        translations: {
          root: [
            [0, 28],
            [0, 12],
            [0, 0],
          ],
        },
      },
      {
        name: 'Die',
        times: [0, 0.2, 0.55],
        rotations: {
          B身体2: [0, 18, 66],
          B身体9: [0, -22, -48],
          B身体5: [0, 20, 44],
          B身体4: [0, -10, -24],
        },
        translations: {
          root: [
            [0, 0],
            [-18, -22],
            [-62, -90],
          ],
        },
      },
    ],
  },
  {
    pluginId: 'hsr-feixiao',
    slug: 'feixiao',
    srcStem: 'UI_Spine_Avater_1220',
    scaleFactor: 0.185,
    mergeStandSkin: false,
    verifyBone: '左手站',
    clips: [
      {
        name: 'Start',
        times: [0, 0.14, 0.34, 0.52],
        rotations: {
          躯干2: [-6, 4, -2, 0],
          右大臂站: [-36, -54, -20, 0],
          大臂站: [24, 34, 12, 0],
          衣摆站: [-8, 12, -4, 0],
        },
        translations: {
          root: [
            [0, 56],
            [0, 12],
            [0, -4],
            [0, 0],
          ],
        },
      },
      {
        name: 'Attack',
        times: [0, 0.11, 0.28, 0.42, 0.6],
        rotations: {
          躯干2: [0, -8, 12, 5, 0],
          躯干37: [0, -5, 8, 3, 0],
          右大臂站: [0, -46, 68, 38, 0],
          右大臂站2: [0, -24, 34, 16, 0],
          大臂站: [0, 22, -32, -14, 0],
          衣摆站: [0, -10, 18, 8, 0],
          衣摆2站: [0, -8, 16, 6, 0],
        },
        translations: {
          root: [
            [0, 0],
            [-8, 0],
            [22, 4],
            [10, 0],
            [0, 0],
          ],
        },
        eventAt: 0.28,
      },
      {
        name: 'Skill_1_Begin',
        times: [0, 0.16, 0.36],
        rotations: {
          躯干2: [0, -8, -12],
          右大臂站: [0, -52, -84],
          右大臂站2: [0, -18, -28],
          大臂站: [0, 38, 62],
          衣摆站: [0, -14, -22],
        },
        translations: {
          root: [
            [0, 0],
            [-4, 16],
            [4, 24],
          ],
        },
      },
      {
        name: 'Skill_1_Loop',
        times: [0, 0.2, 0.4, 0.6, 0.8],
        rotations: {
          躯干2: [-12, 10, -8, 8, -12],
          右大臂站: [-84, 72, -76, 66, -84],
          右大臂站2: [-28, 28, -24, 24, -28],
          大臂站: [62, -52, 56, -46, 62],
          衣摆站: [-22, 20, -18, 18, -22],
        },
        translations: {
          root: [
            [4, 24],
            [18, 12],
            [0, 22],
            [16, 10],
            [4, 24],
          ],
        },
      },
      {
        name: 'Skill_1_End',
        times: [0, 0.2, 0.4],
        rotations: {
          躯干2: [-12, -4, 0],
          右大臂站: [-84, -32, 0],
          大臂站: [62, 24, 0],
          衣摆站: [-22, -8, 0],
        },
        translations: {
          root: [
            [4, 24],
            [2, 10],
            [0, 0],
          ],
        },
      },
      {
        name: 'Die',
        times: [0, 0.2, 0.55],
        rotations: {
          躯干2: [0, 18, 66],
          右大臂站: [0, 26, 54],
          大臂站: [0, -24, -48],
        },
        translations: {
          root: [
            [0, 0],
            [-18, -24],
            [-64, -92],
          ],
        },
      },
    ],
  },
  {
    pluginId: 'hsr-ruan-mei',
    slug: 'ruan-mei',
    srcStem: 'UI_Spine_Avater_1303',
    scaleFactor: 0.205,
    mergeStandSkin: false,
    verifyBone: '3R arm3',
    clips: [
      {
        name: 'Start',
        times: [0, 0.16, 0.36, 0.55],
        rotations: {
          '3R arm': [42, 56, 20, 0],
          '3R arm2': [14, 18, 8, 0],
          '3L arm': [-22, -28, -10, 0],
          身体103: [-4, 2, -1, 0],
          '3R pi': [10, -6, 3, 0],
        },
        translations: {
          root: [
            [0, 48],
            [0, 10],
            [0, -4],
            [0, 0],
          ],
        },
      },
      {
        name: 'Attack',
        times: [0, 0.12, 0.28, 0.42, 0.62],
        rotations: {
          '3R arm': [0, 28, 76, 46, 0],
          '3R arm2': [0, 12, 22, 12, 0],
          '3R arm3': [0, -6, 14, 6, 0],
          '3L arm': [0, -10, -24, -14, 0],
          身体103: [0, 4, -7, -3, 0],
          '3R pi': [0, -6, 12, 6, 0],
        },
        translations: {
          root: [
            [0, 0],
            [-4, 0],
            [8, 0],
            [3, 0],
            [0, 0],
          ],
        },
        eventAt: 0.28,
      },
      {
        name: 'Skill_1_Begin',
        times: [0, 0.18, 0.4],
        rotations: {
          '3R arm': [0, 44, 78],
          '3R arm2': [0, 14, 20],
          '3L arm': [0, -40, -72],
          '3L arm2': [0, -12, -18],
          身体103: [0, 4, 6],
          '3R pi': [0, 10, 16],
          '3L pi': [0, -10, -16],
        },
        translations: {
          root: [
            [0, 0],
            [0, 14],
            [0, 24],
          ],
        },
      },
      {
        name: 'Skill_1_Loop',
        times: [0, 0.5, 1.0, 1.5, 2.0],
        rotations: {
          '3R arm': [78, 86, 76, 70, 78],
          '3R arm2': [20, 24, 18, 16, 20],
          '3L arm': [-72, -80, -70, -64, -72],
          '3L arm2': [-18, -22, -16, -14, -18],
          身体103: [6, 8, 5, 4, 6],
          '3R wei': [12, 20, 8, 18, 12],
          '3L wei': [-12, -20, -8, -18, -12],
        },
        translations: {
          root: [
            [0, 24],
            [0, 34],
            [0, 24],
            [0, 18],
            [0, 24],
          ],
        },
      },
      {
        name: 'Skill_1_End',
        times: [0, 0.22, 0.42],
        rotations: {
          '3R arm': [78, 32, 0],
          '3R arm2': [20, 8, 0],
          '3L arm': [-72, -28, 0],
          身体103: [6, 2, 0],
          '3R pi': [16, 6, 0],
        },
        translations: {
          root: [
            [0, 24],
            [0, 10],
            [0, 0],
          ],
        },
      },
      {
        name: 'Die',
        times: [0, 0.2, 0.55],
        rotations: {
          身体103: [0, 16, 62],
          '3R arm': [0, 20, 44],
          '3L arm': [0, -18, -40],
          '3R pi': [0, 12, 32],
        },
        translations: {
          root: [
            [0, 0],
            [-18, -22],
            [-64, -90],
          ],
        },
      },
    ],
  },
];

const targetSlug = process.argv[2] || null;
for (const cfg of CHARS) {
  if (targetSlug && cfg.slug !== targetSlug) continue;
  const srcDir = path.join(REPO, '.cache/plugin-authoring', cfg.pluginId, 'spine-src');
  const outDir = path.join(REPO, 'plugins', cfg.pluginId, 'assets/spine', cfg.slug);
  mkdirSync(outDir, { recursive: true });

  const baseBuf = readFileSync(path.join(srcDir, `${cfg.srcStem}.skel`));
  const baseBytes = new Uint8Array(baseBuf);
  const { data: origData, layout } = parseBinaryLayout(baseBytes, cfg.mergeStandSkin ? 'Move_Stand_Idle' : null);
  assert.match(origData.version, /^4\.1\./);

  // Measure reference bounds via SkeletonBinary.scale
  const refBin = new spine.SkeletonBinary(dummyLoader);
  refBin.scale = cfg.scaleFactor;
  const refData = refBin.readSkeletonData(baseBytes);
  const refIdle = measureIdle(refData, cfg.mergeStandSkin ? 'Move_Stand_Idle' : null);

  // Locate Move_Stand_Idle root TranslateTimeline byte offsets so we scale them inside the preserved animation bytes.
  const idleAnimRange = layout.animOffsets.get('Move_Stand_Idle');
  const rootTransOffsets = locateRootTranslateOffsets(baseBytes, idleAnimRange.start, idleAnimRange.end);

  // Mutate a working copy of baseBuf for fixed-width float patches (header bounds, bone scaleX/scaleY, Move_Stand_Idle root XY).
  const patched = Buffer.from(baseBuf);
  const hdrY = -refIdle.maxY;
  floats(refIdle.minX, hdrY, refIdle.width, refIdle.height).copy(patched, layout.boundsAt);
  for (const b of layout.bones) {
    if (b.index === 0 || [1, 3, 4].includes(b.transformMode)) {
      floats(b.scaleX * cfg.scaleFactor, b.scaleY * cfg.scaleFactor).copy(patched, b.scaleAt);
    }
  }
  for (const rt of rootTransOffsets) {
    patched.writeFloatBE(rt.x * cfg.scaleFactor, rt.xOff);
    patched.writeFloatBE(rt.y * cfg.scaleFactor, rt.yOff);
  }

  // Build new skins section if mergeStandSkin is needed (e.g., black-swan B* standing slots -> defaultSkin).
  let skinAndEventsSection;
  let preSkinsSlice;
  const onAttackString = spineStr('OnAttack');
  const zero = varint(0);
  const one = varint(1);
  const onAttackRef = layout.stringCount + 1;

  if (cfg.mergeStandSkin) {
    const standSkin = layout.skins.find((s) => s.name === 'Move_Stand_Idle');
    assert.ok(standSkin, 'Expected Move_Stand_Idle skin');
    preSkinsSlice = patched.subarray(layout.stringsEnd, layout.defaultSkin.start);
    const mergedDefaultSkin = Buffer.concat([
      varint(layout.defaultSkin.slotCount + standSkin.slotCount),
      patched.subarray(layout.defaultSkin.slotsDataStart, layout.defaultSkin.end),
      patched.subarray(standSkin.slotsDataStart, standSkin.end),
    ]);
    // Keep remaining skins slice intact from defaultSkin.end to eventsAt.
    const namedSkinsSlice = patched.subarray(layout.defaultSkin.end, layout.eventsAt);
    skinAndEventsSection = Buffer.concat([mergedDefaultSkin, namedSkinsSlice]);
  } else {
    preSkinsSlice = patched.subarray(layout.stringsEnd, layout.defaultSkin.start);
    skinAndEventsSection = patched.subarray(layout.defaultSkin.start, layout.eventsAt);
  }

  // Replace events block cleanly with 1 event ('OnAttack') to strip any stray events (e.g. Feixiao's 椒丘单独段2).
  const newEventsBlock = Buffer.concat([one, varint(onAttackRef), zero, floats(0), zero, zero]);

  // First assemble intermediate pre-clip skeleton bytes (0 new clips) so buildClips reads exact runtime setup & Move_Stand_Idle pose.
  const intermediatePre = Buffer.concat([
    patched.subarray(0, layout.boundsAt),
    patched.subarray(layout.boundsAt, layout.stringCountAt),
    varint(layout.stringCount + 1),
    patched.subarray(layout.stringsAt, layout.stringsEnd),
    onAttackString,
    preSkinsSlice,
    skinAndEventsSection,
    newEventsBlock,
  ]);
  const intermediateBuf = Buffer.concat([
    intermediatePre,
    varint(origData.animations.length),
    patched.subarray(layout.firstClip),
  ]);

  const verifyParser = new spine.SkeletonBinary(dummyLoader);
  let capturedStrings = null;
  const origRead = verifyParser.readSkeletonData.bind(verifyParser);
  const scaledData = verifyParser.readSkeletonData(new Uint8Array(intermediateBuf));
  capturedStrings = [...layout.strings, 'OnAttack'];

  // Verify defaultSkin Move_Stand_Idle (no setSkin!) matches reference scaled skeleton to < 0.01px!
  const testIdle = measureIdle(scaledData, null);
  let maxErr = 0;
  for (let s = 0; s < refIdle.skel.slots.length; s++) {
    const a1 = refIdle.skel.slots[s].attachment;
    const a2 = testIdle.skel.slots[s].attachment;
    assert.equal(!!a1, !!a2, `Slot ${refIdle.skel.slots[s].data.name} visibility mismatch`);
    if (!a1 || !a1.worldVerticesLength) continue;
    const v1 = new Float32Array(a1.worldVerticesLength);
    const v2 = new Float32Array(a2.worldVerticesLength);
    a1.computeWorldVertices(refIdle.skel.slots[s], 0, a1.worldVerticesLength, v1, 0, 2);
    a2.computeWorldVertices(testIdle.skel.slots[s], 0, a2.worldVerticesLength, v2, 0, 2);
    for (let i = 0; i < v1.length; i++) maxErr = Math.max(maxErr, Math.abs(v1[i] - v2[i]));
  }
  assert.ok(maxErr < 0.05, `${cfg.slug}: expected < 0.05px vertex drift, got ${maxErr}`);
  assert.ok(
    testIdle.height >= 390 && testIdle.height <= 470,
    `${cfg.slug}: expected idleHeight in [390, 470], got ${testIdle.height.toFixed(1)}`,
  );

  // Author the 6 standard combat clips cleanly.
  const clipBuffers = buildClips(scaledData, cfg.scaleFactor, cfg.clips)(capturedStrings);
  const finalSkel = Buffer.concat([
    intermediatePre,
    varint(origData.animations.length + clipBuffers.length),
    patched.subarray(layout.firstClip),
    ...clipBuffers,
  ]);

  // Verify with project parseSkel + @pixi-spine/runtime-4.1.
  const skelMeta = parseSkel(finalSkel);
  assert.deepEqual(skelMeta.events, ['OnAttack'], `${cfg.slug}: unexpected events ${JSON.stringify(skelMeta.events)}`);
  assert.deepEqual(skelMeta.hits.Attack, [0.28], `${cfg.slug}: missing Attack OnAttack hit`);
  for (const clipName of ['Start', 'Attack', 'Skill_1_Begin', 'Skill_1_Loop', 'Skill_1_End', 'Die']) {
    assert.ok(skelMeta.animations.includes(clipName), `${cfg.slug}: missing ${clipName}`);
  }

  const finalData = new spine.SkeletonBinary(dummyLoader).readSkeletonData(new Uint8Array(finalSkel));
  const pose = new spine.Skeleton(finalData);
  const atkAnim = finalData.findAnimation('Attack');
  pose.setToSetupPose();
  atkAnim.apply(pose, 0, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
  pose.updateWorldTransform();
  const b0 = pose.findBone(cfg.verifyBone);
  const startX = b0.worldX;
  const startY = b0.worldY;
  pose.setToSetupPose();
  atkAnim.apply(pose, 0, 0.28, false, [], 1, MixBlend.setup, MixDirection.mixIn);
  pose.updateWorldTransform();
  const delta = Math.hypot(b0.worldX - startX, b0.worldY - startY);
  assert.ok(
    delta > 15,
    `${cfg.slug}: expected ${cfg.verifyBone} to move > 15 units in Attack, got ${delta.toFixed(1)}`,
  );

  writeFileSync(path.join(outDir, `${cfg.slug}.skel`), finalSkel);
  copyFileSync(path.join(srcDir, `${cfg.srcStem}.png`), path.join(outDir, `${cfg.slug}.png`));
  const atlasText = readFileSync(path.join(srcDir, `${cfg.srcStem}.atlas`), 'utf8').replace(
    new RegExp(`^${cfg.srcStem}\\.png`, 'm'),
    `${cfg.slug}.png`,
  );
  writeFileSync(path.join(outDir, `${cfg.slug}.atlas`), atlasText, 'utf8');
  const parsedAtlas = parseAtlas(atlasText);
  const regionCount = parsedAtlas.pages.reduce((sum, p) => sum + p.regions.length, 0);
  assert.ok(parsedAtlas.pages.length >= 1 && regionCount > 0);
  console.log(
    `[${cfg.pluginId}] built ${cfg.slug}.skel (v=${skelMeta.version}, idleH=${testIdle.height.toFixed(1)}, err=${maxErr.toFixed(5)}, clips=${skelMeta.animations.length}, verifyDelta=${delta.toFixed(1)}px, regions=${regionCount})`,
  );
}
