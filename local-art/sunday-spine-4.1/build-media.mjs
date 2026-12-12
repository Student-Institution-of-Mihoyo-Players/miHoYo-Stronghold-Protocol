// Build Sunday's Spine 4.1 battle rig (sunday.skel / sunday.atlas / sunday.png) and custom paper-doll VFX flipbooks.
// Usage: node local-art/sunday-spine-4.1/build-media.mjs [source-dir]
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { parseSkel } from '../../tools/assets/skel.mjs';

const REPO = new URL('../../', import.meta.url);
const require = createRequire(import.meta.url);
const spine = require('@pixi-spine/runtime-4.1');
const { BinaryInput, MixBlend, MixDirection } = require('@pixi-spine/base');

const sourceDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(REPO.pathname, '.cache/plugin-authoring/hsr-sunday/spine-src');
const spineOutDir = path.resolve(REPO.pathname, 'plugins/hsr-sunday/assets/spine/sunday');
const fxOutDir = path.resolve(REPO.pathname, 'plugins/hsr-sunday/fx');

mkdirSync(spineOutDir, { recursive: true });
mkdirSync(fxOutDir, { recursive: true });

// ---- PNG writer (non-interlaced 8-bit RGBA) ------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function writePng(filePath, width, height, pixelFn) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    raw[pos++] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y);
      raw[pos++] = Math.max(0, Math.min(255, Math.round(r)));
      raw[pos++] = Math.max(0, Math.min(255, Math.round(g)));
      raw[pos++] = Math.max(0, Math.min(255, Math.round(b)));
      raw[pos++] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const out = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(filePath, out);
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const hit = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function distSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const t = Math.max(0, Math.min(1, (vx * wx + vy * wy) / (vx * vx + vy * vy + 1e-9)));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

// 1) Basic-attack projectile: crisp golden-trimmed origami paper charm pointing right (64x64).
writePng(path.join(fxOutDir, 'paper-projectile.png'), 64, 64, (x, y) => {
  const cx = x - 32;
  const cy = y - 32;
  const body = [
    [24, 0],
    [-4, -14],
    [-22, -6],
    [-12, 0],
    [-22, 6],
    [-4, 14],
  ];
  const innerWing = [
    [12, 0],
    [-6, -9],
    [-10, 0],
    [-6, 9],
  ];
  const r = Math.hypot(cx * 0.85, cy * 1.15);
  let glow = Math.max(0, 1 - r / 28);
  glow = glow * glow * 130;
  if (pointInPoly(cx, cy, body)) {
    const fold = Math.abs(cy) < 1.3;
    const edge = body.some((p, i) => {
      const q = body[(i + 1) % body.length];
      return distSeg(cx, cy, p[0], p[1], q[0], q[1]) < 1.8;
    });
    if (edge) return [246, 208, 118, 255];
    if (fold) return [218, 226, 245, 255];
    if (pointInPoly(cx, cy, innerWing)) return [255, 252, 242, 255];
    return [238, 242, 252, 248];
  }
  if (glow > 2) return [255, 224, 146, glow];
  return [0, 0, 0, 0];
});

// 2) Skill VFX flipbook: 4-frame floating golden-haloed origami choir paper doll (512x128, 4 cols x 1 row).
writePng(path.join(fxOutDir, 'paper-doll.png'), 512, 128, (x, y) => {
  const frame = Math.floor(x / 128);
  const lx = x - frame * 128;
  const phase = (frame / 4) * Math.PI * 2;
  const bob = Math.sin(phase) * 5;
  const wingFlap = Math.sin(phase) * 6;
  const cx = lx - 64;
  const cy = y - (68 + bob);

  // Soft celestial halo ring behind the paper doll
  const haloDist = Math.abs(Math.hypot(cx, cy + 28) - 22);
  const auraR = Math.hypot(cx, cy + 4);
  let auraAlpha = Math.max(0, 1 - auraR / 56);
  auraAlpha = auraAlpha * auraAlpha * (95 + 25 * Math.cos(phase));

  // Origami paper doll silhouette: head, flared wings, folded robe
  const headR = Math.hypot(cx, cy + 24);
  const leftWing = [
    [-4, -10],
    [-42, -22 - wingFlap],
    [-34, 4 - wingFlap * 0.4],
    [-6, 6],
  ];
  const rightWing = [
    [4, -10],
    [42, -22 - wingFlap],
    [34, 4 - wingFlap * 0.4],
    [6, 6],
  ];
  const robe = [
    [0, -14],
    [-16, 26],
    [0, 18],
    [16, 26],
  ];

  const inHead = headR <= 9.5;
  const inRobe = pointInPoly(cx, cy, robe);
  const inWings = pointInPoly(cx, cy, leftWing) || pointInPoly(cx, cy, rightWing);
  if (inHead || inRobe || inWings) {
    const border =
      (inHead && headR >= 7.6) ||
      (inRobe &&
        robe.some(
          (p, i) => distSeg(cx, cy, p[0], p[1], robe[(i + 1) % robe.length][0], robe[(i + 1) % robe.length][1]) < 1.8,
        ));
    if (border) return [245, 205, 112, 255];
    if (Math.abs(cx) < 1.2 && cy > -12 && cy < 18) return [214, 224, 246, 255];
    return [252, 250, 244, 252];
  }
  if (haloDist < 2.2) {
    const k = Math.max(0, 1 - haloDist / 2.2);
    return [255, 220, 128, 240 * k];
  }
  // Four golden sparkle rays on halo cardinal points
  for (const [sx, sy] of [
    [0, -50],
    [-22, -28],
    [22, -28],
  ]) {
    const sd = Math.hypot(cx - sx, cy - sy);
    if (sd < 4.5) return [255, 236, 170, 230 * (1 - sd / 4.5)];
  }
  if (auraAlpha > 2) return [248, 214, 134, auraAlpha];
  return [0, 0, 0, 0];
});

// ---- Spine 4.1 Binary Clip Authoring (preserves all original attachments, meshes, IK, transforms) --------------
const baseSkelPath = path.join(sourceDir, 'UI_Spine_Avater_1313.skel');
const baseAtlasPath = path.join(sourceDir, 'UI_Spine_Avater_1313.atlas');
const basePngPath = path.join(sourceDir, 'UI_Spine_Avater_1313.png');
const base = readFileSync(baseSkelPath);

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
  const bytes = Buffer.from(text, 'utf8');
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
      if (kind === 'Region') attachment.updateRegion = () => {};
      return attachment;
    },
  ]),
);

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
assert.ok(data.animations.length + 6 < 128);
assert.equal(base[parser.firstClip - 2], 0);
assert.equal(base[parser.firstClip - 1], data.animations.length);

// Target scale to match Arknights battle chibis (~370–430 skeleton units tall at UNIT.modelScale = 1/320).
// Raw HSR UI_Spine_Avater_1313 is ~2040 units to top of hair (~2568 with halo); 0.18 puts hair at ~367 and halo at ~462.
const SPINE_SCALE = 0.18;

const header = new BinaryInput(bytes);
header.readInt32();
header.readInt32(); // hash
header.readString(); // version
const boundsAt = header.index;
const [bx, by, bw, bh] = [header.readFloat(), header.readFloat(), header.readFloat(), header.readFloat()];
if (header.readBoolean()) {
  header.readFloat(); // editor FPS
  header.readString(); // images path
  header.readString(); // audio path
}
const stringCountAt = header.index;
const stringCount = header.readInt(true);
const stringsAt = header.index;
for (let i = 0; i < stringCount; i++) header.readString();
const stringsEnd = header.index;
assert.equal(stringCount, parser.strings.length);

// Locate root bone scaleX/scaleY (bone index 0 has no parent varint) to scale the entire rig uniformly.
const boneCount = header.readInt(true);
assert.equal(boneCount, data.bones.length);
assert.equal(header.readString(), 'root');
header.readFloat(); // rotation
header.readFloat(); // x
header.readFloat(); // y
const rootScaleAt = header.index;
assert.equal(header.readFloat(), 1); // scaleX
assert.equal(header.readFloat(), 1); // scaleY
assert.equal(
  data.bones.filter((b) => b.transformMode !== 0).length,
  0,
  'Expected all bones to inherit root scale (transformMode === Normal)',
);
for (const anim of data.animations) {
  assert.equal(
    anim.timelines.filter((tl) => tl.boneIndex === 0).length,
    0,
    `Unexpected root bone timeline in ${anim.name}`,
  );
}

// Sample Sunday's standing idle pose at t=0 as the clean base for every authored combat clip.
const idle = new spine.Skeleton(data);
const setup = new spine.Skeleton(data);
const original = data.findAnimation('Move_Stand_Idle');
original.apply(idle, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
idle.updateWorldTransform();

const attachments = new Map(data.defaultSkin.getAttachments().map((entry) => [entry.attachment, entry.name]));
const slots = idle.slots.filter((slot) => slot.attachment !== setup.slots[slot.data.index].attachment);
const zero = uint(0);
const one = uint(1);

const baseSlotTimelines = slots.map((slot) => {
  const ref = slot.attachment ? parser.strings.indexOf(attachments.get(slot.attachment)) + 1 : 0;
  assert.ok(!slot.attachment || ref, `Missing attachment key for ${slot.data.name}`);
  return Buffer.concat([uint(slot.data.index), one, zero, one, floats(0), uint(ref)]);
});

const drawIndices = new Map(idle.drawOrder.map((slot, index) => [slot, index]));
const movedSlots = idle.slots.filter((slot) => drawIndices.get(slot) !== slot.data.index);
const baseDrawOrder = movedSlots.length
  ? Buffer.concat([
      one,
      floats(0),
      uint(movedSlots.length),
      ...movedSlots.flatMap((slot) => [uint(slot.data.index), uint(drawIndices.get(slot) - slot.data.index)]),
    ])
  : zero;

function boneTimeline(type, frames, values) {
  const parts = [uint(type), uint(frames.length), zero];
  for (const [index, time] of frames.entries()) {
    parts.push(floats(time, ...values[index]));
    if (index > 0) parts.push(zero); // linear interpolation
  }
  return Buffer.concat(parts);
}

function buildClip(name, { times, rotations = {}, translations = {}, eventAt = null }) {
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
          rotTrack.map((offset) => [baseAngle + offset]),
        ),
      );
    } else if (baseAngle) {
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
    } else if (baseDx !== 0 || baseDy !== 0) {
      timelines.push(boneTimeline(1, [0], [[baseDx, baseDy]]));
    }

    if (bone.scaleX !== origin.scaleX || bone.scaleY !== origin.scaleY) {
      timelines.push(boneTimeline(4, [0], [[bone.scaleX / origin.scaleX, bone.scaleY / origin.scaleY]]));
    }
    if (timelines.length) {
      bones.push(Buffer.concat([uint(index), uint(timelines.length), ...timelines]));
      boneTimelineCount += timelines.length;
    }
  }

  const hasEvent = eventAt != null;
  const eventSection = hasEvent ? Buffer.concat([one, floats(eventAt), zero, zero, floats(0), zero]) : zero;

  return Buffer.concat([
    string(name),
    uint(slots.length + boneTimelineCount + Number(movedSlots.length > 0) + Number(hasEvent)),
    uint(slots.length),
    ...baseSlotTimelines,
    uint(bones.length),
    ...bones,
    zero,
    zero,
    zero,
    zero, // IK, transform, path, deform
    baseDrawOrder,
    eventSection,
  ]);
}

const authoredClips = [
  // Deploy entrance: gentle step down and welcoming raise of the right hand.
  buildClip('Start', {
    times: [0, 0.16, 0.36, 0.55],
    rotations: {
      '3R arm': [45, 58, 22, 0],
      '3R arm2': [14, 18, 8, 0],
      '3L arm': [-22, -28, -10, 0],
      '3 body': [-4, 2, -1, 0],
      '3 pi': [10, -6, 3, 0],
    },
    translations: {
      bone4: [
        [0, 60],
        [0, 12],
        [0, -4],
        [0, 0],
      ],
    },
  }),
  // Basic Attack: raises right hand smoothly and launches a folded paper doll at t=0.28s.
  buildClip('Attack', {
    times: [0, 0.12, 0.28, 0.42, 0.62],
    rotations: {
      '3R arm': [0, 26, 78, 52, 0],
      '3R arm2': [0, 12, 22, 12, 0],
      '3R arm3': [0, -8, 14, 6, 0],
      '3L arm': [0, -8, -22, -14, 0],
      '3 body': [0, 3, -7, -3, 0],
      '3 s body': [0, 2, -5, -2, 0],
      身体117: [0, 2, -4, -1, 0],
      '3 pi': [0, -6, 12, 6, 0],
    },
    eventAt: 0.28,
  }),
  // Skill_1_Begin: ceremonial benediction lifting both arms toward the heavens.
  buildClip('Skill_1_Begin', {
    times: [0, 0.18, 0.4],
    rotations: {
      '3R arm': [0, 48, 82],
      '3R arm2': [0, 14, 18],
      '3L arm': [0, -44, -76],
      '3L arm2': [0, -12, -16],
      '3 body': [0, 4, 6],
      身体117: [0, 5, 8],
      '3 pi': [0, 12, 18],
    },
    translations: {
      bone4: [
        [0, 0],
        [0, 18],
        [0, 34],
      ],
    },
  }),
  // Skill_1_Loop: serene levitating choir pose while blessing nearby allies (no attacks).
  buildClip('Skill_1_Loop', {
    times: [0, 0.5, 1.0, 1.5, 2.0],
    rotations: {
      '3R arm': [82, 90, 80, 74, 82],
      '3R arm2': [18, 22, 16, 14, 18],
      '3L arm': [-76, -84, -74, -68, -76],
      '3L arm2': [-16, -20, -14, -12, -16],
      '3 body': [6, 8, 5, 4, 6],
      身体117: [8, 10, 7, 6, 8],
      '3 pi': [18, 24, 14, 22, 18],
      '3 pi2': [8, 16, 4, 14, 8],
      '3 pi5': [-8, -16, -4, -14, -8],
    },
    translations: {
      bone4: [
        [0, 34],
        [0, 48],
        [0, 34],
        [0, 24],
        [0, 34],
      ],
    },
  }),
  // Skill_1_End: lowers arms gracefully back to standing idle.
  buildClip('Skill_1_End', {
    times: [0, 0.22, 0.42],
    rotations: {
      '3R arm': [82, 34, 0],
      '3R arm2': [18, 8, 0],
      '3L arm': [-76, -30, 0],
      '3L arm2': [-16, -6, 0],
      '3 body': [6, 2, 0],
      身体117: [8, 3, 0],
      '3 pi': [18, 6, 0],
    },
    translations: {
      bone4: [
        [0, 34],
        [0, 14],
        [0, 0],
      ],
    },
  }),
  // Die: graceful collapse backward.
  buildClip('Die', {
    times: [0, 0.2, 0.55],
    rotations: {
      '3 body': [0, 14, 62],
      '3R arm': [0, 18, 42],
      '3L arm': [0, -16, -38],
      身体117: [0, -8, -20],
      '3 pi': [0, 12, 34],
    },
    translations: {
      bone4: [
        [0, 0],
        [-20, -24],
        [-68, -96],
      ],
    },
  }),
];

const result = Buffer.concat([
  base.subarray(0, boundsAt),
  floats(bx * SPINE_SCALE, by * SPINE_SCALE, bw * SPINE_SCALE, bh * SPINE_SCALE),
  base.subarray(boundsAt + 16, stringCountAt),
  uint(stringCount + 1),
  base.subarray(stringsAt, stringsEnd),
  string('OnAttack'),
  base.subarray(stringsEnd, rootScaleAt),
  floats(SPINE_SCALE, SPINE_SCALE),
  base.subarray(rootScaleAt + 8, parser.firstClip - 2),
  one,
  uint(stringCount + 1),
  zero,
  floats(0),
  zero,
  zero, // One event definition: OnAttack (no audio)
  uint(data.animations.length + authoredClips.length),
  base.subarray(parser.firstClip),
  ...authoredClips,
]);

const built = parseSkel(result);
assert.deepEqual(built.hits.Attack, [0.28]);
for (const clipName of ['Start', 'Attack', 'Skill_1_Begin', 'Skill_1_Loop', 'Skill_1_End', 'Die']) {
  assert.ok(built.animations.includes(clipName), `Missing authored clip: ${clipName}`);
}
assert.ok(
  built.bounds.height >= 380 && built.bounds.height <= 460,
  `Expected scaled header height in [380, 460], got ${built.bounds.height}`,
);

// Verify pose fidelity and scaled dimensions in @pixi-spine/runtime-4.1
const verifyData = new spine.SkeletonBinary(loader).readSkeletonData(new Uint8Array(result));
assert.ok(Math.abs(verifyData.bones[0].scaleX - SPINE_SCALE) < 1e-5);
assert.ok(Math.abs(verifyData.bones[0].scaleY - SPINE_SCALE) < 1e-5);
const verifyIdle = new spine.Skeleton(verifyData);
verifyData.findAnimation('Move_Stand_Idle').apply(verifyIdle, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
verifyIdle.updateWorldTransform();
const pose = new spine.Skeleton(verifyData);
const attack = verifyData.findAnimation('Attack');
attack.apply(pose, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
assert.deepEqual(
  pose.slots.map((s) => s.attachment?.name),
  idle.slots.map((s) => s.attachment?.name),
);
attack.apply(pose, 0, 0.28, false, [], 1, MixBlend.setup, MixDirection.mixIn);
pose.updateWorldTransform();
const castHand = pose.findBone('3R arm3');
const idleHand = verifyIdle.findBone('3R arm3');
assert.ok(
  castHand.worldX > idleHand.worldX + 200 * SPINE_SCALE && castHand.worldY < idleHand.worldY - 250 * SPINE_SCALE,
  `Expected right casting hand to rise forward: idle=(${idleHand.worldX.toFixed(1)},${idleHand.worldY.toFixed(1)}) cast=(${castHand.worldX.toFixed(1)},${castHand.worldY.toFixed(1)})`,
);

// Measure scaled mesh bounding box in Move_Stand_Idle to ensure chibi height matches Arknights scale.
let minY = Infinity;
let maxY = -Infinity;
for (const slot of verifyIdle.slots) {
  const att = slot.attachment;
  if (!att?.worldVerticesLength) continue;
  const verts = new Float32Array(att.worldVerticesLength);
  att.computeWorldVertices(slot, 0, att.worldVerticesLength, verts, 0, 2);
  for (let i = 1; i < verts.length; i += 2) {
    if (verts[i] < minY) minY = verts[i];
    if (verts[i] > maxY) maxY = verts[i];
  }
}
const idleHeight = maxY - minY;
assert.ok(
  idleHeight >= 420 && idleHeight <= 520,
  `Expected scaled idle mesh height (incl. halo) in [420, 520], got ${idleHeight.toFixed(1)}`,
);

writeFileSync(path.join(spineOutDir, 'sunday.skel'), result);
copyFileSync(basePngPath, path.join(spineOutDir, 'sunday.png'));
const atlasText = readFileSync(baseAtlasPath, 'utf8').replace(/^UI_Spine_Avater_1313\.png/m, 'sunday.png');
writeFileSync(path.join(spineOutDir, 'sunday.atlas'), atlasText, 'utf8');

console.log(
  `Built Sunday Spine 4.1 rig (scale=${SPINE_SCALE}, boundsH=${built.bounds.height}, idleH=${idleHeight.toFixed(1)}, ${built.animations.length} clips, Attack hit @ 0.28s) + 2 FX flipbooks.`,
);
