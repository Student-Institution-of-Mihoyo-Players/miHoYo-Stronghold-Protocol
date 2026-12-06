// Local media authoring: keep the supplied seated rig and append simple attack clips.
// Run from the repository root: node local-art/evernight-spine-3.8/build-media.mjs
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const source = resolve(repo, '../星穹铁道三周年q版spine/三周年spine/三周年spine/1413_长夜月');
const art = join(repo, 'local-art/evernight-art');
const output = join(repo, 'plugins/hsr-evernight-test/assets/spine/evernight');
const fxOutput = join(repo, 'plugins/hsr-evernight-test/fx');
const work = join(repo, '.cache/evernight-work');
const exporter = join(repo, 'local-art/anaxa-spine-3.8/export-skeleton.mjs');
mkdirSync(output, { recursive: true });
mkdirSync(fxOutput, { recursive: true });
mkdirSync(work, { recursive: true });

const rig = JSON.parse(readFileSync(join(source, '1413_3.8/1413.json'), 'utf8'));
assert.ok(rig.animations.idel && rig.bones.some((bone) => bone.name === '身体16'));
rig.skeleton = { ...rig.skeleton, spine: '3.8.99', x: -150, y: -280, width: 265, height: 350 };
rig.bones.push({ name: 'evernight-umbrella', parent: '身体16', x: 60, y: 16 });
// Tip of the rotated umbrella region (190 high, -60°): the projectile mount follows the animated hand.
rig.bones.push({ name: 'evernight-umbrella-tip', parent: 'evernight-umbrella', x: 70, y: 38 });
// A full transparent image is a single attachment. No pieces are added to the character atlas.
rig.slots.push({ name: 'evernight-umbrella', bone: 'evernight-umbrella' });
rig.skins[0].attachments['evernight-umbrella'] = {
  'evernight-umbrella': { width: 66, height: 190, rotation: -60 },
};
rig.events = { ...rig.events, OnAttack: {} };
rig.animations = {
  Idle: rig.animations.idel,
  ...Object.fromEntries(Object.entries(rig.animations).filter(([name]) => name !== 'idel')),
  // Keep the source idle's hair, ribbons and breathing, but not its arm IK, which points the umbrella down.
  Aim: {
    deform: rig.animations.idel.deform,
    bones: {
      ...rig.animations.idel.bones,
      身体14: { rotate: [{ angle: 18 }, { time: 4, angle: 18 }] },
      身体16: { rotate: [{ angle: 22 }, { time: 4, angle: 22 }] },
      'evernight-umbrella': { rotate: [{ angle: -1.2 }, { time: 2, angle: 1.2 }, { time: 4, angle: -1.2 }] },
    },
    slots: { 'evernight-umbrella': { attachment: [{ name: 'evernight-umbrella' }] } },
  },
  Attack: {
    // Raise the right arm to aim. The umbrella follows its hand bone, with no gun-like recoil.
    bones: {
      身体14: {
        rotate: [
          { angle: 0 },
          { time: 0.1, angle: 5 },
          { time: 0.27, angle: 20 },
          { time: 0.43, angle: 20 },
          { time: 0.72, angle: 18 },
        ],
      },
      身体16: {
        rotate: [
          { angle: 0 },
          { time: 0.1, angle: 8 },
          { time: 0.27, angle: 26 },
          { time: 0.43, angle: 26 },
          { time: 0.72, angle: 22 },
        ],
      },
      身体26: { rotate: [{ angle: 0 }, { time: 0.27, angle: -2 }, { time: 0.72, angle: 0 }] },
      'evernight-umbrella': { rotate: [{ angle: -3 }, { time: 0.27, angle: 2 }, { time: 0.72, angle: 0 }] },
    },
    slots: {
      'evernight-umbrella': {
        attachment: [
          { name: null },
          { time: 0.04, name: 'evernight-umbrella' },
          { time: 0.72, name: 'evernight-umbrella' },
        ],
      },
    },
    events: [{ time: 0.32, name: 'OnAttack' }],
  },
  // Repeated shots start from the held Aim pose, so the umbrella never drops between attacks.
  AttackAim: {
    bones: {
      身体14: {
        rotate: [{ angle: 18 }, { time: 0.2, angle: 20 }, { time: 0.46, angle: 19 }, { time: 0.72, angle: 18 }],
      },
      身体16: {
        rotate: [{ angle: 22 }, { time: 0.2, angle: 26 }, { time: 0.46, angle: 24 }, { time: 0.72, angle: 22 }],
      },
      身体26: { rotate: [{ angle: 0 }, { time: 0.3, angle: -1.5 }, { time: 0.72, angle: 0 }] },
      'evernight-umbrella': { rotate: [{ angle: -1.2 }, { time: 0.28, angle: 2 }, { time: 0.72, angle: -1.2 }] },
    },
    slots: { 'evernight-umbrella': { attachment: [{ name: 'evernight-umbrella' }] } },
    events: [{ time: 0.32, name: 'OnAttack' }],
  },
  Skill: {
    bones: {
      身体14: {
        rotate: [{ angle: 0 }, { time: 0.22, angle: 13 }, { time: 0.42, angle: 13 }, { time: 0.72, angle: 0 }],
      },
      身体16: {
        rotate: [{ angle: 0 }, { time: 0.22, angle: 25 }, { time: 0.42, angle: 25 }, { time: 0.72, angle: 0 }],
      },
    },
    slots: {
      'evernight-umbrella': {
        attachment: [{ name: null }, { time: 0.05, name: 'evernight-umbrella' }, { time: 0.7, name: null }],
      },
    },
  },
};
const authored = join(work, 'evernight.json');
writeFileSync(authored, JSON.stringify(rig));
execFileSync(process.execPath, [exporter, authored, join(output, 'evernight.skel')], { stdio: 'inherit' });
copyFileSync(join(source, '1413.png'), join(output, '1413.png'));
copyFileSync(join(art, 'umbrella-reference-v6.png'), join(output, 'evernight-umbrella.png'));
const atlas = readFileSync(join(source, '1413.atlas'), 'utf8').trimEnd();
writeFileSync(
  join(output, 'evernight.atlas'),
  `${atlas}\n\nevernight-umbrella.png\nsize:724,2172\nfilter:Linear,Linear\nevernight-umbrella\nbounds:0,0,724,2172\n`,
);

// The source PNG has 277 transparent pixels below the lowest visible tentacle. At 528 Spine units high
// that padding is about 116 units; sink the attachment so the visible tips meet the tile, not its image edge.
// The entire cluster is one static region. Only its root moves up and down on Attack.
const token = {
  skeleton: { spine: '3.8.99', x: -260, y: -110, width: 520, height: 528 },
  bones: [{ name: 'root' }],
  slots: [{ name: 'jellyfish-cluster', bone: 'root', attachment: 'jellyfish-cluster' }],
  skins: [
    {
      name: 'default',
      attachments: {
        'jellyfish-cluster': { 'jellyfish-cluster': { width: 520, height: 528, y: 154 } },
      },
    },
  ],
  events: { OnAttack: {} },
  animations: {
    Idle: {
      bones: {
        root: {
          translate: [
            { x: 0, y: 0 },
            { time: 1, x: 0, y: 0 },
          ],
        },
      },
    },
    Attack: {
      bones: {
        root: {
          translate: [
            { x: 0, y: 0 },
            { time: 0.1, x: 0, y: 11 },
            { time: 0.2, x: 0, y: -3 },
            { time: 0.42, x: 0, y: 0 },
          ],
        },
      },
      events: [{ time: 0.16, name: 'OnAttack' }],
    },
  },
};
const tokenJson = join(work, 'jellyfish-cluster.json');
writeFileSync(tokenJson, JSON.stringify(token));
execFileSync(process.execPath, [exporter, tokenJson, join(output, 'jellyfish-cluster.skel')], { stdio: 'inherit' });
copyFileSync(join(art, 'jellyfish-cluster-v5.png'), join(output, 'jellyfish-cluster.png'));
writeFileSync(
  join(output, 'jellyfish-cluster.atlas'),
  'jellyfish-cluster.png\nsize:1243,1265\nfilter:Linear,Linear\njellyfish-cluster\nbounds:0,0,1243,1265\n',
);
copyFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'jellyfish-projectile-fx.png'),
  join(fxOutput, 'jellyfish-projectile.png'),
);
console.log(`Wrote Evernight and one-image jellyfish cluster Spine media to ${output}`);
