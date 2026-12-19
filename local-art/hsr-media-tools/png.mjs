// Zero-dependency pure-Node 8-bit/16-bit PNG decoder, separable Lanczos-3 resizer, composer, and encoder.
import fs from 'node:fs';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function unfilterScanline(filter, raw, prev, out, rowBytes, bpp) {
  for (let i = 0; i < rowBytes; i++) {
    const x = raw[i];
    const a = i >= bpp ? out[i - bpp] : 0;
    const b = prev ? prev[i] : 0;
    const c = prev && i >= bpp ? prev[i - bpp] : 0;
    let val = x;
    if (filter === 1) val = (x + a) & 0xff;
    else if (filter === 2) val = (x + b) & 0xff;
    else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
    else if (filter === 4) val = (x + paeth(a, b, c)) & 0xff;
    else if (filter !== 0) throw new Error(`Unsupported PNG filter ${filter}`);
    out[i] = val;
  }
}

export function decodePng(buffer) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) if (buffer[i] !== sig[i]) throw new Error('Invalid PNG signature');

  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  let palette = null;
  let trns = null;
  const idatChunks = [];

  while (pos < buffer.length) {
    const len = buffer.readUInt32BE(pos);
    const type = buffer.subarray(pos + 4, pos + 8).toString('ascii');
    const data = buffer.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'tRNS') {
      trns = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (!width || !height) throw new Error('Missing IHDR');
  if (bitDepth !== 8 && bitDepth !== 16) throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`Unsupported PNG colorType=${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bytesPerSample = bitDepth === 16 ? 2 : 1;
  const bpp = channels * bytesPerSample;
  const rgba = new Uint8ClampedArray(width * height * 4);

  const decodePass = (startX, startY, stepX, stepY, passW, passH, offsetRef) => {
    if (!passW || !passH) return;
    const rowBytes = passW * bpp;
    let prev = null;
    for (let py = 0; py < passH; py++) {
      const filter = raw[offsetRef.v++];
      const rowIn = raw.subarray(offsetRef.v, offsetRef.v + rowBytes);
      offsetRef.v += rowBytes;
      const rowOut = new Uint8Array(rowBytes);
      unfilterScanline(filter, rowIn, prev, rowOut, rowBytes, bpp);
      prev = rowOut;
      const y = startY + py * stepY;
      for (let px = 0; px < passW; px++) {
        const x = startX + px * stepX;
        const si = px * bpp;
        const di = (y * width + x) * 4;
        if (colorType === 6) {
          rgba[di] = rowOut[si];
          rgba[di + 1] = rowOut[si + bytesPerSample];
          rgba[di + 2] = rowOut[si + bytesPerSample * 2];
          rgba[di + 3] = rowOut[si + bytesPerSample * 3];
        } else if (colorType === 2) {
          const r = rowOut[si];
          const g = rowOut[si + bytesPerSample];
          const b = rowOut[si + bytesPerSample * 2];
          const trans = trns && trns.length >= 6 && r === trns[1] && g === trns[3] && b === trns[5];
          rgba[di] = r;
          rgba[di + 1] = g;
          rgba[di + 2] = b;
          rgba[di + 3] = trans ? 0 : 255;
        } else if (colorType === 3) {
          const idx = rowOut[si];
          const pi = idx * 3;
          rgba[di] = palette ? palette[pi] : 0;
          rgba[di + 1] = palette ? palette[pi + 1] : 0;
          rgba[di + 2] = palette ? palette[pi + 2] : 0;
          rgba[di + 3] = trns && idx < trns.length ? trns[idx] : 255;
        } else if (colorType === 0) {
          const v = rowOut[si];
          rgba[di] = v;
          rgba[di + 1] = v;
          rgba[di + 2] = v;
          rgba[di + 3] = trns && trns.length >= 2 && v === trns[1] ? 0 : 255;
        } else if (colorType === 4) {
          const v = rowOut[si];
          rgba[di] = v;
          rgba[di + 1] = v;
          rgba[di + 2] = v;
          rgba[di + 3] = rowOut[si + bytesPerSample];
        }
      }
    }
  };

  const offsetRef = { v: 0 };
  if (interlace === 0) {
    decodePass(0, 0, 1, 1, width, height, offsetRef);
  } else if (interlace === 1) {
    const passes = [
      [0, 0, 8, 8],
      [4, 0, 8, 8],
      [0, 4, 4, 8],
      [2, 0, 4, 4],
      [0, 2, 2, 4],
      [1, 0, 2, 2],
      [0, 1, 1, 2],
    ];
    for (const [sx, sy, stx, sty] of passes) {
      const pw = Math.ceil((width - sx) / stx);
      const ph = Math.ceil((height - sy) / sty);
      decodePass(sx, sy, stx, sty, pw, ph, offsetRef);
    }
  } else {
    throw new Error(`Unsupported interlace=${interlace}`);
  }

  return { width, height, data: rgba };
}

export function encodePng({ width, height, data }) {
  const chunk = (type, payload) => {
    const buf = Buffer.allocUnsafe(12 + payload.length);
    buf.writeUInt32BE(payload.length, 0);
    buf.write(type, 4, 4, 'ascii');
    payload.copy(buf, 8);
    buf.writeUInt32BE(crc32(buf.subarray(4, 8 + payload.length)), 8 + payload.length);
    return buf;
  };

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.allocUnsafe(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const rowOut = y * (stride + 1);
    const rowIn = y * stride;
    raw[rowOut] = 1; // Sub filter compresses game art very well and is trivial to encode.
    for (let i = 0; i < stride; i++) {
      const cur = data[rowIn + i];
      const left = i >= 4 ? data[rowIn + i - 4] : 0;
      raw[rowOut + 1 + i] = (cur - left) & 0xff;
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export const readPng = (filePath) => decodePng(fs.readFileSync(filePath));
export const writePng = (filePath, img) => fs.writeFileSync(filePath, encodePng(img));

export function createImage(width, height, fillRgba = [0, 0, 0, 0]) {
  const data = new Uint8ClampedArray(width * height * 4);
  if (fillRgba[0] || fillRgba[1] || fillRgba[2] || fillRgba[3]) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = fillRgba[0];
      data[i + 1] = fillRgba[1];
      data[i + 2] = fillRgba[2];
      data[i + 3] = fillRgba[3];
    }
  }
  return { width, height, data };
}

/** Alpha-weighted bounding box of visible pixels (alpha >= minAlpha). */
export function alphaBounds(img, minAlpha = 8) {
  let minX = img.width;
  let minY = img.height;
  let maxX = -1;
  let maxY = -1;
  let weightedX = 0;
  let totalAlpha = 0;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const a = img.data[(y * img.width + x) * 4 + 3];
      if (a >= minAlpha) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        weightedX += x * a;
        totalAlpha += a;
      }
    }
  }
  return maxX >= minX
    ? {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
        centroidX: weightedX / totalAlpha,
      }
    : null;
}

const lanczos = (x, a = 3) => {
  if (x === 0) return 1;
  const ax = Math.abs(x);
  if (ax >= a) return 0;
  const pix = Math.PI * ax;
  return (Math.sin(pix) / pix) * (Math.sin(pix / a) / (pix / a));
};

/** Premultiplied-alpha separable Lanczos-3 resample from exact floating crop rect to (outW, outH). */
export function cropResize(img, sx, sy, sw, sh, outW, outH) {
  const inter = new Float32Array(outW * img.height * 4);
  const scaleX = outW / sw;
  const supportX = scaleX < 1 ? 3 / scaleX : 3;
  const filterScaleX = scaleX < 1 ? scaleX : 1;

  for (let ox = 0; ox < outW; ox++) {
    const cx = sx + ((ox + 0.5) * sw) / outW - 0.5;
    const x0 = Math.max(0, Math.floor(cx - supportX));
    const x1 = Math.min(img.width - 1, Math.ceil(cx + supportX));
    if (x1 < x0) continue;
    const weights = new Float32Array(x1 - x0 + 1);
    let wSum = 0;
    for (let ix = x0; ix <= x1; ix++) {
      const w = lanczos((cx - ix) * filterScaleX, 3);
      weights[ix - x0] = w;
      wSum += w;
    }
    const invW = wSum > 0 ? 1 / wSum : 1;
    for (let y = 0; y < img.height; y++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const rowOff = y * img.width * 4;
      for (let ix = x0; ix <= x1; ix++) {
        const w = weights[ix - x0] * invW;
        const p = rowOff + ix * 4;
        const alpha = img.data[p + 3] / 255;
        r += img.data[p] * alpha * w;
        g += img.data[p + 1] * alpha * w;
        b += img.data[p + 2] * alpha * w;
        a += alpha * w;
      }
      const di = (y * outW + ox) * 4;
      inter[di] = r;
      inter[di + 1] = g;
      inter[di + 2] = b;
      inter[di + 3] = a;
    }
  }

  const out = createImage(outW, outH);
  const scaleY = outH / sh;
  const supportY = scaleY < 1 ? 3 / scaleY : 3;
  const filterScaleY = scaleY < 1 ? scaleY : 1;

  for (let oy = 0; oy < outH; oy++) {
    const cy = sy + ((oy + 0.5) * sh) / outH - 0.5;
    const y0 = Math.max(0, Math.floor(cy - supportY));
    const y1 = Math.min(img.height - 1, Math.ceil(cy + supportY));
    if (y1 < y0) continue;
    const weights = new Float32Array(y1 - y0 + 1);
    let wSum = 0;
    for (let iy = y0; iy <= y1; iy++) {
      const w = lanczos((cy - iy) * filterScaleY, 3);
      weights[iy - y0] = w;
      wSum += w;
    }
    const invW = wSum > 0 ? 1 / wSum : 1;
    for (let ox = 0; ox < outW; ox++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let iy = y0; iy <= y1; iy++) {
        const w = weights[iy - y0] * invW;
        const p = (iy * outW + ox) * 4;
        r += inter[p] * w;
        g += inter[p + 1] * w;
        b += inter[p + 2] * w;
        a += inter[p + 3] * w;
      }
      const di = (oy * outW + ox) * 4;
      const ca = Math.max(0, Math.min(1, a));
      if (ca > 1e-4) {
        out.data[di] = Math.round(r / ca);
        out.data[di + 1] = Math.round(g / ca);
        out.data[di + 2] = Math.round(b / ca);
      }
      out.data[di + 3] = Math.round(ca * 255);
    }
  }
  return out;
}

/** Draw a soft glowing circle / ellipse into RGBA buffer with additive-like blend. */
export function blendPixel(img, x, y, r, g, b, alpha, additive = false) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height || alpha <= 0) return;
  const i = (y * img.width + x) * 4;
  const a = Math.min(1, alpha);
  if (additive) {
    img.data[i] = Math.min(255, img.data[i] + r * a);
    img.data[i + 1] = Math.min(255, img.data[i + 1] + g * a);
    img.data[i + 2] = Math.min(255, img.data[i + 2] + b * a);
    img.data[i + 3] = Math.min(255, img.data[i + 3] + 255 * a);
  } else {
    const dstA = img.data[i + 3] / 255;
    const outA = a + dstA * (1 - a);
    if (outA > 1e-5) {
      img.data[i] = Math.round((r * a + img.data[i] * dstA * (1 - a)) / outA);
      img.data[i + 1] = Math.round((g * a + img.data[i + 1] * dstA * (1 - a)) / outA);
      img.data[i + 2] = Math.round((b * a + img.data[i + 2] * dstA * (1 - a)) / outA);
    }
    img.data[i + 3] = Math.round(outA * 255);
  }
}

export function drawDisc(img, cx, cy, radius, rgba, { soft = 0.25, additive = false } = {}) {
  const x0 = Math.max(0, Math.floor(cx - radius - 1));
  const x1 = Math.min(img.width - 1, Math.ceil(cx + radius + 1));
  const y0 = Math.max(0, Math.floor(cy - radius - 1));
  const y1 = Math.min(img.height - 1, Math.ceil(cy + radius + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, y - cy) / Math.max(1e-4, radius);
      if (d <= 1) {
        const edge = soft > 0 && d > 1 - soft ? Math.max(0, (1 - d) / soft) : 1;
        blendPixel(img, x, y, rgba[0], rgba[1], rgba[2], (rgba[3] / 255) * edge * edge, additive);
      }
    }
  }
}

export function blit(dst, src, dx, dy) {
  for (let y = 0; y < src.height; y++) {
    const ty = dy + y;
    if (ty < 0 || ty >= dst.height) continue;
    for (let x = 0; x < src.width; x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= dst.width) continue;
      const si = (y * src.width + x) * 4;
      const sa = src.data[si + 3];
      if (sa > 0) blendPixel(dst, tx, ty, src.data[si], src.data[si + 1], src.data[si + 2], sa / 255, false);
    }
  }
}
