// Build Spine 3.8 rigs for Castorice (`castorice`) and her summon Pollux (`pollux`) under plugins/hsr-castorice/assets/spine/.
// Usage: node local-art/castorice-spine-3.8/build-media.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { parseAtlas } from '../../tools/assets/atlas.mjs';
import { parseSkel } from '../../tools/assets/skel.mjs';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const require = createRequire(new URL('package.json', `file://${REPO}/`));
const base = require('@pixi-spine/base');
const sp38 = require('@pixi-spine/runtime-3.8');
const exporter = path.join(REPO, 'local-art/anaxa-spine-3.8/export-skeleton.mjs');

const SRC_DIR = path.join(REPO, '.cache/plugin-authoring/hsr-castorice/spine-src');
const WORK_DIR = path.join(REPO, '.cache/plugin-authoring/hsr-castorice/work');
const CASTORICE_OUT = path.join(REPO, 'plugins/hsr-castorice/assets/spine/castorice');
const POLLUX_OUT = path.join(REPO, 'plugins/hsr-castorice/assets/spine/pollux');
mkdirSync(WORK_DIR, { recursive: true });
mkdirSync(CASTORICE_OUT, { recursive: true });
mkdirSync(POLLUX_OUT, { recursive: true });

// -----------------------------------------------------------------------------
// PNG encoder helpers (zero dependencies, crisp RGBA)
// -----------------------------------------------------------------------------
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

function writePngBuffer(filePath, width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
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
}

function blendPixel(buf, width, height, x, y, r, g, b, a) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || ix >= width || iy < 0 || iy >= height || a <= 0) return;
  const idx = (iy * width + ix) * 4;
  const sa = Math.min(1, Math.max(0, a / 255));
  const da = buf[idx + 3] / 255;
  const oa = sa + da * (1 - sa);
  if (oa <= 1e-6) return;
  buf[idx] = Math.round((r * sa + buf[idx] * da * (1 - sa)) / oa);
  buf[idx + 1] = Math.round((g * sa + buf[idx + 1] * da * (1 - sa)) / oa);
  buf[idx + 2] = Math.round((b * sa + buf[idx + 2] * da * (1 - sa)) / oa);
  buf[idx + 3] = Math.round(oa * 255);
}

function paintRegion(buf, W, H, rx, ry, rw, rh, fn) {
  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      const [r, g, b, a] = fn(px, py, rw, rh);
      if (a > 0) blendPixel(buf, W, H, rx + px, ry + py, r, g, b, a);
    }
  }
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const hit = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function distSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const t = Math.max(0, Math.min(1, (vx * wx + vy * wy) / (vx * vx + vy * vy + 1e-9)));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function polyMinEdgeDist(px, py, poly) {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    d = Math.min(d, distSeg(px, py, ax, ay, bx, by));
  }
  return d;
}

// -----------------------------------------------------------------------------
// Spine 3.8 verification helpers
// -----------------------------------------------------------------------------
function loadRuntime38(skelOrJson, atlasText, pageWidth, pageHeight) {
  const ta = new base.TextureAtlas(atlasText, (_n, cb) =>
    cb({
      valid: true,
      width: pageWidth,
      height: pageHeight,
      resolution: 1,
      setSize() {},
      once() {},
      on() {},
      destroy() {},
    }),
  );
  const loader = new sp38.AtlasAttachmentLoader(ta);
  const data =
    typeof skelOrJson === 'object' && !(skelOrJson instanceof Uint8Array)
      ? new sp38.SkeletonJson(loader).readSkeletonData(skelOrJson)
      : new sp38.SkeletonBinary(loader).readSkeletonData(skelOrJson);
  return { data, atlas: ta };
}

function sampleWorldVertices(data, animName, t) {
  const sk = new sp38.Skeleton(data);
  sk.setToSetupPose();
  const anim = data.findAnimation(animName);
  assert.ok(anim, `Missing animation: ${animName}`);
  anim.apply(sk, 0, t, true, [], 1, base.MixBlend.setup, base.MixDirection.mixIn);
  sk.updateWorldTransform();
  const pts = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const slot of sk.drawOrder) {
    const att = slot.getAttachment();
    if (!att) continue;
    let v;
    let n;
    if (att.worldVerticesLength) {
      n = att.worldVerticesLength;
      v = new Float32Array(n);
      att.computeWorldVertices(slot, 0, n, v, 0, 2);
    } else if (att.computeWorldVertices) {
      n = 8;
      v = new Float32Array(8);
      att.computeWorldVertices(slot.bone, v, 0, 2);
    } else {
      continue;
    }
    for (let i = 0; i < n; i += 2) {
      const x = v[i];
      const y = v[i + 1];
      pts.push(x, y);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return { pts, minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY, skeleton: sk };
}

// -----------------------------------------------------------------------------
// Part 1: Castorice (`hsr-castorice`) Spine 3.8 conversion, scaling & combat clips
// -----------------------------------------------------------------------------
function buildCastoriceRig() {
  const srcAtlas = readFileSync(path.join(SRC_DIR, 'xiadie.atlas'), 'utf8');
  const origJson = JSON.parse(readFileSync(path.join(SRC_DIR, 'xiadie.json'), 'utf8'));

  // Strip Spine 4.x `inherit` timeline keys from a clean reference copy for comparison
  const refJson = structuredClone(origJson);
  for (const b of Object.values(refJson.animations['待机'].bones || {})) delete b.inherit;
  const origRt = loadRuntime38(refJson, srcAtlas, 473, 1291);
  const origT0 = sampleWorldVertices(origRt.data, '待机', 0);

  const SCALE = 2.4;
  // In Pixi Y-down space, origT0.maxY (+28.28) is feet position. Shifting Spine root.y by +origT0.maxY * SCALE places feet at y = 0.
  const shiftYUp = Math.round(origT0.maxY * SCALE * 100) / 100;

  const rig = structuredClone(refJson);
  rig.skeleton = {
    ...rig.skeleton,
    spine: '3.8.99',
    x: -165,
    y: -5,
    width: 310,
    height: 430,
  };

  for (const bone of rig.bones) {
    if (bone.name === 'root') {
      bone.scaleX = (bone.scaleX ?? 1) * SCALE;
      bone.scaleY = (bone.scaleY ?? 1) * SCALE;
      bone.y = shiftYUp;
    } else if (['onlyTranslation', 'noScale', 'noScaleOrReflection'].includes(bone.transform)) {
      bone.scaleX = (bone.scaleX ?? 1) * SCALE;
      bone.scaleY = (bone.scaleY ?? 1) * SCALE;
    }
  }

  // Normalize idle clip name & strip unsupported timeline categories if any
  const idleClip = rig.animations['待机'];
  delete rig.animations['待机'];

  // Verify idle bone scaling does not have `scale` tracks that override co-scaled bones unexpectedly
  for (const boneName of ['st身体6', 's手掌1', 's手掌2']) {
    if (idleClip.bones?.[boneName]?.scale) {
      idleClip.bones[boneName].scale = idleClip.bones[boneName].scale.map((k) => ({
        ...k,
        x: (k.x ?? 1) * SCALE,
        y: (k.y ?? 1) * SCALE,
      }));
    }
  }

  rig.events = { ...(rig.events || {}), OnAttack: {} };

  rig.animations = {
    Idle: idleClip,
    Start: {
      bones: {
        root: {
          translate: [
            { time: 0, x: 0, y: 42 },
            { time: 0.25, x: 0, y: -4 },
            { time: 0.5, x: 0, y: 0 },
          ],
        },
        st身体: {
          rotate: [
            { time: 0, angle: 6 },
            { time: 0.25, angle: -4 },
            { time: 0.5, angle: 0 },
          ],
        },
      },
    },
    Attack: {
      bones: {
        st身体: {
          translate: [
            { time: 0, x: 0, y: 0 },
            { time: 0.16, x: -10, y: -4 },
            { time: 0.28, x: 24, y: 8 },
            { time: 0.45, x: 14, y: 3 },
            { time: 0.72, x: 0, y: 0 },
          ],
          rotate: [
            { time: 0, angle: 0 },
            { time: 0.16, angle: 12 },
            { time: 0.28, angle: -18 },
            { time: 0.72, angle: 0 },
          ],
        },
        st身体3: {
          rotate: [
            { time: 0, angle: 0 },
            { time: 0.16, angle: 10 },
            { time: 0.28, angle: -14 },
            { time: 0.72, angle: 0 },
          ],
        },
        t头: {
          rotate: [
            { time: 0, angle: 0 },
            { time: 0.16, angle: -6 },
            { time: 0.28, angle: 8 },
            { time: 0.72, angle: 0 },
          ],
        },
        target1: {
          translate: [
            { time: 0, x: 0, y: 0 },
            { time: 0.15, x: -28, y: 32 },
            { time: 0.28, x: 75, y: 18 },
            { time: 0.48, x: 45, y: 8 },
            { time: 0.72, x: 0, y: 0 },
          ],
        },
        target2: {
          translate: [
            { time: 0, x: 0, y: 0 },
            { time: 0.15, x: -16, y: 20 },
            { time: 0.28, x: 42, y: 24 },
            { time: 0.72, x: 0, y: 0 },
          ],
        },
        s大臂1: {
          rotate: [
            { time: 0, angle: 0 },
            { time: 0.15, angle: 34 },
            { time: 0.28, angle: -42 },
            { time: 0.72, angle: 0 },
          ],
        },
      },
      events: [{ time: 0.28, name: 'OnAttack' }],
    },
    Skill_1_Begin: {
      bones: {
        st身体: {
          translate: [
            { time: 0, x: 0, y: 0 },
            { time: 0.35, x: 0, y: 14 },
          ],
          rotate: [
            { time: 0, angle: 0 },
            { time: 0.35, angle: 8 },
          ],
        },
        target1: {
          translate: [
            { time: 0, x: 0, y: 0 },
            { time: 0.35, x: 24, y: 58 },
          ],
        },
        target2: {
          translate: [
            { time: 0, x: 0, y: 0 },
            { time: 0.35, x: -18, y: 52 },
          ],
        },
      },
    },
    Skill_1_Loop: {
      bones: {
        st身体: {
          translate: [
            { time: 0, x: 0, y: 14 },
            { time: 0.5, x: 0, y: 22 },
            { time: 1.0, x: 0, y: 14 },
          ],
          rotate: [
            { time: 0, angle: 8 },
            { time: 0.5, angle: 4 },
            { time: 1.0, angle: 8 },
          ],
        },
        target1: {
          translate: [
            { time: 0, x: 24, y: 58 },
            { time: 0.5, x: 34, y: 66 },
            { time: 1.0, x: 24, y: 58 },
          ],
        },
        target2: {
          translate: [
            { time: 0, x: -18, y: 52 },
            { time: 0.5, x: -24, y: 60 },
            { time: 1.0, x: -18, y: 52 },
          ],
        },
      },
    },
    Skill_1_End: {
      bones: {
        st身体: {
          translate: [
            { time: 0, x: 0, y: 14 },
            { time: 0.35, x: 0, y: 0 },
          ],
          rotate: [
            { time: 0, angle: 8 },
            { time: 0.35, angle: 0 },
          ],
        },
        target1: {
          translate: [
            { time: 0, x: 24, y: 58 },
            { time: 0.35, x: 0, y: 0 },
          ],
        },
        target2: {
          translate: [
            { time: 0, x: -18, y: 52 },
            { time: 0.35, x: 0, y: 0 },
          ],
        },
      },
    },
    Die: {
      bones: {
        root: {
          translate: [
            { time: 0, x: 0, y: 0 },
            { time: 0.55, x: 0, y: -30 },
          ],
          rotate: [
            { time: 0, angle: 0 },
            { time: 0.55, angle: -42 },
          ],
        },
        t头: {
          rotate: [
            { time: 0, angle: 0 },
            { time: 0.55, angle: -24 },
          ],
        },
      },
    },
  };

  const workJsonPath = path.join(WORK_DIR, 'castorice.json');
  const outSkelPath = path.join(CASTORICE_OUT, 'castorice.skel');
  const outAtlasPath = path.join(CASTORICE_OUT, 'castorice.atlas');
  const outPngPath = path.join(CASTORICE_OUT, 'castorice.png');

  writeFileSync(workJsonPath, JSON.stringify(rig), 'utf8');
  execFileSync(process.execPath, [exporter, workJsonPath, outSkelPath], { stdio: 'inherit' });
  copyFileSync(path.join(SRC_DIR, 'xiadie.png'), outPngPath);
  const outAtlasText = srcAtlas.replace(/^xiadie\.png/m, 'castorice.png');
  writeFileSync(outAtlasPath, outAtlasText, 'utf8');

  const skelBytes = readFileSync(outSkelPath);
  const skelMeta = parseSkel(skelBytes);
  const parsedAtlas = parseAtlas(outAtlasText);
  const regionCount = parsedAtlas.pages.reduce((s, p) => s + p.regions.length, 0);
  assert.ok(parsedAtlas.pages.length >= 1 && regionCount === 41);

  const scaledRt = loadRuntime38(new Uint8Array(skelBytes), outAtlasText, 473, 1291);
  let maxErr = 0;
  for (const t of [0, 1.5, 4.0]) {
    const a = sampleWorldVertices(origRt.data, '待机', t);
    const b = sampleWorldVertices(scaledRt.data, 'Idle', t);
    assert.equal(a.pts.length, b.pts.length);
    for (let i = 0; i < a.pts.length; i += 2) {
      const errX = Math.abs(b.pts[i] - a.pts[i] * SCALE);
      const errY = Math.abs(b.pts[i + 1] - (a.pts[i + 1] * SCALE - shiftYUp));
      maxErr = Math.max(maxErr, errX, errY);
    }
  }
  assert.ok(maxErr < 0.05, `Castorice vertex error too high: ${maxErr}`);

  const idleSample = sampleWorldVertices(scaledRt.data, 'Idle', 0);
  assert.ok(idleSample.height >= 400 && idleSample.height <= 450, `Unexpected idle height ${idleSample.height}`);

  // Verify Attack bone displacement at 0.28s
  const sk0 = sampleWorldVertices(scaledRt.data, 'Attack', 0).skeleton.findBone('s手掌1');
  const skHit = sampleWorldVertices(scaledRt.data, 'Attack', 0.28).skeleton.findBone('s手掌1');
  const delta = Math.hypot(skHit.worldX - sk0.worldX, skHit.worldY - sk0.worldY);
  assert.ok(delta > 15, `Castorice hand swing delta too small: ${delta}`);

  console.log(
    `[hsr-castorice] built castorice.skel (v=${skelMeta.version}, idleH=${idleSample.height.toFixed(1)}, feetY=${idleSample.maxY.toFixed(1)}, err=${maxErr.toFixed(5)}, clips=${skelMeta.animations.length}, verifyDelta=${delta.toFixed(1)}px, regions=${regionCount})`,
  );
}

// -----------------------------------------------------------------------------
// Part 2: Pollux (`token_x_hsr_castorice_pollux`) articulated Spine 3.8 dragon
// -----------------------------------------------------------------------------
function buildPolluxRig() {
  const W = 512;
  const H = 512;
  const buf = Buffer.alloc(W * H * 4);

  // 1) wing_back (16, 16, 180 x 210): spectral indigo-violet wing membrane + bone ribs
  paintRegion(buf, W, H, 16, 16, 180, 210, (x, y) => {
    const membrane = [
      [158, 178],
      [124, 96],
      [56, 20],
      [12, 46],
      [34, 108],
      [18, 168],
      [78, 152],
      [112, 192],
    ];
    if (!pointInPoly(x, y, membrane)) return [0, 0, 0, 0];
    const dStrut1 = distSeg(x, y, 156, 174, 56, 20);
    const dStrut2 = distSeg(x, y, 126, 144, 14, 52);
    const dStrut3 = distSeg(x, y, 134, 164, 24, 158);
    const dEdge = polyMinEdgeDist(x, y, membrane);
    if (dStrut1 < 4.5 || dStrut2 < 3.6 || dStrut3 < 3.2) return [132, 102, 198, 250];
    if (dEdge < 3) return [192, 132, 255, 225];
    const t = Math.max(0, Math.min(1, y / 210));
    return [92 + 54 * t, 46 + 40 * (1 - t), 156 + 68 * t, 188];
  });

  // 2) wing_front (210, 16, 195 x 220): foreground skeletal dragon wing with luminous amethyst feather veins
  paintRegion(buf, W, H, 210, 16, 195, 220, (x, y) => {
    const poly = [
      [22, 186],
      [58, 92],
      [148, 14],
      [182, 54],
      [154, 118],
      [172, 186],
      [112, 166],
      [66, 204],
    ];
    if (!pointInPoly(x, y, poly)) return [0, 0, 0, 0];
    const s1 = distSeg(x, y, 24, 184, 148, 16);
    const s2 = distSeg(x, y, 52, 142, 178, 56);
    const s3 = distSeg(x, y, 42, 168, 168, 182);
    const edge = polyMinEdgeDist(x, y, poly);
    if (s1 < 5.5 || s2 < 4.0 || s3 < 3.6) return [214, 198, 238, 255];
    if (edge < 3.2) return [228, 158, 255, 240];
    const glow = Math.max(0, 1 - Math.hypot(x - 108, y - 110) / 110);
    return [112 + 88 * glow, 52 + 64 * glow, 196 + 52 * glow, 216];
  });

  // 3) torso (16, 242, 176 x 146): obsidian ribcage around glowing nether-core heart
  paintRegion(buf, W, H, 16, 242, 176, 146, (x, y) => {
    const cx = x - 88;
    const cy = y - 66;
    const r = Math.hypot(cx / 76, cy / 56);
    const core = Math.hypot(cx + 8, cy);
    const spineArc = Math.abs(cy + 36 - 0.008 * cx * cx);
    // Curved ribs along underside
    let onRib = false;
    for (let rx = -48; rx <= 48; rx += 22) {
      if (distSeg(cx, cy, rx, -24, rx - 8, 42) < 5.5 && Math.abs(cx) < 68) onRib = true;
    }
    if (spineArc < 12 && Math.abs(cx) < 82) {
      const ridge = Math.sin((cx + 82) * 0.22) * 5;
      if (spineArc < 9 + ridge) return [42, 34, 58, 255];
    }
    if (core < 26) {
      const k = 1 - core / 26;
      return [244 * k + 185 * (1 - k), 140 * k + 65 * (1 - k), 255, 255];
    }
    if (onRib) return [224, 214, 236, 255];
    if (r < 0.88) {
      const aura = Math.max(0, 1 - core / 65);
      return [76 + 120 * aura, 42 + 48 * aura, 118 + 110 * aura, 215];
    }
    return [0, 0, 0, 0];
  });

  // 4) neck (210, 252, 96 x 64): armored dragon neck plates
  paintRegion(buf, W, H, 210, 252, 96, 64, (x, y) => {
    const poly = [
      [6, 46],
      [24, 16],
      [84, 8],
      [90, 38],
      [72, 54],
      [14, 56],
    ];
    if (!pointInPoly(x, y, poly)) return [0, 0, 0, 0];
    const edge = polyMinEdgeDist(x, y, poly);
    if (edge < 2.8) return [218, 206, 235, 255];
    const stripe = (x + y * 0.4) % 22 < 6;
    return stripe ? [154, 98, 224, 255] : [48, 38, 66, 255];
  });

  // 5) head (210, 326, 152 x 108): horned skeletal skull with glowing magenta eye slit
  paintRegion(buf, W, H, 210, 326, 152, 108, (x, y) => {
    const skull = [
      [14, 52],
      [36, 24],
      [84, 18],
      [142, 48],
      [134, 72],
      [92, 74],
      [68, 92],
      [22, 82],
    ];
    const hornTop = [
      [54, 26],
      [8, 6],
      [28, 34],
    ];
    const crest = [
      [78, 22],
      [30, 8],
      [52, 32],
    ];
    const inSkull = pointInPoly(x, y, skull);
    const inHorn = pointInPoly(x, y, hornTop) || pointInPoly(x, y, crest);
    if (!inSkull && !inHorn) return [0, 0, 0, 0];
    if (inHorn && !inSkull) return [124, 84, 192, 255];
    // Glowing eye socket
    const eyeD = Math.hypot((x - 94) / 14, (y - 46) / 6.5);
    if (eyeD < 1) {
      const k = 1 - eyeD;
      return [255, 118 + 115 * k, 226 + 29 * k, 255];
    }
    const edge = polyMinEdgeDist(x, y, skull);
    if (edge < 2.5) return [48, 34, 68, 255];
    // Nasal / bone plating highlights
    const hi = y < 48 ? 14 : -10;
    return [224 + hi, 216 + hi, 234 + hi, 255];
  });

  // 6) jaw (374, 336, 112 x 52): articulated mandible with fangs
  paintRegion(buf, W, H, 374, 336, 112, 52, (x, y) => {
    const poly = [
      [8, 18],
      [42, 12],
      [104, 18],
      [92, 38],
      [36, 44],
      [10, 32],
    ];
    if (!pointInPoly(x, y, poly)) return [0, 0, 0, 0];
    if (y < 20 && x > 56 && x < 98 && (x - 56) % 14 < 7) return [248, 244, 255, 255];
    const edge = polyMinEdgeDist(x, y, poly);
    return edge < 2.5 ? [42, 30, 62, 255] : [184, 170, 206, 255];
  });

  // 7) tail_base (320, 248, 148 x 64): skeletal vertebral tail segment
  paintRegion(buf, W, H, 320, 248, 148, 64, (x, y) => {
    const poly = [
      [14, 24],
      [136, 14],
      [142, 42],
      [18, 52],
    ];
    if (!pointInPoly(x, y, poly)) return [0, 0, 0, 0];
    const seg = Math.floor(x / 26);
    const localX = x - seg * 26;
    if (localX > 20) return [196, 112, 255, 245];
    if (y < 22 && localX > 6 && localX < 16) return [124, 88, 184, 255];
    return [56, 42, 76, 255];
  });

  // 8) tail_tip (20, 408, 168 x 78): scythe-tipped dragon tail blade
  paintRegion(buf, W, H, 20, 408, 168, 78, (x, y) => {
    const blade = [
      [156, 36],
      [84, 14],
      [10, 38],
      [78, 64],
      [148, 48],
    ];
    if (!pointInPoly(x, y, blade)) return [0, 0, 0, 0];
    const edge = polyMinEdgeDist(x, y, blade);
    if (edge < 4.5) return [214, 134, 255, 250];
    return [78, 48, 128, 255];
  });

  const outPng = path.join(POLLUX_OUT, 'pollux.png');
  const outAtlas = path.join(POLLUX_OUT, 'pollux.atlas');
  const outSkel = path.join(POLLUX_OUT, 'pollux.skel');
  const workJson = path.join(WORK_DIR, 'pollux.json');

  writePngBuffer(outPng, W, H, buf);

  const atlasText = [
    'pollux.png',
    'size:512,512',
    'format:RGBA8888',
    'filter:Linear,Linear',
    'repeat:none',
    'wing_back',
    '  rotate: false',
    '  xy: 16, 16',
    '  size: 180, 210',
    '  orig: 180, 210',
    '  offset: 0, 0',
    '  index: -1',
    'wing_front',
    '  rotate: false',
    '  xy: 210, 16',
    '  size: 195, 220',
    '  orig: 195, 220',
    '  offset: 0, 0',
    '  index: -1',
    'torso',
    '  rotate: false',
    '  xy: 16, 242',
    '  size: 176, 146',
    '  orig: 176, 146',
    '  offset: 0, 0',
    '  index: -1',
    'neck',
    '  rotate: false',
    '  xy: 210, 252',
    '  size: 96, 64',
    '  orig: 96, 64',
    '  offset: 0, 0',
    '  index: -1',
    'head',
    '  rotate: false',
    '  xy: 210, 326',
    '  size: 152, 108',
    '  orig: 152, 108',
    '  offset: 0, 0',
    '  index: -1',
    'jaw',
    '  rotate: false',
    '  xy: 374, 336',
    '  size: 112, 52',
    '  orig: 112, 52',
    '  offset: 0, 0',
    '  index: -1',
    'tail_base',
    '  rotate: false',
    '  xy: 320, 248',
    '  size: 148, 64',
    '  orig: 148, 64',
    '  offset: 0, 0',
    '  index: -1',
    'tail_tip',
    '  rotate: false',
    '  xy: 20, 408',
    '  size: 168, 78',
    '  orig: 168, 78',
    '  offset: 0, 0',
    '  index: -1',
    '',
  ].join('\n');
  writeFileSync(outAtlas, atlasText, 'utf8');

  const qm = (name, x, y, w, h) => ({
    type: 'mesh',
    path: name,
    uvs: [0, 0, 1, 0, 1, 1, 0, 1],
    triangles: [0, 1, 2, 2, 3, 0],
    vertices: [x - w / 2, y + h / 2, x + w / 2, y + h / 2, x + w / 2, y - h / 2, x - w / 2, y - h / 2],
    hull: 4,
  });

  const rig = {
    skeleton: { hash: 'pollux38drg', spine: '3.8.99', x: -240, y: -10, width: 460, height: 400 },
    bones: [
      { name: 'root', scaleX: 1, scaleY: 1 },
      { name: 'body', parent: 'root', x: 0, y: 175, length: 120 },
      { name: 'tail1', parent: 'body', x: -64, y: -8, rotation: -12, length: 120 },
      { name: 'tail2', parent: 'tail1', x: -116, y: 4, rotation: 10, length: 130 },
      { name: 'wing_back', parent: 'body', x: 8, y: 38, rotation: 8, length: 160 },
      { name: 'wing_front', parent: 'body', x: -12, y: 34, rotation: -6, length: 175 },
      { name: 'neck', parent: 'body', x: 64, y: 24, rotation: 18, length: 78 },
      { name: 'head', parent: 'neck', x: 66, y: 12, rotation: -14, length: 125 },
      { name: 'jaw', parent: 'head', x: 34, y: -22, rotation: -8, length: 85 },
    ],
    slots: [
      { name: 'wing_back', bone: 'wing_back', attachment: 'wing_back' },
      { name: 'tail2', bone: 'tail2', attachment: 'tail_tip' },
      { name: 'tail1', bone: 'tail1', attachment: 'tail_base' },
      { name: 'torso', bone: 'body', attachment: 'torso' },
      { name: 'neck', bone: 'neck', attachment: 'neck' },
      { name: 'jaw', bone: 'jaw', attachment: 'jaw' },
      { name: 'head', bone: 'head', attachment: 'head' },
      { name: 'wing_front', bone: 'wing_front', attachment: 'wing_front' },
    ],
    skins: [
      {
        name: 'default',
        attachments: {
          wing_back: { wing_back: qm('wing_back', -45, 65, 180, 210) },
          tail2: { tail_tip: qm('tail_tip', -58, 0, 168, 78) },
          tail1: { tail_base: qm('tail_base', -56, 0, 148, 64) },
          torso: { torso: qm('torso', 0, 0, 176, 146) },
          neck: { neck: qm('neck', 32, 4, 96, 64) },
          jaw: { jaw: qm('jaw', 40, -6, 112, 52) },
          head: { head: qm('head', 42, 12, 152, 108) },
          wing_front: { wing_front: qm('wing_front', -55, 74, 195, 220) },
        },
      },
    ],
    events: { OnAttack: {} },
    animations: {
      Idle: {
        bones: {
          body: {
            translate: [
              { time: 0, x: 0, y: 0 },
              { time: 1.2, x: 0, y: 14 },
              { time: 2.4, x: 0, y: 0 },
            ],
            rotate: [
              { time: 0, angle: -2 },
              { time: 1.2, angle: 3 },
              { time: 2.4, angle: -2 },
            ],
          },
          wing_front: {
            rotate: [
              { time: 0, angle: -8 },
              { time: 1.2, angle: 22 },
              { time: 2.4, angle: -8 },
            ],
          },
          wing_back: {
            rotate: [
              { time: 0, angle: 6 },
              { time: 1.2, angle: -18 },
              { time: 2.4, angle: 6 },
            ],
          },
          head: {
            rotate: [
              { time: 0, angle: 2 },
              { time: 1.2, angle: -4 },
              { time: 2.4, angle: 2 },
            ],
          },
          jaw: {
            rotate: [
              { time: 0, angle: -4 },
              { time: 1.2, angle: -12 },
              { time: 2.4, angle: -4 },
            ],
          },
          tail1: {
            rotate: [
              { time: 0, angle: -4 },
              { time: 1.2, angle: 6 },
              { time: 2.4, angle: -4 },
            ],
          },
          tail2: {
            rotate: [
              { time: 0, angle: -6 },
              { time: 1.2, angle: 10 },
              { time: 2.4, angle: -6 },
            ],
          },
        },
      },
      Start: {
        bones: {
          body: {
            translate: [
              { time: 0, x: 0, y: 90 },
              { time: 0.35, x: 0, y: -10 },
              { time: 0.6, x: 0, y: 0 },
            ],
          },
          wing_front: {
            rotate: [
              { time: 0, angle: 34 },
              { time: 0.4, angle: -14 },
              { time: 0.6, angle: 0 },
            ],
          },
        },
      },
      Attack: {
        bones: {
          body: {
            translate: [
              { time: 0, x: 0, y: 0 },
              { time: 0.14, x: -24, y: 12 },
              { time: 0.28, x: 46, y: -6 },
              { time: 0.72, x: 0, y: 0 },
            ],
            rotate: [
              { time: 0, angle: 0 },
              { time: 0.14, angle: 12 },
              { time: 0.28, angle: -16 },
              { time: 0.72, angle: 0 },
            ],
          },
          neck: {
            rotate: [
              { time: 0, angle: 0 },
              { time: 0.14, angle: 18 },
              { time: 0.28, angle: -24 },
              { time: 0.72, angle: 0 },
            ],
          },
          jaw: {
            rotate: [
              { time: 0, angle: 0 },
              { time: 0.22, angle: -34 },
              { time: 0.32, angle: 4 },
              { time: 0.72, angle: 0 },
            ],
          },
          wing_front: {
            rotate: [
              { time: 0, angle: 0 },
              { time: 0.14, angle: 28 },
              { time: 0.28, angle: -26 },
              { time: 0.72, angle: 0 },
            ],
          },
        },
        events: [{ time: 0.28, name: 'OnAttack' }],
      },
      Skill_1_Begin: {
        bones: {
          body: {
            translate: [
              { time: 0, x: 0, y: 0 },
              { time: 0.35, x: -16, y: 24 },
            ],
            rotate: [
              { time: 0, angle: 0 },
              { time: 0.35, angle: 14 },
            ],
          },
          jaw: {
            rotate: [
              { time: 0, angle: 0 },
              { time: 0.35, angle: -36 },
            ],
          },
        },
      },
      Skill_1_Loop: {
        bones: {
          body: {
            translate: [
              { time: 0, x: -16, y: 24 },
              { time: 0.5, x: 18, y: 28 },
              { time: 1.0, x: -16, y: 24 },
            ],
          },
          jaw: {
            rotate: [
              { time: 0, angle: -36 },
              { time: 0.5, angle: -42 },
              { time: 1.0, angle: -36 },
            ],
          },
          wing_front: {
            rotate: [
              { time: 0, angle: -18 },
              { time: 0.5, angle: 26 },
              { time: 1.0, angle: -18 },
            ],
          },
        },
      },
      Skill_1_End: {
        bones: {
          body: {
            translate: [
              { time: 0, x: -16, y: 24 },
              { time: 0.35, x: 0, y: 0 },
            ],
            rotate: [
              { time: 0, angle: 14 },
              { time: 0.35, angle: 0 },
            ],
          },
          jaw: {
            rotate: [
              { time: 0, angle: -36 },
              { time: 0.35, angle: 0 },
            ],
          },
        },
      },
      Die: {
        bones: {
          body: {
            translate: [
              { time: 0, x: 0, y: 0 },
              { time: 0.65, x: 0, y: -115 },
            ],
            rotate: [
              { time: 0, angle: 0 },
              { time: 0.65, angle: -24 },
            ],
          },
          wing_front: {
            rotate: [
              { time: 0, angle: 0 },
              { time: 0.65, angle: -38 },
            ],
          },
        },
      },
    },
  };

  writeFileSync(workJson, JSON.stringify(rig), 'utf8');
  execFileSync(process.execPath, [exporter, workJson, outSkel], { stdio: 'inherit' });

  const skelBytes = readFileSync(outSkel);
  const skelMeta = parseSkel(skelBytes);
  const parsedAtlas = parseAtlas(atlasText);
  const regionCount = parsedAtlas.pages.reduce((s, p) => s + p.regions.length, 0);
  assert.ok(parsedAtlas.pages.length >= 1 && regionCount === 8);

  const rt = loadRuntime38(new Uint8Array(skelBytes), atlasText, W, H);
  const idleSample = sampleWorldVertices(rt.data, 'Idle', 0);
  assert.ok(idleSample.height >= 260 && idleSample.height <= 460, `Unexpected Pollux idleH=${idleSample.height}`);

  console.log(
    `[hsr-castorice] built pollux.skel (v=${skelMeta.version}, idleH=${idleSample.height.toFixed(1)}, clips=${skelMeta.animations.length}, regions=${regionCount})`,
  );
}

buildCastoriceRig();
buildPolluxRig();
