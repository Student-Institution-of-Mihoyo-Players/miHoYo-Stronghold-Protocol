// Crop and resize official BWIKI splash art and skill icons into HSR plugin 2D asset slots.
import fs from 'node:fs';
import path from 'node:path';
import { readPng, writePng, cropResize, createImage, drawDisc, blit } from './png.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const CACHE = path.join(ROOT, '.cache/plugin-authoring');

const JOBS = [
  {
    pluginId: 'hsr-black-swan',
    slug: 'black-swan',
    skillSrc: 'skill-2-黑天鹅-终结技.png',
    crops: {
      avatar: [610, 500, 360, 360],
      portrait: [530, 435, 640, 1280],
      illust: [390, 350, 960, 1646],
    },
  },
  {
    pluginId: 'hsr-feixiao',
    slug: 'feixiao',
    skillSrc: 'skill-0-飞霄-终结技.png',
    crops: {
      avatar: [900, 650, 340, 340],
      portrait: [795, 580, 550, 1100],
      illust: [610, 460, 900, 1543],
    },
  },
  {
    pluginId: 'hsr-castorice',
    slug: 'castorice',
    skillSrc: 'skill-3-遐蝶-终结技.png',
    crops: {
      avatar: [795, 580, 320, 320],
      portrait: [640, 570, 540, 1080],
      illust: [490, 420, 945, 1620],
    },
    extraPollux: [1020, 90, 620, 620],
  },
  {
    pluginId: 'hsr-ruan-mei',
    slug: 'ruan-mei',
    skillSrc: 'skill-1-阮_梅-终结技.png',
    crops: {
      avatar: [915, 605, 330, 330],
      portrait: [715, 570, 660, 1320],
      illust: [555, 340, 994, 1704],
    },
  },
];

for (const job of JOBS) {
  const bwikiDir = path.join(CACHE, job.pluginId, 'bwiki');
  const outDir = path.join(ROOT, 'plugins', job.pluginId, 'assets/art', job.slug);
  fs.mkdirSync(outDir, { recursive: true });

  const splash = readPng(path.join(bwikiDir, 'splash.png'));
  const avatar = cropResize(splash, ...job.crops.avatar, 256, 256);
  const portrait = cropResize(splash, ...job.crops.portrait, 360, 720);
  const illust = cropResize(splash, ...job.crops.illust, 700, 1200);
  const rawSkill = readPng(path.join(bwikiDir, job.skillSrc));
  const skill = cropResize(rawSkill, 0, 0, rawSkill.width, rawSkill.height, 128, 128);

  writePng(path.join(outDir, 'avatar.png'), avatar);
  writePng(path.join(outDir, 'portrait.png'), portrait);
  writePng(path.join(outDir, 'illust.png'), illust);
  writePng(path.join(outDir, 'skill.png'), skill);

  if (job.extraPollux) {
    const polluxDir = path.join(ROOT, 'plugins', job.pluginId, 'assets/art/pollux');
    fs.mkdirSync(polluxDir, { recursive: true });
    // Frame Netherwing's dragon head cleanly over a darkspectral amethyst backdrop so white background areas never wash out.
    const bg = createImage(256, 256, [22, 16, 36, 255]);
    drawDisc(bg, 128, 120, 118, [94, 58, 152, 130], { soft: 0.7 });
    const dragonCrop = cropResize(splash, ...job.extraPollux, 256, 256);
    blit(bg, dragonCrop, 0, 0);
    writePng(path.join(polluxDir, 'avatar.png'), bg);
  }
  console.log(`[${job.pluginId}] generated avatar(256), portrait(360x720), illust(700x1200), skill(128)`);
}
