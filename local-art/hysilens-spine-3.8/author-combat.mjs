// Build both Spine 3.8 combat clips on the supplied Q-version rig.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node author-combat.mjs <source.json> <authored.json>');
const rig = JSON.parse(readFileSync(input, 'utf8'));
const { idel: idle, ...emotes } = rig.animations;
assert.ok(idle?.bones, 'Missing the supplied idle animation');
const bone = (name) => {
  const part = rig.bones.find((b) => b.name === name);
  assert.ok(part, 'Missing rig bone: ' + name);
  return part;
};

const root = bone('root');
root.x += 2;
root.y += 86.224;
bone('身体29').rotation -= 14;
bone('身体33').rotation += 14;
bone('裙瓣 上').rotation = (bone('裙瓣 上').rotation ?? 0) + 28;
bone('裙瓣 下').rotation += 17;

// In the seated artwork the lining opens out to the right. Tuck it behind
// the hips and tilt the hem down into the hanging skirt panels.
const lining = rig.skins[0].attachments['裙摆底部']['裙摆底部'].vertices;
for (let i = 0; i < lining.length; i += 5) {
  assert.equal(lining[i], 1);
  assert.equal(rig.bones[lining[i + 1]].name, '身体');
  lining[i + 2] = lining[i + 2] * 0.62 - 11;
  lining[i + 3] = lining[i + 3] * 0.7 - 7;
}

// Put both hips under the skirt, with the near leg to screen right all the way down.
// The source's seated leg motion and arm constraints follow the original crossed pose.
const stance = [
  { name: '左大腿', hipShift: 8, hipHeight: 0, angles: [-77, -8, 42] },
  { name: '右大腿', hipShift: -32, hipHeight: -6.174, angles: [-99, -7, 52] },
];
for (const leg of stance) {
  const hip = bone(leg.name);
  // Carry the upper edge of the seated thigh with the femur. Leaving those
  // vertices pinned to the pelvis twists the stocking into a triangular fold.
  const thigh = bone(leg.name + '2');
  const mesh = rig.skins[0].attachments[leg.name][leg.name];
  const angle = (thigh.rotation * Math.PI) / 180;
  for (let i = 0; i < mesh.vertices.length;) {
    const count = mesh.vertices[i++];
    for (let n = 0; n < count; n++, i += 4) {
      if (rig.bones[mesh.vertices[i]] !== hip) continue;
      const x = mesh.vertices[i + 1] - thigh.x;
      const y = mesh.vertices[i + 2] - thigh.y;
      mesh.vertices[i] = rig.bones.indexOf(thigh);
      mesh.vertices[i + 1] = x * Math.cos(angle) + y * Math.sin(angle);
      mesh.vertices[i + 2] = y * Math.cos(angle) - x * Math.sin(angle);
    }
  }
  hip.x += leg.hipShift;
  hip.y += leg.hipHeight;
  for (const [i, angle] of leg.angles.entries()) {
    const joint = bone(leg.name + (i + 2));
    joint.rotation = angle;
    delete idle.bones[joint.name];
  }
}
delete idle.ik;

rig.skeleton = { hash: 'hysilens-combat', spine: '3.8.99', x: -176, y: 0, width: 382, height: 420 };
const anchor = (name, x, y) => {
  rig.bones.push({ name, parent: 'root', x: x - root.x, y: y - root.y });
};
anchor('slash-anchor', 88, 112);
anchor('wave-anchor', 90, 167);

const attachments = rig.skins[0].attachments;
function prop(name, boneName, art, options = {}) {
  const slot = { name, bone: bone(boneName).name };
  if (options.visible) slot.attachment = name;
  if (options.add) slot.blend = 'additive';
  const index = rig.slots.findIndex((s) => s.name === options.before);
  rig.slots.splice(index === -1 ? rig.slots.length : index, 0, slot);
  attachments[name] = { [name]: art };
}

// Continue the patterned front panel from the belt down over the near thigh.
prop(
  'front-skirt-inner',
  '身体',
  { x: -4, y: -41, rotation: 74, width: 104, height: 95 },
  {
    visible: true,
    before: '腰部装饰',
  },
);
prop(
  'front-skirt',
  '身体',
  { x: 8, y: -43, rotation: 48, width: 86, height: 115 },
  {
    visible: true,
    before: '腰部装饰',
  },
);
rig.bones.push({ name: 'sword-grip', parent: '身体16' });
rig.bones.push({ name: 'bow-grip', parent: '身体10', transform: 'onlyTranslation', rotation: 116 });
prop('bow', 'bow-grip', { x: 34, width: 102, height: 10 }, { before: '00_R_正常_手' });
prop(
  'sword',
  'sword-grip',
  { x: 19, y: 41, rotation: 65, width: 116, height: 29 },
  {
    visible: true,
    before: '00_R_正常_手',
  },
);
prop('slash', 'slash-anchor', { width: 131, height: 112 }, { add: true, before: 'sword' });
prop('wave', 'wave-anchor', { width: 113, height: 81 }, { add: true, before: 'sword' });

const time = (frame) => frame / 30;
const ease = { curve: 0.33, c2: 0, c3: 0.67, c4: 1 };
const key = (frame, fields) => ({ time: time(frame), ...fields });
const timeline = (frames, values, fields) =>
  frames.map((frame, i) =>
    key(frame, {
      ...fields(values[i]),
      ...(i < frames.length - 1 ? ease : {}),
    }),
  );

function openingPose() {
  const pose = {};
  for (const [name, timelines] of Object.entries(idle.bones)) {
    pose[name] = Object.fromEntries(
      Object.entries(timelines)
        .filter(([, [first]]) => (first.time ?? 0) === 0)
        .map(([kind, [first]]) => {
          const { curve, c2, c3, c4, ...fields } = first;
          return [kind, [fields]];
        }),
    );
  }
  return pose;
}

function gesture(frames, angles) {
  const bones = openingPose();
  for (const [name, offsets] of Object.entries(angles)) {
    bone(name);
    const base = bones[name]?.rotate?.[0]?.angle ?? 0;
    (bones[name] ??= {}).rotate = timeline(frames, offsets, (angle) => ({ angle: base + angle }));
  }
  return bones;
}

const show = (...keys) => ({ attachment: keys.map(([frame, name]) => key(frame, { name })) });

const radians = (deg) => (deg * Math.PI) / 180;
const degrees = (rad) => (rad * 180) / Math.PI;

function samplePath(frames, points) {
  const samples = [points[0]];
  for (let i = 1; i < frames.length; i++) {
    const count = frames[i] - frames[i - 1];
    for (let frame = 1; frame <= count; frame++) {
      const t = frame / count;
      const f = t * t * (3 - 2 * t);
      samples.push(points[i - 1].map((start, axis) => start + f * (points[i][axis] - start)));
    }
  }
  return samples;
}

// Solve the authored step against ankle positions on the ground. The rear boot
// stays planted as the hips shift. Sample both paths on every authored frame
// so interpolating joint angles over a long gap cannot slide the rear foot.
function stepLeg(leg, shifts, steps, bones) {
  const joints = leg.angles.map((_, i) => bone(leg.name + (i + 2)));
  const [thigh, shin] = joints;
  const [thighAngle, kneeAngle, bootAngle] = leg.angles;
  const a = shin.x;
  const b = joints[2].x;
  const baseX = a * Math.cos(radians(thighAngle)) + b * Math.cos(radians(thighAngle + kneeAngle));
  const baseY = a * Math.sin(radians(thighAngle)) + b * Math.sin(radians(thighAngle + kneeAngle));
  const poses = steps.map(([x, y], i) => {
    if (x === 0 && y === 0 && shifts[i].every((v) => v === 0)) return leg.angles;
    const dx = baseX + x - shifts[i][0];
    const dy = baseY + y - shifts[i][1];
    const cosKnee = (dx * dx + dy * dy - a * a - b * b) / (2 * a * b);
    assert.ok(cosKnee <= 1.001, `Unreachable planted pose for ${thigh.name} at frame ${i}`);
    const knee = -Math.acos(Math.min(1, cosKnee));
    const top = Math.atan2(dy, dx) - Math.atan2(b * Math.sin(knee), a + b * cosKnee);
    return [degrees(top), degrees(knee), thighAngle + kneeAngle + bootAngle - degrees(top + knee)];
  });
  for (const [i, joint] of joints.entries()) {
    bones[joint.name] = { rotate: poses.map((pose, frame) => key(frame, { angle: pose[i] - leg.angles[i] })) };
  }
}

const strike = 8;
const attackFrames = [0, 3, 6, strike, 11, 16, 22];
const attackShift = samplePath(attackFrames, [
  [0, 0],
  [-3, -2],
  [-5, -4],
  [12, -6],
  [16, -7],
  [8, -4],
  [0, 0],
]);
const leadStep = samplePath(attackFrames, [
  [0, 0],
  [0, 0],
  [12, 9],
  [26, 0],
  [26, 0],
  [12, 7],
  [0, 0],
]);
const attack = {
  bones: gesture(attackFrames, {
    身体29: [0, 8, 12, -13, -18, -7, 0],
    身体30: [0, 7, 16, 8, -7, -5, 0],
    身体13: [0, 11, 22, 40, 34, 15, 0],
    身体15: [0, 12, 21, -15, -26, -13, 0],
    身体16: [0, 44, 89, -24, -39, -4, 0],
    身体31: [0, -9, -19, 14, 18, 7, 0],
    身体9: [0, 2, 9, -7, -13, -5, 0],
    身体33: [0, -5, -7, 9, 13, 4, 0],
    身体22: [0, -8, -12, 9, 19, 6, 0],
  }),
  slots: {
    sword: show([0, 'sword']),
    slash: show([0, null], [strike, 'slash'], [12, null]),
  },
  events: [key(strike, { name: 'OnAttack' })],
};
attack.bones.root = { translate: attackShift.map(([x, y], frame) => key(frame, { x, y })) };
stepLeg(stance[0], attackShift, leadStep, attack.bones);
stepLeg(
  stance[1],
  attackShift,
  attackShift.map(() => [0, 0]),
  attack.bones,
);
attack.bones['slash-anchor'] = {
  scale: timeline(
    [strike, 12],
    [
      [0.72, 0.76],
      [1.15, 1.05],
    ],
    ([x, y]) => ({ x, y }),
  ),
};

const skillFrames = [0, 6, 11, 20, 28, 34, 39];
const skill = {
  bones: gesture(skillFrames, {
    身体29: [0, -2, -2, -2, -2, -2, 0],
    身体33: [0, 3, 7, 5, 7, 2, 0],
    身体4: [0, -5, -9, -6, -9, -2, 0],
    身体22: [0, -2, 5, -6, 5, -2, 0],
    身体7: [0, -27, -3, -27, -3, -27, 0],
    身体9: [0, 57, 117, 57, 117, 57, 0],
    身体10: [0, -15, -31, -28, -31, -10, 0],
    身体30: [0, 2, 2, 2, 2, 2, 0],
    身体13: [0, 87, 87, 87, 87, 87, 0],
    身体15: [0, 165, 165, 165, 165, 165, 0],
    身体16: [0, -96, -96, -96, -96, -96, 0],
    // Hold the hilt on screen right and lay the blade across the opposite shoulder.
    'sword-grip': [0, 60, 60, 60, 60, 60, 0],
  }),
  slots: {
    sword: show([0, 'sword']),
    bow: show([0, null], [5, 'bow'], [36, null]),
    wave: show([0, null], [12, 'wave'], [17, null], [20, 'wave'], [24, null], [27, 'wave'], [32, null]),
  },
};
// Reuse the rig's relaxed closed-eye expression. Hold all of its facial
// deforms through the bow strokes, then ease back into the neutral face.
const closedEyes = emotes.emoji_3.deform.default;
skill.deform = {
  default: Object.fromEntries(
    Object.entries(closedEyes).map(([slot, meshes]) => [
      slot,
      Object.fromEntries(
        Object.entries(meshes).map(([name, [frame]]) => {
          const { offset, vertices } = frame;
          assert.ok(vertices?.length, `Missing the closed-eye mesh for ${slot}`);
          return [name, [key(2, {}), key(6, { offset, vertices }), key(34, { offset, vertices }), key(38, {})]];
        }),
      ),
    ]),
  ),
};
skill.bones['wave-anchor'] = {
  scale: timeline(
    [12, 16, 20, 23, 27, 31],
    [
      [0.48, 0.64],
      [1.05, 1.05],
      [0.55, 0.64],
      [1.04, 1],
      [0.57, 0.67],
      [1.22, 1.15],
    ],
    ([x, y]) => ({ x, y }),
  ),
};

// Relax the free arm alongside the skirt and carry the sword clear of the
// waist. Blend from this guard into the authored strike and violin gestures.
for (const [name, offset] of Object.entries({ 身体7: -62, 身体9: -15, 身体13: -14, 身体16: 12 })) {
  const track = ((idle.bones[name] ??= {}).rotate ??= [{}]);
  for (const frame of track) frame.angle = (frame.angle ?? 0) + offset;
  for (const [clip, frames] of [
    [attack, attackFrames],
    [skill, skillFrames],
  ]) {
    const joint = (clip.bones[name] ??= {});
    const base = joint.rotate?.[0]?.angle ?? 0;
    if (joint.rotate?.length !== frames.length) joint.rotate = timeline(frames, frames, () => ({ angle: base }));
    joint.rotate[0].angle += offset;
    joint.rotate.at(-1).angle += offset;
  }
}

rig.events = { ...rig.events, OnAttack: {} };
rig.animations = { Idle: idle, ...emotes, Attack: attack, Skill: skill };
writeFileSync(output, JSON.stringify(rig) + '\n');
