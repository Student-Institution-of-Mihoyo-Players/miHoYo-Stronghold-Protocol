// Draw a standing placeholder with the client's own Spine runtime in headless Chrome.
// Usage: node local-art/currency-roster-art/preview-stand.mjs <spine dir> <roster id> <output prefix> [--sit]
//   <prefix>-pose.png   resting pose over a grid in source units (the units of stand/<id>.json)
//   <prefix>-clips.png  frames of every clip
import http from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { loadSpec } from './build-stand.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const sit = args.includes('--sit');
const [dir, id, prefix] = args.filter((a) => a !== '--sit');
const spec = sit ? {} : loadSpec(id);
const chrome =
  process.env.CHROME_PATH ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(
    existsSync,
  );

const page = `<!doctype html><body style="margin:0"><script src="/pixi.min.js"></script><script src="/pixi-spine.js"></script></body>`;
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1));
  const file = name.endsWith('.js') ? path.join(ROOT, 'public/vendor', name) : path.join(dir, id, name);
  if (!name) return res.writeHead(200, { 'content-type': 'text/html' }).end(page);
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200).end(readFileSync(file));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const tab = await browser.newPage();
  tab.on('pageerror', (e) => console.error('page error', e.message));
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  const shots = await tab.evaluate(
    async (id, center, ground, flip) => {
      const { PIXI } = window;
      const { spineData } = await PIXI.Assets.load(`/${id}.skel`);
      const label = (text, x, y, size = 13) => {
        const t = new PIXI.Text(text, { fontSize: size, fill: 0xffffff });
        t.position.set(x, y);
        return t;
      };
      const actor = (clip, time, k, x, y) => {
        const s = new PIXI.spine.Spine(spineData);
        s.autoUpdate = false;
        s.state.setAnimation(0, clip, false);
        s.update(0);
        s.update(time);
        s.scale.set(k);
        s.position.set(x, y);
        return s;
      };
      const shoot = (w, h, fill) => {
        const app = new PIXI.Application({
          width: w,
          height: h,
          backgroundColor: 0x46705a,
          antialias: true,
          preserveDrawingBuffer: true,
          autoStart: false,
        });
        fill(app.stage);
        app.render();
        const url = app.view.toDataURL('image/png');
        app.destroy(true);
        return url;
      };
      const pose = shoot(1100, 1150, (stage) => {
        const k = 2.1; // screen pixels per skeleton unit, 0.42 per source unit
        const [ox, oy] = [550, 1030];
        const g = new PIXI.Graphics();
        stage.addChild(g);
        const lines = [];
        for (let v = -4000; v <= 4000; v += 100) {
          const x = ox + (v - center) * 0.2 * flip * k;
          const y = oy - (v - ground) * 0.2 * k;
          const major = v % 500 === 0;
          g.lineStyle(major ? 2 : 1, 0xffffff, major ? 0.45 : 0.18);
          if (x > 0 && x < 1100) g.moveTo(x, 0).lineTo(x, 1150);
          if (y > 0 && y < 1150) g.moveTo(0, y).lineTo(1100, y);
          if (x > 0 && x < 1090 && v % 200 === 0) lines.push(label(String(v), x + 1, 1134, 12));
          if (y > 0 && y < 1130) lines.push(label(String(v), 1, y - 7, 12));
        }
        g.lineStyle(2, 0xffd040, 0.8).moveTo(0, oy).lineTo(1100, oy);
        stage.addChild(actor('Idle', 0, k, ox, oy), ...lines);
      });
      const rows = {
        Idle: [0, 0.8, 1.6, 2.4, 3.2, 3.33],
        Start: [0, 0.2, 0.3, 0.36, 0.55, 0.83],
        Attack: [0.2, 0.42, 0.55, 0.6, 0.75, 1],
        Skill: [0.2, 0.4, 0.567, 0.62, 1.3, 2.5],
        Die: [0.2, 0.4, 0.5, 0.65, 0.8, 1],
      };
      const clips = shoot(1560, 1500, (stage) => {
        Object.entries(rows).forEach(([clip, times], r) =>
          times.forEach((t, c) => {
            const [x, y] = [c * 260 + 125, r * 300 + 288];
            stage.addChild(
              new PIXI.Graphics()
                .lineStyle(1, 0xffd040, 0.7)
                .moveTo(x - 115, y)
                .lineTo(x + 115, y),
            );
            stage.addChild(actor(clip, t, 0.55, x, y), label(`${clip} ${t}`, x - 120, y - 286));
          }),
        );
      });
      return { pose, clips };
    },
    id,
    spec.center ?? 0,
    spec.ground ?? 0,
    spec.mirror ? -1 : 1,
  );
  for (const [name, url] of Object.entries(shots))
    writeFileSync(`${prefix}-${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
} finally {
  await browser.close();
  server.close();
}
