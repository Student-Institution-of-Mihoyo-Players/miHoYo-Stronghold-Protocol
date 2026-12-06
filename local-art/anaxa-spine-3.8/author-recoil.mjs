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
  'anaxa-pistol': { x: 16, y: 10, width: 47, height: 30 },
  'anaxa-muzzle': { x: 49, y: 16, width: 26, height: 25 },
};
for (const [name, region] of Object.entries(props)) {
  rig.slots.push({ name, bone: hand });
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
writeFileSync(output, JSON.stringify(rig));
