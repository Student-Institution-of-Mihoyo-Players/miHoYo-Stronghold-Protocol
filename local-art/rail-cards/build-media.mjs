// From the repository root, pass the directory containing the four supplied WebPs.
// Crop coordinates use the original 1000-square splash and 160-square icon canvases.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import puppeteer from 'puppeteer-core';

const source = process.argv[2];
assert(source, 'Expected a directory containing the Rail WebPs');
const sizes = { avatar: [256, 256], portrait: [360, 720], illust: [700, 1200] };
const jobs = [
  {
    file: 'Character_Trailblazer_29_Elation_Splash_Art.webp',
    plugin: 'trailblazer',
    crops: { avatar: [514, 291, 98], portrait: [418, 208, 242], illust: [288, 110, 470] },
  },
  {
    file: 'Character_Dan_Heng_%3F_Imbibitor_Lunae_Splash_Art.webp',
    plugin: 'imbibitor-lunae',
    crops: { portrait: [438, 157, 242], illust: [285, 50, 490] },
  },
  {
    file: 'Character_Dan_Heng_%3F_Imbibitor_Lunae_Icon.webp',
    plugin: 'imbibitor-lunae',
    crops: { avatar: [0, 0, 160] },
  },
  {
    file: 'Character_Dan_Heng_%3F_Permansor_Terrae_Icon.webp',
    plugin: 'imbibitor-lunae',
    token: 'terrae',
    crops: { avatar: [0, 0, 160] },
  },
];
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
});
try {
  const page = await browser.newPage();
  const files = new Map();
  for (const { file, plugin, token, crops } of jobs) {
    const data = readFileSync(join(source, file)).toString('base64');
    const images = await page.evaluate(
      async ({ data, crops, sizes }) => {
        const img = new Image();
        img.src = 'data:image/webp;base64,' + data;
        await img.decode();
        if (img.width !== img.height) throw Error('Expected square character art');
        const scale = img.width / (crops.portrait ? 1000 : 160);
        const result = {};
        for (const [field, [x, y, span]] of Object.entries(crops)) {
          const [w, h] = sizes[field];
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, x * scale, y * scale, span * scale, (span * scale * h) / w, 0, 0, w, h);
          result[field] = canvas.toDataURL().split(',')[1];
        }
        return result;
      },
      { data, crops, sizes },
    );
    const dir = join('plugins', 'hsr-' + plugin, 'assets/art', token ?? plugin);
    for (const [field, bytes] of Object.entries(images))
      files.set(join(dir, field + '.png'), Buffer.from(bytes, 'base64'));
  }
  for (const [file, bytes] of files) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    console.log(file);
  }
} finally {
  await browser.close();
}
