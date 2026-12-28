// Build the battle rigs of the characters that come from the sr_party Spine 4.2 set.
// Usage: node local-art/hsr-party-spine-4.2/build-media.mjs <sr_party_spine_characters dir> [slug]
// The sources only have idle, win and lose clips. Combat clips are keyed here on top of the idle pose.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAtlas } from '../../tools/assets/atlas.mjs';
import { parseSkel } from '../../tools/assets/skel.mjs';
import { encode41 } from './spine42.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const spine = require('@pixi-spine/runtime-4.1');
const { MixBlend, MixDirection } = require('@pixi-spine/base');
const SCALE = 0.76; // the sources stand about 560 units tall, battle rigs about 430

// Arm tracks: a number list is a rotation offset, a list of pairs is an offset of an IK target.
// mirror: the weapon or free arm is on the left of the source art, so the rig is mirrored to strike forward.
const CHARS = [
  {
    slug: 'sparxie',
    src: 'huohua',
    attack: {
      手b小臂2: [
        [0, 0],
        [30, 60],
        [-60, -210],
        [-40, -120],
        [0, 0],
      ],
      手a臂: [0, 14, -28, -14, 0],
    },
    skill: { 手a臂: -52, 手b小臂2: [170, -120] },
  },
  {
    slug: 'sparkle',
    src: 'huahuo',
    lunge: 150,
    attack: { 手b大臂: [0, 26, -48, -24, 0], 胯R2: [0, -12, 34, 16, 0], 胯L2: [0, -10, 30, 14, 0] },
    skill: { 手b大臂: 34, 手b小臂: 22 },
  },
  {
    slug: 'kafka',
    src: 'kafuka',
    mirror: true,
    lunge: -45,
    attack: { 手a大臂: [0, -34, -66, -54, 0], 手a小臂: [0, 10, -8, 0, 0] },
    skill: { 手a大臂: -58, 手a小臂: -10 },
  },
  {
    slug: 'firefly',
    src: 'liuying',
    lunge: 150,
    attack: { 肩膀R2: [0, -34, 78, 44, 0], 肩膀R3: [0, -10, 22, 10, 0], 手a: [0, 12, -30, -12, 0] },
    skill: { 肩膀R2: 62, 手a: -34 },
  },
  {
    slug: 'blade',
    src: 'ren',
    mirror: true,
    lunge: 130,
    attack: { 手臂a: [0, -118, -8, -4, 0], 手臂a2: [0, -24, 14, 8, 0], 手臂b: [0, 26, -20, -8, 0] },
    skill: { 手臂a: -64, 手臂a2: -12, 手臂b: 28 },
  },
  {
    slug: 'aventurine',
    src: 'shajin',
    lunge: 60,
    attack: { 手b小臂: [0, 46, -30, -14, 0], 手b小臂2: [0, 24, -18, -8, 0] },
    skill: { 手b小臂: 40, 手b小臂2: 22 },
  },
  {
    slug: 'yao-guang',
    src: 'yaoguang',
    mirror: true,
    lunge: 40,
    attack: { 手a大臂: [0, 18, -42, -20, 0], 手b: [0, 10, 30, 14, 0] },
    skill: { 手a大臂: -46, 手a小臂: -14, 手b: 54 },
  },
  {
    slug: 'silver-wolf-lv999',
    src: 'yinlang',
    lunge: -70,
    attack: { 手b_臂: [0, 26, -10, -2, 0], 手b_臂2: [0, 18, -14, -6, 0] },
    skill: { 手b_臂: 26, 手b_臂2: 16 },
  },
];

const clone = (v) => JSON.parse(JSON.stringify(v));
const round = (v) => Math.round(v * 1e4) / 1e4;

/** Scale (and mirror) the direct children of the root: transform constraints that copy the root stay intact. */
function resize(doc, mirror) {
  const root = doc.bones[0].name;
  const fx = mirror ? -SCALE : SCALE;
  const moved = new Set();
  for (const b of doc.bones.slice(1)) {
    const top = b.parent === root;
    if (top) {
      moved.add(b.name);
      b.x = (b.x ?? 0) * fx;
      b.y = (b.y ?? 0) * SCALE;
    }
    // A bone that inherits only translation does not see its parents' scale.
    if (!top && b.inherit !== 'onlyTranslation') continue;
    assert.ok(!top || !b.inherit || b.inherit === 'normal');
    b.scaleX = (b.scaleX ?? 1) * fx;
    b.scaleY = (b.scaleY ?? 1) * SCALE;
    if (mirror) b.rotation = -(b.rotation ?? 0);
  }
  for (const clip of Object.values(doc.animations))
    for (const name of moved)
      for (const [type, frames] of Object.entries(clip.bones?.[name] ?? {})) {
        const factor =
          type === 'translatex' ? [fx] : type === 'translatey' ? [SCALE] : type === 'translate' ? [fx, SCALE] : null;
        if (!factor) {
          assert.ok(type.startsWith('scale') || !mirror || frames.every((f) => !f.value), `${name}.${type}`);
          continue;
        }
        const keys = factor.length === 2 ? ['x', 'y'] : ['value'];
        for (const f of frames) {
          keys.forEach((k, i) => (f[k] = (f[k] ?? 0) * factor[i]));
          if (Array.isArray(f.curve)) f.curve = f.curve.map((v, i) => (i % 2 ? v * factor[Math.floor(i / 4)] : v));
        }
      }
}

const TIMELINES = { rotate: ['value'], translate: ['x', 'y'], scale: ['x', 'y'], shear: ['x', 'y'] };
/** The idle pose at time zero, as constant keys. */
function basePose(clip) {
  const bones = {};
  for (const [name, timelines] of Object.entries(clip.bones)) {
    const out = (bones[name] = {});
    for (const [type, frames] of Object.entries(timelines)) {
      const axis = /^(translate|scale|shear)([xy])$/.exec(type);
      const kind = axis ? axis[1] : type;
      const fallback = kind === 'scale' ? 1 : 0;
      const first = frames[0];
      out[kind] ??= Object.fromEntries(TIMELINES[kind].map((k) => [k, fallback]));
      if (axis) out[kind][axis[2]] = first.value ?? fallback;
      else for (const k of TIMELINES[kind]) out[kind][k] = first[k] ?? fallback;
    }
  }
  return bones;
}
/** One key per animated slot. `pick` returns nothing when the clip starts from the setup attachment (a later blink). */
const slotPose = (doc, clip, pick) =>
  Object.fromEntries(
    Object.entries(clip.slots ?? {}).map(([name, timelines]) => [
      name,
      Object.fromEntries(
        Object.entries(timelines).map(([type, frames]) => {
          const setup = doc.slots.find((s) => s.name === name);
          const rest =
            type === 'attachment' ? { name: setup.attachment ?? null } : { color: setup.color ?? 'ffffffff' };
          const { curve: _curve, time: _time, ...key } = pick(frames) ?? rest;
          return [type, [{ time: 0, ...key }]];
        }),
      ),
    ]),
  );

function swayBones(doc) {
  const names = new Set((doc.physics ?? []).filter((p) => p.rotate).map((p) => p.bone));
  const parent = new Map(doc.bones.map((b) => [b.name, b.parent]));
  return [...names].map((name) => {
    let depth = 0;
    for (let p = parent.get(name); p; p = parent.get(p)) if (names.has(p)) depth++;
    return { name, depth };
  });
}
/** Replace dropped physics with a travelling wave that starts and ends in the same place in every clip. */
function addSway(bones, sway, duration, cycles, gust = 0) {
  const steps = 10 * cycles;
  for (const { name, depth } of sway) {
    const own = (bones[name] ??= {});
    if (own.rotate) continue;
    const amplitude = 1.1 + 0.3 * Math.min(depth, 4);
    own.rotate = Array.from({ length: steps + 1 }, (_, i) => {
      const u = i / steps;
      const envelope = 1 + gust * Math.sin(Math.PI * u);
      const value = amplitude * envelope * Math.sin(2 * Math.PI * cycles * u - 0.55 * depth);
      return { time: round(u * duration), value: round(value) };
    });
  }
}

/** tracks: bone -> { rotate?: number[], translate?: [x, y][] } offsets at `times`. */
function clip(pose, slots, sway, times, tracks, { cycles = 1, gust = 0, event = null } = {}) {
  const bones = {};
  const names = new Set([...Object.keys(pose), ...Object.keys(tracks)]);
  for (const name of names) {
    const base = pose[name] ?? {};
    const track = tracks[name] ?? {};
    const out = (bones[name] = {});
    for (const kind of new Set([...Object.keys(base), ...Object.keys(track)])) {
      const keys = TIMELINES[kind];
      const from = keys.map((k) => base[kind]?.[k] ?? (kind === 'scale' ? 1 : 0));
      const offsets = track[kind] ?? [from.map(() => 0)];
      assert.ok(!track[kind] || offsets.length === times.length, `${name} needs ${times.length} keys`);
      out[kind] = offsets.map((offset, i) => {
        const o = Array.isArray(offset) ? offset : [offset];
        return { time: track[kind] ? times[i] : 0, ...Object.fromEntries(keys.map((k, n) => [k, from[n] + o[n]])) };
      });
    }
  }
  addSway(bones, sway, times[times.length - 1], cycles, gust);
  return { slots, bones, ...(event == null ? {} : { events: [{ time: event, name: 'OnAttack' }] }) };
}

const loader = Object.fromEntries(
  ['Region', 'Mesh', 'BoundingBox', 'Path', 'Point', 'Clipping'].map((kind) => [
    `new${kind}Attachment`,
    (_skin, name) => {
      const attachment = new spine[`${kind}Attachment`](name);
      attachment.updateRegion = () => {};
      return attachment;
    },
  ]),
);
function measure(bytes, name) {
  const data = new spine.SkeletonBinary(loader).readSkeletonData(new Uint8Array(bytes));
  const skeleton = new spine.Skeleton(data);
  skeleton.setToSetupPose();
  data.findAnimation(name).apply(skeleton, -1, 0, false, [], 1, MixBlend.setup, MixDirection.mixIn);
  skeleton.updateWorldTransform();
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const slot of skeleton.slots) {
    const a = slot.attachment;
    if (!(a instanceof spine.MeshAttachment)) continue;
    const v = new Float32Array(a.worldVerticesLength);
    a.computeWorldVertices(slot, 0, v.length, v, 0, 2);
    for (let i = 0; i < v.length; i += 2) {
      // The pixi runtime points y down, the file header points it up.
      box[0] = Math.min(box[0], v[i]);
      box[1] = Math.min(box[1], -v[i + 1]);
      box[2] = Math.max(box[2], v[i]);
      box[3] = Math.max(box[3], -v[i + 1]);
    }
  }
  return { x: box[0], y: box[1], width: box[2] - box[0], height: box[3] - box[1] };
}

export function build(source, cfg) {
  const doc = clone(source);
  resize(doc, cfg.mirror);
  const { animation: idle, lose } = doc.animations;
  const pose = basePose(idle);
  const slots = slotPose(doc, idle, (frames) => (frames[0].time ? null : frames[0]));
  const fallen = { ...slots, ...slotPose(doc, lose, (frames) => frames[frames.length - 1]) };
  const sway = swayBones(doc);
  const lean = cfg.mirror ? 1 : -1; // rotation that tips the figure towards the enemy, inside the mirrored rig
  const forward = cfg.mirror ? -1 : 1;
  const step = (list) => list.map(([x, y]) => [x * forward, y]);
  const track = (v) => (Array.isArray(v[0]) ? { translate: v } : { rotate: v });
  const attack = Object.fromEntries(Object.entries(cfg.attack).map(([bone, v]) => [bone, track(v)]));
  const held = (shape) =>
    Object.fromEntries(
      Object.entries(cfg.skill).map(([bone, v]) => [
        bone,
        track(shape.map((k) => (Array.isArray(v) ? v.map((x) => x * k) : v * k))),
      ]),
    );
  const lunge = cfg.lunge ?? 60;

  const last = Math.max(
    ...Object.values(idle.bones).flatMap((t) => Object.values(t).flatMap((f) => f.map((x) => x.time ?? 0))),
  );
  addSway(idle.bones, sway, last, Math.max(1, Math.round(last / 2)));
  doc.events = { OnAttack: {} };
  doc.animations = {
    Idle: { slots: idle.slots, bones: idle.bones },
    Start: clip(pose, slots, sway, [0, 0.16, 0.26, 0.4, 0.55], {
      核心: {
        translate: [
          [0, 260],
          [0, 0],
          [0, -46],
          [0, 14],
          [0, 0],
        ],
      },
      腹: { rotate: [0, 3, 9, -2, 0].map((v) => v * lean) },
      头部: { rotate: [0, -3, 7, -3, 0].map((v) => v * lean) },
    }),
    Attack: clip(
      pose,
      slots,
      sway,
      [0, 0.13, 0.28, 0.42, 0.62],
      {
        核心: {
          translate: step([
            [0, 0],
            [-0.35 * Math.abs(lunge), -8],
            [lunge, -14],
            [0.5 * lunge, -6],
            [0, 0],
          ]),
        },
        腹: { rotate: [0, -7, 10, 5, 0].map((v) => v * lean) },
        胸: { rotate: [0, -5, 7, 3, 0].map((v) => v * lean) },
        头部: { rotate: [0, 4, -8, -4, 0].map((v) => v * lean) },
        ...attack,
      },
      { gust: 2.2, event: 0.28 },
    ),
    Skill_1_Begin: clip(pose, slots, sway, [0, 0.16, 0.36], {
      核心: {
        translate: [
          [0, 0],
          [0, -34],
          [0, 16],
        ],
      },
      腹: { rotate: [0, 8, -4].map((v) => v * lean) },
      头部: { rotate: [0, 5, -4].map((v) => v * lean) },
      ...held([0, 0.25, 1]),
    }),
    Skill_1_Loop: clip(
      pose,
      slots,
      sway,
      [0, 0.5, 1, 1.5, 2],
      {
        核心: {
          translate: [
            [0, 16],
            [0, 26],
            [0, 16],
            [0, 6],
            [0, 16],
          ],
        },
        腹: { rotate: [-4, -6, -4, -2, -4].map((v) => v * lean) },
        头部: { rotate: [-4, -1, -4, -6, -4].map((v) => v * lean) },
        ...held([1, 1.08, 1, 0.93, 1]),
      },
      { cycles: 2, gust: 0 },
    ),
    Skill_1_End: clip(pose, slots, sway, [0, 0.2, 0.4], {
      核心: {
        translate: [
          [0, 16],
          [0, -10],
          [0, 0],
        ],
      },
      腹: { rotate: [-4, 2, 0].map((v) => v * lean) },
      头部: { rotate: [-4, 2, 0].map((v) => v * lean) },
      ...held([1, 0.35, 0]),
    }),
    Die: clip(pose, fallen, sway, [0, 0.18, 0.5, 0.62, 0.8], {
      all: {
        // The clip rotates the mirrored bone itself, so the fall is not mirrored.
        rotate: [0, 7, 78, 70, 74],
        translate: [
          [0, 0],
          [-6, 6],
          [-40, 26],
          [-40, 32],
          [-40, 26],
        ],
      },
      头部: { rotate: [0, 7, -9, 5, 0].map((v) => v * lean) },
    }),
  };
  delete doc.physics;
  Object.assign(doc.skeleton, measure(encode41(doc), 'Idle'));
  return encode41(doc);
}

export { CHARS };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , sourceDir, only] = process.argv;
  assert.ok(sourceDir, 'usage: build-media.mjs <sr_party_spine_characters dir> [slug]');
  for (const cfg of CHARS) {
    if (only && cfg.slug !== only) continue;
    const stem = `role_${cfg.src}`;
    const dir = path.join(sourceDir, 'role', stem);
    const bytes = build(JSON.parse(readFileSync(path.join(dir, `${stem}.json`), 'utf8')), cfg);
    const atlas = readFileSync(path.join(dir, `${stem}.atlas`), 'utf8').replace(`${stem}.png`, `${cfg.slug}.png`);
    const regions = new Set(parseAtlas(atlas).pages.flatMap((p) => p.regions));
    const info = parseSkel(bytes, regions);
    assert.deepEqual(info.missingRegions, []);
    assert.deepEqual(info.hits, { Attack: [0.28] });
    assert.ok(info.bounds.height > 360 && info.bounds.height < 520, `${cfg.slug}: height ${info.bounds.height}`);
    const out = path.join(ROOT, 'plugins', `hsr-${cfg.slug}`, 'assets/spine', cfg.slug);
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, `${cfg.slug}.skel`), bytes);
    writeFileSync(path.join(out, `${cfg.slug}.atlas`), atlas);
    copyFileSync(path.join(dir, `${stem}.png`), path.join(out, `${cfg.slug}.png`));
    console.log(cfg.slug, `${bytes.length} bytes`, info.bounds, info.durations);
  }
}
