// Build the seated recoil clip on the user's existing Spine 3.8 conversion.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node author-recoil.mjs <source.json> <authored.json>');
const rig = JSON.parse(readFileSync(input, 'utf8'));
const { idel, ...emotes } = rig.animations;
assert.ok(idel?.bones && rig.bones.some(({ name }) => name === 'ZS1'));
rig.skeleton.spine = '3.8.99';

const hand = 'ZS1';
const props = {
  'anaxa-pistol': { x: 26, y: 7, width: 78, height: 26 },
  'anaxa-muzzle': { x: 76, y: 11, width: 26, height: 25 },
};
for (const [name, region] of Object.entries(props)) {
  const slot = { name, bone: hand };
  if (name === 'anaxa-pistol')
    rig.slots.splice(
      rig.slots.findIndex((s) => s.bone === hand),
      0,
      slot,
    );
  else rig.slots.push(slot);
  rig.skins[0].attachments[name] = { [name]: region };
}

// Frame 6 fires, then the shoulder, elbow and wrist kick upward over the next two frames.
// All angles are offsets in degrees from frame zero of the seated idle. Feet stay planted.
const frames = [0, 2, 5, 6, 8, 10, 14, 18, 22];
const release = 6;
const time = (frame) => frame / 30;
const angles = {
  'ZS-DB': [0, 5, 24, 25, 52, 44, 25, 9, 0],
  'ZS-XB': [0, -21, -118, -119, -109, -110, -93, -31, 0],
  ZS1: [0, -11, -17, -18, -4, -10, -12, -9, 0],
  bone3: [0, -0.8, -2, -1.5, 4.5, 3, 1, -0.4, 0],
  bone4: [0, 0, 3, 3, 5, 3.5, 0, -1, 0],
  'YS-DB': [0, -1, -3, -3, 4, 3, 2, 0, 0],
  'YS-XB': [0, 0, -3, -3, -8, -6, -2, 0, 0],
};
const bones = {};
for (const [name, offsets] of Object.entries(angles)) {
  assert.ok(
    rig.bones.some((bone) => bone.name === name),
    `Missing recoil bone ${name}`,
  );
  const idleAngle = idel.bones[name]?.rotate?.[0]?.angle ?? 0;
  bones[name] = {
    rotate: frames.map((frame, i) => ({
      time: time(frame),
      angle: idleAngle + offsets[i],
      ...(frame !== release && frame !== frames.at(-1) ? { curve: 0.33, c2: 0, c3: 0.67, c4: 1 } : {}),
    })),
  };
}
rig.events = { ...rig.events, OnAttack: {} };
rig.animations = {
  Idle: idel,
  ...emotes,
  Attack: {
    bones,
    slots: {
      'anaxa-pistol': {
        attachment: [{ name: null }, { time: time(2), name: 'anaxa-pistol' }, { time: time(18), name: null }],
      },
      'anaxa-muzzle': {
        attachment: [{ name: null }, { time: time(release), name: 'anaxa-muzzle' }, { time: time(7), name: null }],
      },
    },
    events: [{ time: time(release), name: 'OnAttack' }],
  },
};
// The instant skill needs an independent one-shot role even when skillEnd fires on the same tick.
const skill = structuredClone(rig.animations.Attack);
// Draw back, steady the barrel, then extend the wrist into the shot.
const fire = 13;
for (const [name, track] of Object.entries(skill.bones)) {
  const [start, lift, aim, shot, ...tail] = track.rotate;
  const pull = { 'ZS-DB': -12, 'ZS-XB': 23, ZS1: 3, bone3: -3, bone4: -2, 'YS-DB': -2, 'YS-XB': 3 }[name];
  track.rotate = [
    start,
    lift,
    { ...aim, time: time(6), angle: aim.angle + pull * 0.6 },
    { ...aim, time: time(10), angle: aim.angle + pull },
    { ...shot, time: time(fire) },
    ...tail.map((k) => ({ ...k, time: k.time + time(fire - release) })),
  ];
}
skill.events[0].time = time(fire);
skill.slots['anaxa-pistol'].attachment[2].time = time(25);
skill.slots['anaxa-muzzle'].attachment[1].time = time(fire);
skill.slots['anaxa-muzzle'].attachment[2].time = time(fire + 3);

// Animate the light relative to the wrist so recoil and mirroring carry the effects.
function light(name, path, x, y, size, begin, end, keys) {
  rig.bones.push({ name, parent: hand, x, y });
  rig.slots.push({ name, bone: name });
  rig.skins[0].attachments[name] = { [name]: { path, width: size, height: size } };
  skill.slots[name] = { attachment: [{ name: null }, { time: time(begin), name }, { time: time(end), name: null }] };
  skill.bones[name] = {
    scale: keys.map(([f, s]) => ({ time: time(f), x: s, y: s })),
    translate: keys.map(([f, , dx, dy]) => ({ time: time(f), x: dx, y: dy })),
    rotate: keys.map(([f, , , , angle]) => ({ time: time(f), angle })),
  };
}
light('anaxa-focus', 'anaxa-ring', 27, 10, 36, 5, 15, [
  [5, 1.25, 0, 0, 0],
  [10, 0.85, 0, 0, 48],
  [13, 0.45, 0, 0, 96],
  [15, 0.01, 0, 0, 120],
]);
light('anaxa-core', 'anaxa-star', 27, 10, 18, 5, 14, [
  [5, 0.05, 0, 0, 0],
  [10, 0.8, 0, 0, 25],
  [12, 1.15, 0, 0, 45],
  [14, 0.01, 37, 0, 90],
]);
light('anaxa-flare', 'anaxa-star', 67, 11, 43, 13, 18, [
  [13, 1, 0, 0, 0],
  [15, 0.65, 1, 0, 30],
  [18, 0.01, 3, 0, 50],
]);
for (const [i, dx, dy] of [
  [0, 16, 19],
  [1, 23, -13],
  [2, -4, 24],
]) {
  light('anaxa-spark-' + i, 'anaxa-star', 66, 11, 10, 13, 19, [
    [13, 0.3, 0, 0, 0],
    [15, 1, dx * 0.65, dy * 0.65, 30],
    [19, 0.01, dx, dy, 70],
  ]);
}
rig.animations.Skill_1 = skill;
writeFileSync(output, JSON.stringify(rig));
