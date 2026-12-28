// Turn the sitting chibi Spine models of the third anniversary set into standing battle models for roster placeholders.
// Usage: node local-art/currency-roster-art/build-stand.mjs <三周年spine dir> [--out dir] [--sit] [roster id…]
//   stand/<roster id>.json says how each character stands (see stand/README.md). --sit ignores it.
// The source rigs use constraints, inherit modes and physics that the Spine 4.1 client runtime treats differently or not
// at all. So every clip is played here on the source rig, and the result is keyed on a flat rig without constraints:
// each bone hangs directly under `body`. Combat motion is added while playing, before the bones are flattened.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAtlas } from '../../tools/assets/atlas.mjs';
import { parseSkel } from '../../tools/assets/skel.mjs';
import { encode41 } from '../hsr-party-spine-4.2/spine42.mjs';
import { SKILL_TIME, add, inCubic, outBack, outBounce, outCubic, round, shake, tween, wave } from './build-spine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const require = createRequire(import.meta.url);
const spine = require('@pixi-spine/runtime-4.1');
const { MixBlend, MixDirection, TransformMode, settings } = require('@pixi-spine/base');
settings.yDown = false;

const SCALE = 0.2; // the sources stand about 2000 units tall, battle rigs about 430
const FPS = 30;
const RAD = Math.PI / 180;

export const loadSpec = (id) => JSON.parse(readFileSync(path.join(HERE, 'stand', `${id}.json`), 'utf8'));
export const standIds = () =>
  readdirSync(path.join(HERE, 'stand'))
    .filter((f) => /^\d{3}\.json$/.test(f))
    .map((f) => f.slice(0, 3))
    .sort();

/** Size in source units of a picture the export gives no size for: some characters only come at the atlas scale of 0.2. */
function pictureUnits(dir, name) {
  const read = (file) => {
    const png = readFileSync(file);
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };
  const full = read(path.join(dir, `${name}.png`));
  return full[0] > 2 * read(path.join(dir, 'images', `${name}.png`))[0] ? full : full.map((v) => v / 0.2);
}

/** Load the source JSON with the 4.1 runtime, idle clip only. */
function load(file) {
  const doc = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const idle = doc.animations.idel;
  const inherits = [];
  for (const [bone, timelines] of Object.entries(idle.bones ?? {}))
    if (timelines.inherit) {
      inherits.push([bone, timelines.inherit]);
      delete timelines.inherit;
    }
  for (const b of doc.bones) b.transform = b.inherit ?? 'normal';
  [...(doc.ik ?? []), ...(doc.transform ?? []), ...(doc.path ?? [])]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .forEach((c, i) => (c.order = i));
  const swinging = new Set((doc.physics ?? []).filter((p) => p.rotate).map((p) => p.bone));
  delete doc.physics;
  delete idle.physics;
  doc.animations = { idel: idle };
  doc.skeleton.spine = '4.1.24';
  const paths = new Map();
  const loader = Object.fromEntries(
    ['Region', 'Mesh', 'BoundingBox', 'Path', 'Point', 'Clipping'].map((kind) => [
      `new${kind}Attachment`,
      (_skin, name, file) => {
        const a = new spine[`${kind}Attachment`](name);
        a.updateRegion = () => {};
        paths.set(a, file ?? name);
        return a;
      },
    ]),
  );
  const data = new spine.SkeletonJson(loader).readSkeletonData(doc);
  const skeleton = new spine.Skeleton(data);
  const clip = data.findAnimation('idel');
  const parent = new Map(doc.bones.map((b) => [b.name, b.parent]));
  const sway = [...swinging].map((name) => {
    let depth = 0;
    for (let p = parent.get(name); p; p = parent.get(p)) if (swinging.has(p)) depth++;
    return { bone: skeleton.findBone(name), depth };
  });
  const sizes = new Map();
  for (const skin of doc.skins)
    for (const list of Object.values(skin.attachments))
      for (const [key, a] of Object.entries(list)) {
        const name = a.path ?? a.name ?? key;
        if (a.width) sizes.set(name, [a.width, a.height]);
        else if (!sizes.has(name) && a.type?.endsWith('mesh') && !a.sequence)
          sizes.set(name, pictureUnits(path.dirname(file), name));
      }
  // Some pictures were cut out of an atlas and still show their neighbours: the mesh outline says what belongs to them.
  const outlines = new Map();
  for (const { attachment: a } of data.defaultSkin.getAttachments())
    if (a instanceof spine.MeshAttachment && !a.sequence && !outlines.has(paths.get(a)))
      outlines.set(paths.get(a), { uvs: [...a.regionUVs], triangles: [...a.triangles] });
  /** Pose the source rig: idle at `time`, plus bone offsets, plus hair and cloth sway. */
  const pose = (time, offsets, swing) => {
    skeleton.setToSetupPose();
    clip.apply(skeleton, -1, time, false, [], 1, MixBlend.setup, MixDirection.mixIn);
    for (const [name, frames] of inherits) {
      const now = frames.filter((f) => (f.time ?? 0) <= time + 1e-6).pop();
      const mode = now?.inherit ?? 'normal';
      skeleton.findBone(name).data.transformMode = TransformMode[mode[0].toUpperCase() + mode.slice(1)];
    }
    for (const { bone, depth } of sway) bone.rotation += swing(depth);
    for (const [name, o] of offsets) {
      const bone = skeleton.findBone(name);
      assert.ok(bone, `unknown bone ${name}`);
      bone.rotation += o.rotation ?? 0;
      bone.x += o.x ?? 0;
      bone.y += o.y ?? 0;
      bone.scaleX *= o.scaleX ?? 1;
      bone.scaleY *= o.scaleY ?? 1;
    }
    skeleton.updateWorldTransform();
  };
  return { doc, skeleton, duration: clip.duration, pose, paths, sizes, outlines };
}

const compose = (m, n) => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[0] * n[4] + m[1] * n[5] + m[4],
  m[2] * n[4] + m[3] * n[5] + m[5],
];
/** Matrix [a, b, c, d, x, y] that turns and scales around a pivot, then moves. */
function around({ pivot = [0, 0], x = 0, y = 0, rotation = 0, scaleX = 1, scaleY = 1 }) {
  const cos = Math.cos(rotation * RAD);
  const sin = Math.sin(rotation * RAD);
  const m = [cos * scaleX, -sin * scaleY, sin * scaleX, cos * scaleY, 0, 0];
  const [px, py] = pivot;
  m[4] = px + x - m[0] * px - m[1] * py;
  m[5] = py + y - m[2] * px - m[3] * py;
  return m;
}
/** Bone values of a world matrix. Angles stay close to `last`, so they never jump by a full turn between keys. */
function decompose([a, b, c, d, x, y], last) {
  const near = (v, to) => v - 360 * Math.round((v - to) / 360);
  const rotation = near(Math.atan2(c, a) / RAD, last?.rotation ?? 0);
  const shearY = near(Math.atan2(d, b) / RAD - 90 - rotation, last?.shearY ?? 0);
  return { rotation, x, y, scaleX: Math.hypot(a, c), scaleY: Math.hypot(b, d), shearY };
}

/** Drop the keys that linear interpolation restores within the tolerance. */
function thin(times, rows, tolerance) {
  const keep = new Set([0, rows.length - 1]);
  const split = (from, to) => {
    let worst = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const u = (times[i] - times[from]) / (times[to] - times[from]);
      for (let k = 0; k < rows[i].length; k++) {
        const error = Math.abs(rows[from][k] + (rows[to][k] - rows[from][k]) * u - rows[i][k]);
        if (error > worst) [worst, at] = [error, i];
      }
    }
    if (at < 0) return;
    keep.add(at);
    split(from, at);
    split(at, to);
  };
  split(0, rows.length - 1);
  const list = [...keep].sort((a, b) => a - b);
  const still = rows.every((row) => row.every((v, k) => Math.abs(v - rows[0][k]) <= tolerance));
  return still ? [0] : list;
}

const BEATS = [0, 0.42, 0.6, 0.75, 1.1]; // wind-up, strike, recoil, rest of the attack
const beats = (values) => tween(values.map((v, i) => [BEATS[i], v]));
const hold = tween([
  [0.1, 0],
  [0.4, 1.15, outCubic],
  [0.567, 1],
  [2.1, 1],
  [SKILL_TIME, 0],
]);
const zero = () => 0;
/** Whole-body, leg and named-bone motion of each clip. Rotation tips backwards, x is forward. Hit frames equal the stickers. */
function clips(spec, idle, height, lying) {
  const { torso, head } = spec.bones ?? {};
  const named = (torsoTrack, headTrack, own = {}) =>
    Object.entries({ ...(torso && { [torso]: torsoTrack }), ...(head && { [head]: headTrack }), ...own });
  const attack = Object.fromEntries(Object.entries(spec.attack ?? {}).map(([b, v]) => [b, beats(v)]));
  const skill = Object.fromEntries(Object.entries(spec.skill ?? {}).map(([b, v]) => [b, (t) => v * hold(t)]));
  const rest = { duration: idle, source: (t) => t, cycles: Math.max(1, Math.round(idle / 2)), bones: [] };
  return {
    Idle: rest,
    AimRange: rest, // keeps attacks from cutting the skill clip; also the pose between heals, so it equals Idle
    Start: {
      duration: 0.833,
      y: tween([
        [0, 320],
        [0.3, 0, inCubic],
      ]),
      squash: add(
        tween([
          [0, -0.05],
          [0.28, -0.05],
          [0.36, 0.11],
          [0.52, -0.02],
          [0.7, 0],
        ]),
      ),
      legs: [
        tween([
          [0, 14],
          [0.3, 0],
        ]),
        tween([
          [0, -14],
          [0.3, 0],
        ]),
      ],
      bones: named(shake(0.3, 0.8, 3, 3), shake(0.3, 0.833, 5, 3)),
    },
    Attack: {
      duration: 1.333,
      hit: 0.6,
      x: tween([
        [0, 0],
        [0.42, -26],
        [0.6, 74, inCubic],
        [0.75, 62],
        [1.1, 0],
      ]),
      y: tween([
        [0.42, 0],
        [0.51, 18, outCubic],
        [0.6, 0, inCubic],
        [0.8, 0],
        [0.95, 9, outCubic],
        [1.1, 0, inCubic],
      ]),
      rotate: beats([0, 6, -9, -6, 0]),
      squash: tween([
        [0, 0],
        [0.42, 0.05],
        [0.53, -0.04],
        [0.62, 0.05],
        [0.85, 0],
      ]),
      // The first leg steps forward, the other one stays behind.
      legs: [beats([0, -5, 24, 18, 0]), beats([0, -4, -16, -12, 0])],
      bones: named(beats([0, 5, -7, -4, 0]), beats([0, -4, 6, 3, 0]), attack),
    },
    Skill: {
      duration: SKILL_TIME,
      hit: 0.567,
      source: (t) => (t / SKILL_TIME) * idle,
      cycles: 2,
      y: tween([
        [0.2, 0],
        [0.4, 80, outCubic],
        [0.567, 0, inCubic],
      ]),
      squash: tween([
        [0, 0],
        [0.2, 0.08],
        [0.36, -0.06],
        [0.52, -0.04],
        [0.6, 0.09],
        [0.9, 0, outBack],
      ]),
      size: tween([
        [0, 1],
        [0.4, 1.08],
        [0.6, 1.1],
        [2.1, 1.08],
        [SKILL_TIME, 1],
      ]),
      legs: [
        tween([
          [0.2, 0],
          [0.38, 16],
          [0.567, 6],
          [2.1, 6],
          [SKILL_TIME, 0],
        ]),
        tween([
          [0.2, 0],
          [0.38, -16],
          [0.567, -6],
          [2.1, -6],
          [SKILL_TIME, 0],
        ]),
      ],
      bones: named(
        (t) => 3 * hold(t) + (t > 0.6 && t < 2.1 ? 1.4 * Math.sin((2 * Math.PI * (t - 0.6)) / 0.75) : 0),
        (t) => -2 * hold(t),
        skill,
      ),
    },
    Die: {
      duration: 1,
      x: tween([
        [0.25, 0],
        [0.65, height * 0.4],
      ]),
      y: tween([
        [0.25, 0],
        [0.65, lying],
      ]),
      rotate: add(
        shake(0, 0.3, 5, 10),
        tween([
          [0.25, 0],
          [1, 82, outBounce],
        ]),
      ),
      legs: [
        tween([
          [0.25, 0],
          [0.6, 16],
          [1, 9],
        ]),
        tween([
          [0.25, 0],
          [0.6, -8],
          [1, -5],
        ]),
      ],
      bones: named(zero, zero),
    },
  };
}

const LEGS = ['legFront', 'legBack'];

/** Returns the 4.1 skeleton document and the pictures its atlas needs. */
export function convert(file, spec, name) {
  const rig = load(file);
  const { skeleton, paths, sizes } = rig;
  const [cx, ground] = [spec.center ?? 0, spec.ground ?? 0];
  const flip = spec.mirror ? -1 : 1;
  const stage = [SCALE * flip, 0, 0, SCALE, -cx * SCALE * flip, -ground * SCALE];
  const place = ([x, y]) => [(x - cx) * SCALE * flip, (y - ground) * SCALE];
  const hidden = new Set(spec.hide ?? []);
  const slotNames = new Set(rig.doc.slots.map((s) => s.name));
  for (const s of [...hidden, ...Object.keys(spec.adjust ?? {})]) assert.ok(slotNames.has(s), `unknown slot ${s}`);
  const base = Object.entries(spec.pose ?? {});

  // Which attachments the idle clip ever shows.
  const seen = new Map();
  const idleTimes = Array.from({ length: Math.round(rig.duration * FPS) + 1 }, (_, i) => i / FPS);
  for (const t of idleTimes) {
    rig.pose(t, base, zero);
    for (const slot of skeleton.slots) {
      const a = slot.attachment;
      if (!a || hidden.has(slot.data.name) || slot.color.a * (a.color?.a ?? 1) < 0.004) continue;
      if (a instanceof spine.PathAttachment || a instanceof spine.BoundingBoxAttachment) continue;
      if (!seen.has(slot.data.index)) seen.set(slot.data.index, new Set());
      seen.get(slot.data.index).add(a);
    }
  }
  // Baked bones: one per used source bone, or one per slot when the slot is adjusted as a whole.
  const baked = new Map();
  const bake = (index, slotName) => {
    const adjust = spec.adjust?.[slotName];
    const source = skeleton.bones[index];
    // The prefix keeps source names apart from the bones added here (`body` exists in some sources).
    const key = `src/${source.data.name}${adjust ? `@${slotName}` : ''}`;
    if (!baked.has(key)) {
      const [bone] = adjust?.leg ? [LEGS[adjust.leg === 'front' ? 0 : 1]] : ['body'];
      baked.set(key, {
        key,
        parent: bone,
        source,
        matrix: compose(stage, adjust ? around(adjust) : [1, 0, 0, 1, 0, 0]),
      });
    }
    return key;
  };
  const regions = new Map();
  const attachments = {};
  const slots = [];
  const influences = [];
  for (const slot of skeleton.slots) {
    const list = seen.get(slot.data.index);
    if (!list) continue;
    const slotName = slot.data.name;
    const out = (attachments[slotName] = {});
    const c = slot.data.color;
    const hex = (color) =>
      [color.r, color.g, color.b, color.a]
        .map((v) =>
          Math.round(v * 255)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
    slots.push({
      name: slotName,
      bone: bake(slot.data.boneData.index, slotName),
      color: hex(c),
      blend: ['normal', 'additive', 'multiply', 'screen'][slot.data.blendMode],
      index: slot.data.index,
    });
    for (const a of list) {
      const picture = paths.get(a);
      const entry = { color: a.color ? hex(a.color) : undefined, path: picture };
      if (a instanceof spine.RegionAttachment) {
        Object.assign(entry, {
          type: 'region',
          x: a.x,
          y: a.y,
          rotation: a.rotation,
          scaleX: a.scaleX,
          scaleY: a.scaleY,
        });
        Object.assign(entry, { width: a.width, height: a.height });
      } else {
        const count = a.worldVerticesLength / 2;
        if (a.bones) {
          entry.vertices = [];
          for (let i = 0, v = 0; i < a.bones.length;) {
            const n = a.bones[i++];
            entry.vertices.push(n);
            for (let k = 0; k < n; k++, v += 3) {
              influences.push([entry.vertices, entry.vertices.length, bake(a.bones[i++], slotName)]);
              entry.vertices.push(0, a.vertices[v], a.vertices[v + 1], a.vertices[v + 2]);
            }
          }
        } else entry.vertices = [...a.vertices];
        if (a instanceof spine.ClippingAttachment) {
          Object.assign(entry, { type: 'clipping', vertexCount: count, endIndex: a.endSlot.index });
        } else {
          assert.ok(a instanceof spine.MeshAttachment, `${slotName} has an unknown attachment`);
          Object.assign(entry, {
            type: 'mesh',
            uvs: [...a.regionUVs],
            triangles: [...a.triangles],
            hull: a.hullLength / 2,
          });
        }
      }
      if (entry.type !== 'clipping') {
        if (!regions.has(picture)) regions.set(picture, { name: picture, file: picture, size: sizes.get(picture) });
        // The texture must cover everything the mesh samples, also where the picture is clear.
        const region = regions.get(picture);
        const uvs = entry.uvs ?? [0, 0, 1, 1];
        const [u, v] = [0, 1].map((k) => uvs.filter((_, i) => i % 2 === k));
        const [l, t, r, b] = region.covers ?? [1, 1, 0, 0];
        region.covers = [Math.min(l, ...u), Math.min(t, ...v), Math.max(r, ...u), Math.max(b, ...v)];
      }
      out[a.name] = entry;
    }
  }
  // A clip region may end at a slot that is gone: end it at the last kept slot before that one.
  for (const [slotName, list] of Object.entries(attachments))
    for (const a of Object.values(list))
      if (a.type === 'clipping') {
        const from = slots.findIndex((s) => s.name === slotName);
        a.end = slots.filter((s, i) => i >= from && s.index <= a.endIndex).pop().name;
      }

  // New pictures: straightened legs and painted pieces.
  const bones = [{ name: 'root' }, { name: 'body', parent: 'root' }];
  LEGS.forEach((leg, i) => {
    const [x, y] = place(spec.hips?.[i] ?? [cx, ground]);
    bones.push({ name: leg, parent: 'body', x, y });
  });
  const inserted = new Map();
  for (const [i, part] of (spec.parts ?? []).entries()) {
    const label = `part-${i}-${part.name ?? part.from ?? 'paint'}`;
    const boneName = part.leg ? LEGS[part.leg === 'front' ? 0 : 1] : 'body';
    const hip = bones.find((b) => b.name === boneName);
    let [x, y, width, height] = [0, 0, 0, 0];
    if (part.paint) {
      const xs = part.paint.map((p) => p[0]);
      const ys = part.paint.map((p) => p[1]);
      const margin = 60;
      const box = [
        Math.min(...xs) - margin,
        Math.min(...ys) - margin,
        Math.max(...xs) + margin,
        Math.max(...ys) + margin,
      ];
      [x, y, width, height] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, box[2] - box[0], box[3] - box[1]];
      const { paint, fill, stroke, width: line, smooth } = part;
      regions.set(label, { name: label, size: [width, height], box, paint, fill, stroke, line, smooth });
    } else {
      const size = sizes.get(part.from);
      assert.ok(size, `unknown picture ${part.from}`);
      [x, y, width, height] = [part.x, part.y, ...size];
      const { clip, erase, tint } = part;
      regions.set(label, {
        name: label,
        file: part.from,
        size,
        outline: rig.outlines.get(part.from),
        clip,
        erase,
        tint,
      });
    }
    const [px, py] = place([x, y]);
    attachments[label] = {
      [label]: {
        path: label,
        x: px - (hip.x ?? 0),
        y: py - (hip.y ?? 0),
        rotation: (part.rotation ?? 0) * flip,
        scaleX: (part.scaleX ?? part.scale ?? 1) * SCALE * flip,
        scaleY: (part.scaleY ?? part.scale ?? 1) * SCALE,
        width,
        height,
      },
    };
    const anchor = part.after ?? part.before;
    assert.ok(slotNames.has(anchor), `part ${i} needs a known slot in after or before, not ${anchor}`);
    const at = rig.doc.slots.findIndex((s) => s.name === anchor) + (part.after ? 0.5 : -0.5);
    if (!inserted.has(at)) inserted.set(at, []);
    inserted.get(at).push({ name: label, bone: boneName, index: at });
  }
  const order = [...slots, ...[...inserted.values()].flat()].sort((a, b) => a.index - b.index);
  for (const b of baked.values()) bones.push({ name: b.key, parent: b.parent });
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));
  for (const [vertices, at, key] of influences) vertices[at] = boneIndex.get(key);

  // Play every clip and key the flat rig.
  // Some exports have far too large bounds, so cap them at the size of a tall figure.
  const height = Math.min(480, (rig.doc.skeleton.height ?? 2000) * SCALE);
  const lying = 0.33 * Math.min(400, (rig.doc.skeleton.width ?? 1500) * SCALE);
  const animations = {};
  for (const [clipName, c] of Object.entries(clips(spec, rig.duration, height, lying))) {
    const times = Array.from({ length: Math.ceil(c.duration * FPS - 1e-6) }, (_, i) => round(i / FPS));
    times.push(round(c.duration));
    const out = { bones: {}, slots: {}, deform: {} };
    const rows = new Map([...baked.keys()].map((key) => [key, []]));
    const looks = new Map(slots.map((s) => [s, []]));
    const shapes = new Map();
    for (const t of times) {
      const swing = (depth) => {
        const amplitude = 1.1 + 0.3 * Math.min(depth, 4);
        const u = t / c.duration;
        const gust = c.hit ? 1 + 2 * Math.sin(Math.PI * u) : 1;
        return amplitude * gust * wave(1 / (c.cycles ?? 1), 1, (-0.55 * depth) / (2 * Math.PI))(u);
      };
      const offsets = c.bones.map(([bone, f]) => [bone, { rotation: f(t) }]);
      rig.pose(Math.min(c.source?.(t) ?? 0, rig.duration), [...base, ...offsets], swing);
      for (const [key, b] of baked) {
        const m = b.source.matrix;
        // pixi stores the matrix as x' = a·x + c·y, y' = b·x + d·y
        const world = compose(b.matrix, [m.a, m.c, m.b, m.d, m.tx, m.ty]);
        const hip = b.parent === 'body' ? null : bones.find((x) => x.name === b.parent);
        if (hip) [world[4], world[5]] = [world[4] - hip.x, world[5] - hip.y];
        const list = rows.get(key);
        list.push(decompose(world, list[list.length - 1] ?? bones[boneIndex.get(key)].last));
      }
      for (const [s, list] of looks) {
        const slot = skeleton.slots[s.index];
        const { r, g, b, a } = slot.color;
        const shown = attachments[s.name][slot.attachment?.name] ? slot.attachment.name : null;
        list.push({ name: shown, color: [r, g, b, a].map((v) => v * 255) });
        for (const a of seen.get(s.index)) {
          if (!a.vertices) continue;
          const key = `${s.name}\n${a.name}`;
          if (!shapes.has(key)) shapes.set(key, []);
          const active = slot.attachment === a && slot.deform.length;
          // The runtime holds absolute vertices for unweighted meshes, the file holds offsets.
          shapes.get(key).push(active ? slot.deform.map((v, i) => (a.bones ? v : v - a.vertices[i])) : null);
        }
      }
    }
    for (const [key, list] of rows) {
      const setup = bones[boneIndex.get(key)];
      if (clipName === 'Idle') Object.assign(setup, list[0], { last: list[0] });
      const timelines = {};
      const channel = (type, tolerance, values, keys) => {
        const data = list.map(values);
        const kept = thin(times, data, tolerance);
        if (kept.length === 1 && data[0].every((v, k) => Math.abs(v - keys[k][1]) <= tolerance)) return;
        timelines[type] = kept.map((i) => ({
          time: times[i],
          ...Object.fromEntries(keys.map(([k], n) => [k, data[i][n]])),
        }));
      };
      const pair = (fallback) => [
        ['x', fallback],
        ['y', fallback],
      ];
      channel('rotate', 0.06, (v) => [v.rotation - setup.rotation], [['value', 0]]);
      channel('translate', 0.1, (v) => [v.x - setup.x, v.y - setup.y], pair(0));
      channel('scale', 0.002, (v) => [v.scaleX / setup.scaleX, v.scaleY / setup.scaleY], pair(1));
      channel('shear', 0.06, (v) => [0, v.shearY - setup.shearY], pair(0));
      if (Object.keys(timelines).length) out.bones[key] = timelines;
    }
    for (const [s, list] of looks) {
      const own = {};
      if (clipName === 'Idle') [s.attachment, s.color] = [list[0].name ?? undefined, toHex(list[0].color)];
      const changes = list
        .map((v, i) => i)
        .filter((i) => (i ? list[i].name !== list[i - 1].name : list[0].name !== (s.attachment ?? null)));
      // A clip that ends on another picture than it starts with must also reset it.
      if (changes.length || attachmentsMoved(list)) {
        own.attachment = [...new Set([0, ...changes])].map((i) => ({ time: times[i], name: list[i].name }));
      }
      const kept = thin(
        times,
        list.map((v) => v.color),
        1,
      );
      if (kept.length > 1 || toHex(list[0].color) !== s.color)
        own.rgba = kept.map((i) => ({ time: times[i], color: toHex(list[i].color) }));
      if (Object.keys(own).length) out.slots[s.name] = own;
    }
    for (const [key, list] of shapes) {
      const size = list.find((v) => v)?.length;
      if (!size) continue;
      const data = list.map((v) => (v ? [...v] : new Array(size).fill(0)));
      const kept = thin(times, data, 1);
      if (kept.length === 1 && data[0].every((v) => Math.abs(v) <= 1)) continue;
      const [slotName, attachment] = key.split('\n');
      (out.deform[slotName] ??= {})[attachment] = kept.map((i) => ({ time: times[i], vertices: data[i] }));
    }
    const own = (type, fallback, values, keys) => {
      const data = times.map(values).map((row) => row.map(round));
      const kept = thin(times, data, fallback ? 0.001 : 0.02);
      if (kept.length === 1 && data[0].every((v) => v === fallback)) return {};
      return {
        [type]: kept.map((i) => ({ time: times[i], ...Object.fromEntries(keys.map((k, n) => [k, data[i][n]])) })),
      };
    };
    const { x = zero, y = zero, rotate = zero, squash = zero, size = () => 1, legs = [zero, zero] } = c;
    const body = {
      ...own('rotate', 0, (t) => [rotate(t)], ['value']),
      ...own('translate', 0, (t) => [x(t), y(t)], ['x', 'y']),
      ...own('scale', 1, (t) => [size(t) * (1 + squash(t)), size(t) / (1 + squash(t))], ['x', 'y']),
    };
    if (Object.keys(body).length) out.bones.body = body;
    LEGS.forEach((leg, i) => {
      const turn = own('rotate', 0, (t) => [legs[i](t)], ['value']);
      if (turn.rotate) out.bones[leg] = turn;
    });
    if (c.hit) out.events = [{ time: c.hit, name: 'OnAttack' }];
    // A clip must have its full length even when its last keys are dropped.
    out.bones.root = {
      rotate: [
        { time: 0, value: 0 },
        { time: times[times.length - 1], value: 0 },
      ],
    };
    animations[clipName] = out;
  }
  for (const b of bones) delete b.last;
  const parts = Object.fromEntries(order.map((s) => [s.name, attachments[s.name]]));
  for (const s of order) if (!s.attachment && s.name.startsWith('part-')) s.attachment = s.name;
  const doc = {
    skeleton: { x: -height / 2, y: 0, width: height, height },
    bones,
    slots: order,
    skins: [{ name: 'default', attachments: parts }],
    events: { OnAttack: {} },
    animations,
  };
  return { doc, regions: [...regions.values()], rig, name };
}
const toHex = (color) => color.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const attachmentsMoved = (list) => list.some((v) => v.name !== list[0].name);

/** Bounds of the resting pose, for the file header. */
function measure(doc) {
  const loader = Object.fromEntries(
    ['Region', 'Mesh', 'Clipping'].map((kind) => [
      `new${kind}Attachment`,
      (_skin, name) => Object.assign(new spine[`${kind}Attachment`](name), { updateRegion() {} }),
    ]),
  );
  const data = new spine.SkeletonBinary(loader).readSkeletonData(new Uint8Array(encode41(doc)));
  const skeleton = new spine.Skeleton(data);
  skeleton.setToSetupPose();
  skeleton.updateWorldTransform();
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const slot of skeleton.slots) {
    if (!(slot.attachment instanceof spine.MeshAttachment)) continue;
    const v = new Float32Array(slot.attachment.worldVerticesLength);
    slot.attachment.computeWorldVertices(slot, 0, v.length, v, 0, 2);
    for (let i = 0; i < v.length; i += 2) {
      box[0] = Math.min(box[0], v[i]);
      box[1] = Math.min(box[1], v[i + 1]);
      box[2] = Math.max(box[2], v[i]);
      box[3] = Math.max(box[3], v[i + 1]);
    }
  }
  const y = Math.min(0, box[1]);
  return { x: box[0], y, width: box[2] - box[0], height: box[3] - y };
}

export function build(sourceDir, id, out, { sit = false } = {}) {
  const full = loadSpec(id);
  const spec = sit ? { source: full.source } : full;
  const dir = path.join(sourceDir, spec.source);
  const { doc, regions, rig } = convert(path.join(dir, `${spec.source}.json`), spec, id);
  Object.assign(doc.skeleton, measure(doc));
  const bytes = encode41(doc);
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(path.join(os.tmpdir(), 'stand-'));
  try {
    const list = path.join(work, 'regions.json');
    writeFileSync(list, JSON.stringify(regions));
    const python = process.env.PYTHON ?? 'python3';
    const run = spawnSync(python, [path.join(HERE, 'pack-stand.py'), dir, list, path.join(out, id)], {
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, run.stderr || String(run.error));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  const atlas = readFileSync(path.join(out, `${id}.atlas`), 'utf8');
  const info = parseSkel(bytes, new Set(parseAtlas(atlas).pages.flatMap((p) => p.regions)));
  assert.deepEqual(info.missingRegions, []);
  assert.deepEqual(info.hits, { Attack: [0.6], Skill: [0.567] });
  writeFileSync(path.join(out, `${id}.skel`), bytes);
  return { bytes: bytes.length, bounds: doc.skeleton, spec, rig, regions, doc, atlas };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const sit = args.includes('--sit');
  const at = args.indexOf('--out');
  const outRoot = path.resolve(
    at < 0 ? path.join(ROOT, 'plugins/currency-roster-test/assets/spine') : args.splice(at, 2)[1],
  );
  const [sourceDir, ...only] = args.filter((a) => a !== '--sit');
  assert.ok(sourceDir, 'usage: build-stand.mjs <三周年spine dir> [--out dir] [--sit] [roster id…]');
  for (const id of only.length ? only : standIds()) {
    const { bytes, bounds, atlas } = build(sourceDir, id, path.join(outRoot, id), { sit });
    console.log(id, `${bytes} bytes`, /size:.*/.exec(atlas)[0], Object.values(bounds).map(Math.round).join(' '));
  }
}
