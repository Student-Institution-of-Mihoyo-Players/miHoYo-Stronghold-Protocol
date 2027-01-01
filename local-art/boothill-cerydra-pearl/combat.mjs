import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { encode41 } from '../hsr-party-spine-4.2/spine42.mjs';
const require = createRequire(import.meta.url);
const spine = require('@pixi-spine/runtime-4.1');
// Authoring dependency only. Use a local install or the shared art workspace.
const { createCanvas, loadImage } = require(
  require.resolve('@napi-rs/canvas', { paths: [process.cwd(), '../local-art/natasha-fire'] }),
);

function armRig(doc) {
  const loader = Object.fromEntries(
    ['Region', 'Mesh', 'Clipping'].map((kind) => [
      'new' + kind + 'Attachment',
      (_, name) => Object.assign(new spine[kind + 'Attachment'](name), { updateRegion() {} }),
    ]),
  );
  const skeleton = new spine.Skeleton(new spine.SkeletonBinary(loader).readSkeletonData(new Uint8Array(encode41(doc))));
  skeleton.setToSetupPose();
  skeleton.updateWorldTransform();
  // A single rigid transform per arm segment prevents the source IK targets pulling
  // the weighted sleeve away from the glove. Keep original weights for other clips.
  return function segment(name, parent, start, end, parts) {
    const [x, y] = end;
    doc.bones.push({ name, parent, x: x - start[0], y: y - start[1] });
    for (const part of parts) {
      const original = skeleton.findSlot(part),
        a = original.attachment;
      const points = new Float32Array(a.worldVerticesLength);
      a.computeWorldVertices(original, 0, points.length, points, 0, 2);
      const key = name + '-' + part;
      const slot = doc.slots.find((s) => s.name === part);
      const mesh = doc.skins[0].attachments[part][slot.attachment];
      doc.slots.splice(doc.slots.indexOf(slot) + 1, 0, { name: key, bone: name });
      doc.skins[0].attachments[key] = {
        [key]: { ...mesh, path: mesh.path ?? part, vertices: Array.from(points, (v, i) => v - (i % 2 ? y : x)) },
      };
      for (const clip of [doc.animations.Attack, doc.animations.Skill]) {
        clip.slots[part] = { attachment: [{ time: 0, name: null }] };
        clip.slots[key] = { attachment: [{ time: 0, name: key }] };
      }
    }
  };
}
function pose(clip, joints, keys) {
  // The artist's angles are absolute offsets. Convert them to local joint rotations.
  joints.forEach((joint, i) => {
    clip.bones[joint] = { rotate: keys.map((row) => ({ time: row[0], value: row[i + 1] - (i ? row[i] : 0) })) };
  });
}
function show(clip, name, windows, reverse = false) {
  const on = reverse ? null : name,
    off = reverse ? name : null;
  clip.slots[name] = {
    attachment: [
      { time: 0, name: off },
      ...windows.flatMap(([a, b]) => [
        { time: a, name: on },
        { time: b, name: off },
      ]),
    ],
  };
}
async function sheet(dir, slug, extras) {
  const texture = await loadImage(readFileSync(dir + '/' + slug + '.png'));
  const w = texture.width,
    h = texture.height;
  const canvas = createCanvas(w, h + 240),
    ctx = canvas.getContext('2d');
  ctx.drawImage(texture, 0, 0);
  let atlas =
    readFileSync(dir + '/' + slug + '.atlas', 'utf8')
      .trimEnd()
      .replace(/size:.*/, 'size:' + w + ',' + canvas.height) + '\n';
  let x = 3;
  for (const [name, img] of extras) {
    if (x + img.width > w) throw Error('atlas overflow');
    ctx.drawImage(img, x, h + 3);
    atlas += name + '\nbounds:' + x + ',' + (h + 3) + ',' + img.width + ',' + img.height + '\n';
    x += img.width + 5;
  }
  return { atlas, png: canvas.toBuffer('image/png') };
}
function sprite(doc, name, bone, x, y, width, height, rotation = 0) {
  doc.slots.push({ name, bone });
  doc.skins[0].attachments[name] = { [name]: { type: 'region', path: name, x, y, width, height, rotation } };
}
function vector(w, h, body) {
  return loadImage(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        w +
        '" height="' +
        h +
        '" viewBox="0 0 ' +
        w +
        ' ' +
        h +
        '">' +
        body +
        '</svg>',
    ),
  );
}
async function quickdraw(doc, segment, images) {
  segment('shoulder', 'body', [0, 0], [-72, 160], ['右大臂', '右大臂衣袖']);
  segment('elbow', 'shoulder', [-72, 160], [-78, 117], ['右小臂']);
  segment('wrist', 'elbow', [-78, 117], [-46, 105], ['右手']);
  const parts = [];
  for (const [key, file] of [
    ['revolver', 'J玩手枪枪'],
    ['grip', 'M拿枪指右手'],
    ['draw', 'L掏枪右手'],
  ]) {
    parts.push([key, await loadImage(readFileSync(images + '/' + file + '.png'))]);
  }
  parts.push([
    'flare',
    await vector(
      188,
      116,
      '<path fill="#ff9a27" d="M0 58L43 49 19 9 65 42 102 19 86 47 185 58 91 69 122 101 62 75 23 108 37 66Z"/><path fill="#fff9cf" d="M0 58L51 53 37 33 66 52 145 58 69 64 48 85 53 65Z"/>',
    ),
  ]);
  parts.push([
    'sight',
    await vector(
      108,
      108,
      '<g fill="none" stroke="#ffc05b" stroke-width="4"><circle cx="54" cy="54" r="35"/><path d="M54 0V34 M54 74V108 M0 54H34 M74 54H108"/></g><path fill="#fff3bf" d="M54 43L61 54 54 65 47 54Z"/>',
    ),
  ]);
  sprite(doc, 'sight', 'body', 137, 176, 76, 76);
  sprite(doc, 'revolver', 'wrist', 36, 10, 102, 52, -4);
  sprite(doc, 'grip', 'wrist', -1, 0, 30, 25);
  sprite(doc, 'draw', 'wrist', -1, 0, 30, 24);
  sprite(doc, 'flare', 'wrist', 118, 24, 72, 44);
  for (const [k, clip] of Object.entries({ Attack: doc.animations.Attack, Skill: doc.animations.Skill })) {
    const skill = k === 'Skill',
      back = skill ? 1.89 : 0.97;
    const shot = skill ? 0.567 : 0.6;
    pose(
      clip,
      ['shoulder', 'elbow', 'wrist'],
      [
        [0, 0, 0, 0],
        [0.09, -10, 1, -16],
        [0.17, -8, 19, -31],
        [0.27, 13, 63, -28],
        [0.38, 54, 66, skill ? 37 : 19],
        [0.49, 83, 31, 2],
        [shot, 94, 22, 0],
        [shot + 0.063, 83, 40, 26],
        [shot + 0.15, 88, 28, 5],
        [shot + 0.23, 92, 23, 0],
        ...(skill
          ? [
              [1.05, 95, 23, 0],
              [1.4, 92, 22, 0],
              [1.63, 84, 35, 18],
            ]
          : []),
        [back, 80, 31, 4],
        [back + 0.12, 37, 55, 30],
        [back + 0.22, 0, 30, -33],
        [back + 0.28, -7, 9, -27],
        [back + 0.36, 0, 0, 0],
      ],
    );
    const window = [[0.17, back + 0.25]];
    show(clip, '枪1', window, true);
    show(clip, 'wrist-右手', [[0.09, back + 0.3]], true);
    show(clip, 'draw', [
      [0.09, 0.17],
      [back + 0.25, back + 0.3],
    ]);
    for (const item of ['revolver', 'grip']) show(clip, item, window);
    if (skill) show(clip, 'sight', [[0.38, 1.53]]);
    show(clip, 'flare', [[shot, shot + 0.08]]);
  }
  return parts;
}
// Rotate the existing weighted meshes as a group. Some source bones also drive
// the torso, so copy only their transforms, never the slots or the artwork.
function bindArm(doc, joint, parent, origin, pivot, parts) {
  const [x, y] = pivot,
    remap = new Map();
  doc.bones.push({ name: joint, parent, x: x - origin[0], y: y - origin[1] });
  for (const part of parts) {
    const slot = doc.slots.find((s) => s.name === part);
    const mesh = doc.skins[0].attachments[part][slot.attachment];
    const v = mesh.vertices;
    if (v.length === mesh.uvs.length) throw Error('Expected weighted arm: ' + part);
    for (let i = 0; i < v.length;) {
      let count = v[i++];
      while (count--) {
        const index = v[i];
        if (!remap.has(index)) {
          const bone = doc.bones[index],
            name = joint + '/' + bone.name;
          if (bone.parent !== 'body') throw Error('Expected baked transform: ' + bone.name);
          remap.set(index, doc.bones.length);
          doc.bones.push({ ...bone, name, parent: joint, x: bone.x - x, y: bone.y - y });
          for (const [key, clip] of Object.entries(doc.animations)) {
            if (key === 'Attack' || key === 'Skill') continue;
            if (clip.bones[bone.name]) clip.bones[name] = clip.bones[bone.name];
          }
        }
        v[i] = remap.get(index);
        i += 4;
      }
    }
  }
}
function gesture(clip, side, keys) {
  const wrist = side + 'Wrist';
  // Preserve angular velocity between keys and ease to a stop only at reversals.
  function tangent(i, axis) {
    if (!i || i === keys.length - 1) return 0;
    const a = keys[i - 1],
      b = keys[i],
      c = keys[i + 1];
    const incoming = (b[axis] - a[axis]) / (b[0] - a[0]);
    const outgoing = (c[axis] - b[axis]) / (c[0] - b[0]);
    return incoming * outgoing > 0 ? (2 * incoming * outgoing) / (incoming + outgoing) : 0;
  }
  const frames = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i],
      b = keys[i + 1],
      n = Math.ceil((b[0] - a[0]) * 30);
    for (let j = 0; j < n; j++) {
      const u = j / n,
        t = u * u * (3 - 2 * u);
      frames.push(
        a.map((v, k) => {
          if (!k) return v + (b[0] - v) * u;
          const slope = (1 - u) * tangent(i, k) - u * tangent(i + 1, k);
          return v + (b[k] - v) * t + (b[0] - a[0]) * u * (1 - u) * slope;
        }),
      );
    }
  }
  frames.push(keys.at(-1));
  pose(clip, [side + 'Shoulder', side + 'Elbow', wrist], frames);
}
function commandHands(attack, skill) {
  // In this front-facing export R is screen-right, Cerydra's anatomical left.
  const leftArm = 'R',
    rightArm = 'L';
  gesture(attack, leftArm, [
    [0, 0, 0, 0],
    [0.11, -13, 16, 3],
    [0.23, 2, 65, 40],
    [0.36, 34, 126, 119],
    [0.43, 48, 148, 144],
    [0.55, 43, 106, 114],
    [0.6, 36, 88, 95],
    [0.69, 37, 92, 90],
    [0.81, 36, 95, 98],
    [0.99, 18, 66, 83],
    [1.15, -3, 24, 30],
    [1.29, 0, 0, 0],
  ]);
  gesture(attack, rightArm, [
    [0, 0, 0, 0],
    [0.31, 4, 6, 4],
    [0.62, -7, -4, -6],
    [0.86, -5, -3, -4],
    [1.24, 0, 0, 0],
  ]);
  gesture(skill, leftArm, [
    [0, 0, 0, 0],
    [0.11, -9, 21, 8],
    [0.26, 5, 71, 79],
    [0.36, 18, 90, 116],
    [0.49, 20, 94, 121],
    [0.567, 24, 96, 125],
    [0.76, 43, 113, 139],
    [0.91, 56, 126, 151],
    [1.12, 48, 111, 129],
    [1.39, 41, 101, 120],
    [1.7, 45, 106, 126],
    [1.94, 36, 90, 113],
    [2.13, 12, 70, 69],
    [2.33, -5, 21, 12],
    [2.49, 0, 0, 0],
  ]);
  gesture(skill, rightArm, [
    [0, 0, 0, 0],
    [0.38, 5, 7, 5],
    [0.85, -7, -5, -8],
    [1.29, -10, -6, -10],
    [1.88, -7, -3, -5],
    [2.4, 0, 0, 0],
  ]);
}
function motion(points, sizes) {
  return {
    translate: points.map(([time, x, y]) => ({ time, x, y })),
    scale: sizes.map(([time, x]) => ({ time, x, y: x })),
  };
}
async function promote(doc, skill) {
  const pawn = await vector(
    124,
    158,
    '<g stroke="#b5f7ff" stroke-width="5" stroke-linejoin="round" fill="#3464ce"><circle cx="62" cy="39" r="30"/><path d="M33 68H91V82H80Q79 105 100 121L108 145H16L24 121Q45 105 44 82H33Z"/><path fill="#62dcff" stroke="none" d="M54 83H70L78 119H36Q51 104 54 83Z"/><path d="M24 122H100"/><path stroke="white" stroke-linecap="round" d="M44 35Q48 21 61 21"/></g>',
  );
  const queen = await vector(
    166,
    220,
    '<g stroke="#fff1b0" stroke-width="5" stroke-linejoin="round"><path fill="#243a90" d="M48 88H118L103 111Q100 148 137 177L146 207H20L29 177Q66 148 63 111Z"/><path fill="#73dbff" stroke="none" d="M74 111H88L99 174H47Q71 150 74 111Z"/><path fill="#e59a39" d="M42 89L14 24 54 56 83 12 112 56 152 24 124 89Z"/><path fill="#fff7c9" d="M44 89H122V103H44ZM29 175H137V187H29Z"/><g fill="#ffd56a"><circle cx="14" cy="23" r="9"/><circle cx="83" cy="13" r="10"/><circle cx="152" cy="23" r="9"/></g><path fill="#2563cc" d="M83 43L96 61 83 79 70 61Z"/></g>',
  );
  const flash = await vector(
    164,
    164,
    '<path fill="#ffdc74" d="M82 0L96 60 139 22 106 67 164 82 107 94 140 141 94 106 82 164 69 106 21 140 57 94 0 82 58 68 24 25 68 59Z"/><path fill="#fffde2" d="M82 18L95 69 146 82 95 95 82 146 69 95 18 82 69 69Z"/>',
  );
  doc.bones.push({ name: 'promotion', parent: 'body' }, { name: 'glint', parent: 'promotion' });
  sprite(doc, 'pawn', 'promotion', 0, 0, 48, 61);
  sprite(doc, 'queen', 'promotion', 0, 19, 78, 101);
  sprite(doc, 'star', 'glint', 0, 10, 119, 119);

  show(skill, 'pawn', [[0.16, 0.79]]);
  show(skill, 'queen', [[0.79, 2.13]]);
  show(skill, 'star', [[0.65, 1.02]]);
  skill.bones.promotion = motion(
    [
      [0.16, 66, 160],
      [0.33, 79, 207],
      [0.47, 81, 212],
      [0.567, 82, 218],
      [0.78, 90, 238],
      [1.02, 111, 255],
      [1.34, 109, 249],
      [1.64, 110, 253],
      [1.84, 110, 247],
      [2.13, 118, 270],
    ],
    [
      [0.16, 0.01],
      [0.29, 1],
      [0.47, 1],
      [0.67, 1.04],
      [0.79, 0.71],
      [0.99, 1.12],
      [1.14, 1],
      [1.79, 1],
      [1.91, 1.06],
      [2.13, 0.01],
    ],
  );
  skill.bones.glint = motion(
    [[0, 0, 0]],
    [
      [0.65, 0.01],
      [0.78, 1.06],
      [0.81, 1.2],
      [0.91, 0.52],
      [1.02, 0.01],
    ],
  );
  return [
    ['pawn', pawn],
    ['queen', queen],
    ['star', flash],
  ];
}
async function command(doc) {
  for (const [side, shoulder, elbow] of [
    ['L', [-44, 190], [-49, 150]],
    ['R', [5, 190], [32, 162]],
  ]) {
    const prefix = '00_' + side + '_正常_';
    bindArm(doc, side + 'Shoulder', 'body', [0, 0], shoulder, [prefix + '大臂']);
    bindArm(
      doc,
      side + 'Elbow',
      side + 'Shoulder',
      shoulder,
      elbow,
      ['小臂', '袖口'].map((s) => prefix + s),
    );
    bindArm(doc, side + 'Wrist', side + 'Elbow', elbow, side === 'L' ? [-53, 104] : [30, 150], [prefix + '手']);
  }
  const piece = await vector(
    152,
    194,
    '<g transform="translate(152 0) scale(-1 1)"><g stroke="#aefaff" stroke-width="5" stroke-linejoin="round"><path fill="#2953ae" d="M30 159Q24 128 58 93L35 103 16 85 49 43 47 19 66 29 86 8 89 33Q138 50 117 108L110 131 125 159Z"/><path fill="#56d9ff" d="M45 145Q43 128 82 85L68 66 75 92 36 96 26 85 56 52 55 34 70 44 80 29 82 48Q113 60 91 104L86 136Z"/><path fill="#335de4" d="M26 150H126L139 180H13Z"/></g><path fill="white" d="M47 65L65 57 60 69ZM18 174H135V180H18Z"/><path fill="#ffed9c" d="M78 142L90 161 78 178 66 161Z"/></g>',
  );
  const trail = await vector(
    224,
    120,
    '<path fill="#68caff" opacity=".7" d="M6 57L219 37 224 59 38 80 126 63ZM62 99L220 71 216 87Z"/><path fill="#e8ffff" d="M24 34L211 21 204 31Z M121 53L212 42 218 49Z"/>',
  );
  doc.bones.push({ name: 'charge', parent: 'body' });
  sprite(doc, 'streak', 'charge', -54, 0, 92, 39);
  sprite(doc, 'knight', 'charge', 0, 0, 56, 72);
  const { Attack: attack, Skill: skill } = doc.animations;

  commandHands(attack, skill);
  for (const clip of [attack, skill]) {
    for (const name of ['00_L_正常_手', '00_R_正常_手']) {
      if (clip.slots[name]?.attachment) throw Error('Hand image must stay attached: ' + name);
    }
  }
  const promotion = await promote(doc, skill);
  show(attack, 'knight', [[0.25, 0.85]]);
  show(attack, 'streak', [[0.54, 0.81]]);
  attack.bones.charge = motion(
    [
      [0.25, 96, 168],
      [0.39, 106, 181],
      [0.48, 102, 179],
      [0.54, 111, 171],
      [0.6, 143, 166],
      [0.78, 190, 152],
      [0.85, 199, 150],
    ],
    [
      [0.25, 0.01],
      [0.39, 0.94],
      [0.48, 0.91],
      [0.6, 1.05],
      [0.75, 0.82],
      [0.85, 0.01],
    ],
  );
  return [['knight', piece], ['streak', trail], ...promotion];
}
export async function animate(doc, id, dir, images) {
  const parts = id === '055' ? await quickdraw(doc, armRig(doc), images) : await command(doc);
  return sheet(dir, id, parts);
}
