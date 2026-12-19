// Original water-bolt and dragon effects. Rasterize in the same Chrome used for QA.
import { mkdirSync, writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
});
try {
  const page = await browser.newPage();
  const sheets = await page.evaluate(() => {
    function sheet(size, cols, frames, draw) {
      const canvas = document.createElement('canvas');
      canvas.width = size * cols;
      canvas.height = size * Math.ceil(frames / cols);
      const c = canvas.getContext('2d');
      for (let frame = 0; frame < frames; frame++) {
        c.save();
        c.translate((frame % cols) * size, Math.floor(frame / cols) * size);
        c.scale(size / 256, size / 256);
        c.beginPath();
        c.rect(0, 0, 256, 256);
        c.clip();
        c.lineCap = 'round';
        c.lineJoin = 'round';
        draw(c, frame / frames);
        c.restore();
      }
      return canvas.toDataURL().split(',')[1];
    }
    function curve(c, path, width, color) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke(new Path2D(path));
    }
    function bead(c, x, y, r, color) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(x, y, r, 0, 2 * Math.PI);
      c.fill();
    }
    const bolt = sheet(80, 4, 8, (c, t) => {
      const y = 14 * Math.sin(t * 2 * Math.PI);
      curve(c, `M 14 128 Q 64 ${128 + y * 2} 148 128`, 18, '#1abecdb0');
      curve(c, `M 24 128 Q 64 ${128 - y} 148 128`, 6, '#dcffff');
      bead(c, 148, 128, 42, '#51ecff70');
      bead(c, 148, 128, 29, '#4ff8ff');
      bead(c, 158, 120, 16, '#f2ffff');
    });
    const dragon = sheet(256, 4, 16, (c, t) => {
      c.globalAlpha = Math.min(1, (1 - t) * 4);
      // A crest rises from the pool. Move the head along the leading tangent.
      const rise = Math.min(1, t * 2),
        phase = 2 * Math.PI * t;
      const x = 112 + 79 * rise,
        y = 179 - 118 * rise + 7 * Math.sin(phase);
      c.strokeStyle = '#85fcff';
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(125, 209, 45 + 66 * t, 10 + 17 * t, 0, 0, 2 * Math.PI);
      c.stroke();
      for (let i = 0; i < 22; i++) {
        const a = i * 2.4 + phase;
        bead(
          c,
          125 + (49 + 60 * t) * Math.cos(a),
          207 + 17 * Math.sin(a) - Math.abs(Math.sin(i * 5)) * 123 * t,
          1 + (i % 3),
          '#c4ffff',
        );
      }
      const path = `M 69 211 C 207 235 226 153 130 156 C 33 160 55 ${y - 8} ${x} ${y}`;
      for (const [width, color] of [
        [44, '#34cbd648'],
        [28, '#008eab'],
        [18, '#40e1db'],
        [7, '#d8ffff'],
      ])
        curve(c, path, width, color);
      c.translate(x, y);
      c.rotate(-0.15 + 0.18 * Math.sin(phase));
      for (const d of [-1, 1]) {
        c.save();
        c.scale(1, d);
        curve(c, 'M 0 6 Q -19 22 -44 25 M -19 19 L -23 30', 4, '#ffe69d');
        curve(c, 'M 24 5 Q 34 33 3 31 T -56 41', 2, '#a7ffff');
        c.restore();
      }
      c.fillStyle = '#23cfcb';
      c.fill(new Path2D('M -27 -21 L 2 -16 L 17 -4 L 40 -1 L 35 13 L 7 15 L -20 10 Z'));
      curve(c, 'M -20 -19 L 3 -14 L 16 -3 L 39 0 M 11 8 L 34 7', 3, '#f5ffff');
      bead(c, 5, -4, 4, '#ffedaa');
    });
    return { bolt, dragon };
  });
  const out = new URL('../../plugins/hsr-imbibitor-lunae/fx/', import.meta.url);
  mkdirSync(out, { recursive: true });
  for (const [name, bytes] of Object.entries(sheets))
    writeFileSync(new URL(name + '.png', out), Buffer.from(bytes, 'base64'));
} finally {
  await browser.close();
}
