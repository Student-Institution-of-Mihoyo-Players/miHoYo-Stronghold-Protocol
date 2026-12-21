// Generate crisp custom RGBA FX flipbooks and projectiles for the 4 HSR plugins.
// Usage: node local-art/hsr-media-tools/build-fx.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function writePng(filePath, width, height, pixelFn) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const raw = Buffer.alloc((width * 4 + 1) * height);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    raw[pos++] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y);
      raw[pos++] = Math.max(0, Math.min(255, Math.round(r)));
      raw[pos++] = Math.max(0, Math.min(255, Math.round(g)));
      raw[pos++] = Math.max(0, Math.min(255, Math.round(b)));
      raw[pos++] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const out = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(filePath, out);
  console.log(`wrote ${path.relative(REPO, filePath)} (${width}x${height})`);
}

// 1. Black Swan: Tarot Card Projectile (64x64)
writePng(path.join(REPO, 'plugins/hsr-black-swan/fx/tarot-projectile.png'), 64, 64, (x, y) => {
  const cx = x - 32;
  const cy = y - 32;
  const cos = Math.cos(-0.22);
  const sin = Math.sin(-0.22);
  const rx = cx * cos - cy * sin;
  const ry = cx * sin + cy * cos;
  const glow = Math.max(0, 1 - Math.hypot(cx * 0.85, cy) / 30);
  if (Math.abs(rx) <= 20 && Math.abs(ry) <= 13) {
    const border = Math.abs(rx) > 17.8 || Math.abs(ry) > 10.8;
    const inner = Math.abs(rx) > 13.5 || Math.abs(ry) > 7.5;
    const star = Math.hypot(rx / 1.4, ry) < 5.5 || Math.abs(rx) + Math.abs(ry) * 1.4 < 7;
    if (border) return [242, 206, 128, 255];
    if (star) return [236, 178, 255, 255];
    if (!inner && (Math.abs(rx) > 12.2 || Math.abs(ry) > 6.2)) return [214, 174, 96, 255];
    return [72, 34, 122, 250];
  }
  if (glow > 0.05) return [184, 108, 255, glow * glow * 160];
  return [0, 0, 0, 0];
});

// 2. Black Swan: Arcana Circle Flipbook (768x128, 6 frames)
writePng(path.join(REPO, 'plugins/hsr-black-swan/fx/arcana-circle.png'), 768, 128, (x, y) => {
  const frame = Math.floor(x / 128);
  const t = frame / 5;
  const lx = x - frame * 128 - 64;
  const ly = y - 64;
  const r = Math.hypot(lx, ly);
  const ang = Math.atan2(ly, lx) + t * Math.PI * 0.65;
  const fade = Math.sin((0.15 + 0.75 * t) * Math.PI);
  const outerRing = Math.abs(r - (42 + 6 * t)) < 3.0;
  const innerRing = Math.abs(r - 28) < 2.2;
  const spoke = r < 46 && r > 22 && Math.abs(Math.sin(ang * 4)) > 0.94;
  const core = Math.max(0, 1 - r / 58);
  if (outerRing || innerRing) return [224, 160, 255, 235 * fade];
  if (spoke) return [248, 212, 134, 240 * fade];
  if (core > 0.1) return [142, 68, 232, core * core * 145 * fade];
  return [0, 0, 0, 0];
});

// 3. Feixiao: Emerald Wind-Axe Slash Flipbook (768x128, 6 frames)
writePng(path.join(REPO, 'plugins/hsr-feixiao/fx/wind-slash.png'), 768, 128, (x, y) => {
  const frame = Math.floor(x / 128);
  const t = frame / 5;
  const lx = x - frame * 128 - 64;
  const ly = y - 64;
  const sweep = -1.2 + t * 2.4;
  const rx = lx * Math.cos(sweep) - ly * Math.sin(sweep);
  const ry = lx * Math.sin(sweep) + ly * Math.cos(sweep);
  const arcOuter = Math.hypot(rx - 10, ry * 0.92);
  const arcInner = Math.hypot(rx + 2, ry * 0.92);
  const env = Math.sin((0.1 + 0.85 * t) * Math.PI);
  if (rx > -8 && arcOuter < 54 && arcInner > 34) {
    const rim = arcOuter > 48;
    return rim ? [225, 255, 242, 255 * env] : [64, 224, 182, 235 * env];
  }
  const streak = Math.abs(rx * 0.5 + ry) < 4 && Math.hypot(lx, ly) < 48;
  if (streak) return [178, 255, 226, 175 * env];
  return [0, 0, 0, 0];
});

// 4. Castorice: Netherwing Butterfly Orb Projectile (64x64)
writePng(path.join(REPO, 'plugins/hsr-castorice/fx/nether-orb.png'), 64, 64, (x, y) => {
  const cx = x - 32;
  const cy = y - 32;
  const r = Math.hypot(cx, cy);
  const wing = Math.hypot(cx + 4, Math.abs(cy) - 9) < 11 && cx < 6;
  const core = Math.max(0, 1 - r / 18);
  const aura = Math.max(0, 1 - r / 30);
  if (core > 0.35) return [248, 220, 255, 255];
  if (wing) return [192, 114, 255, 235];
  if (aura > 0.05) return [142, 74, 228, aura * aura * 190];
  return [0, 0, 0, 0];
});

// 5. Castorice / Pollux: Nether Breath Wave Flipbook (768x128, 6 frames)
writePng(path.join(REPO, 'plugins/hsr-castorice/fx/nether-breath.png'), 768, 128, (x, y) => {
  const frame = Math.floor(x / 128);
  const t = frame / 5;
  const lx = x - frame * 128 - 64;
  const ly = y - 64;
  const r = Math.hypot(lx, ly * 1.15);
  const ringR = 24 + t * 30;
  const env = Math.sin((0.15 + 0.78 * t) * Math.PI);
  const wave = Math.exp(-Math.pow((r - ringR) / 9, 2));
  const petal = Math.abs(Math.sin(Math.atan2(ly, lx) * 6 + t * 2.2)) * 0.4 + 0.6;
  const core = Math.max(0, 1 - r / (46 + t * 10));
  const alpha = Math.max(wave * petal * 240, core * core * 165) * env;
  if (alpha < 4) return [0, 0, 0, 0];
  const hi = Math.min(1, wave * 0.9 + core * 0.5);
  return [140 + 110 * hi, 56 + 135 * hi, 228 + 27 * hi, alpha];
});

// 6. Ruan Mei: Jade Plum-Blossom Projectile (64x64)
writePng(path.join(REPO, 'plugins/hsr-ruan-mei/fx/plum-projectile.png'), 64, 64, (x, y) => {
  const cx = x - 32;
  const cy = y - 32;
  const r = Math.hypot(cx, cy);
  const ang = Math.atan2(cy, cx);
  const petalMask = r < 14 + 7 * Math.max(0, Math.cos(ang * 5));
  const core = r < 6;
  const glow = Math.max(0, 1 - r / 30);
  if (core) return [255, 232, 148, 255];
  if (petalMask) return [124, 242, 206, 245];
  if (glow > 0.05) return [84, 212, 184, glow * glow * 165];
  return [0, 0, 0, 0];
});

// 7. Ruan Mei: Blooming Jade Plum-Blossom Field Flipbook (768x128, 6 frames)
writePng(path.join(REPO, 'plugins/hsr-ruan-mei/fx/plum-field.png'), 768, 128, (x, y) => {
  const frame = Math.floor(x / 128);
  const t = frame / 5;
  const lx = x - frame * 128 - 64;
  const ly = y - 64;
  const r = Math.hypot(lx, ly);
  const ang = Math.atan2(ly, lx) + t * 0.8;
  const flowerR = (28 + 18 * t) * (0.76 + 0.24 * Math.cos(ang * 5));
  const ring = Math.abs(r - flowerR) < 3.2;
  const halo = Math.abs(r - (46 + 6 * t)) < 2.2;
  const env = Math.sin((0.15 + 0.78 * t) * Math.PI);
  const inner = Math.max(0, 1 - r / 54);
  if (ring) return [142, 248, 216, 245 * env];
  if (halo) return [244, 218, 134, 225 * env];
  if (inner > 0.08) return [64, 198, 174, inner * inner * 135 * env];
  return [0, 0, 0, 0];
});
