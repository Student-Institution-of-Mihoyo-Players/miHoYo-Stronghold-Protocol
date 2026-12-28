// Convert a Spine 4.2 JSON skeleton to a Spine 4.1 binary skeleton the client runtime can read.
// Physics constraints do not exist in 4.1. They are dropped here and build-media.mjs keys a small sway instead.
import assert from 'node:assert/strict';

class Writer {
  constructor() {
    this.parts = [];
  }
  byte(value) {
    this.parts.push(Buffer.from([value & 255]));
  }
  bool(value) {
    this.byte(value ? 1 : 0);
  }
  uint(value) {
    assert.ok(Number.isInteger(value) && value >= 0, `bad varint ${value}`);
    const bytes = [];
    while (value > 127) {
      bytes.push((value & 127) | 128);
      value >>>= 7;
    }
    bytes.push(value);
    this.parts.push(Buffer.from(bytes));
  }
  int32(value) {
    const b = Buffer.alloc(4);
    b.writeInt32BE(value | 0);
    this.parts.push(b);
  }
  short(value) {
    const b = Buffer.alloc(2);
    b.writeInt16BE(value);
    this.parts.push(b);
  }
  float(...values) {
    const b = Buffer.alloc(values.length * 4);
    values.forEach((v, i) => {
      assert.ok(Number.isFinite(v), `bad float ${v}`);
      b.writeFloatBE(v, i * 4);
    });
    this.parts.push(b);
  }
  string(text) {
    if (text == null) return this.uint(0);
    const b = Buffer.from(text, 'utf8');
    this.uint(b.length + 1);
    this.parts.push(b);
  }
  done() {
    return Buffer.concat(this.parts);
  }
}

const INHERIT = ['normal', 'onlyTranslation', 'noRotationOrReflection', 'noScale', 'noScaleOrReflection'];
const BLEND = ['normal', 'additive', 'multiply', 'screen'];
const BONE_TIMELINES = {
  rotate: [0, ['value'], 0],
  translate: [1, ['x', 'y'], 0],
  translatex: [2, ['value'], 0],
  translatey: [3, ['value'], 0],
  scale: [4, ['x', 'y'], 1],
  scalex: [5, ['value'], 1],
  scaley: [6, ['value'], 1],
  shear: [7, ['x', 'y'], 0],
  shearx: [8, ['value'], 0],
  sheary: [9, ['value'], 0],
};
const rgba = (hex = 'ffffffff') => parseInt(hex.length === 6 ? `${hex}ff` : hex, 16);

function writeCurve(w, curve, channels) {
  if (curve === 'stepped') return w.byte(1);
  if (!Array.isArray(curve)) return w.byte(0);
  assert.equal(curve.length, 4 * channels);
  w.byte(2);
  w.float(...curve);
}
const beziers = (frames, channels) => frames.slice(0, -1).filter((f) => Array.isArray(f.curve)).length * channels;

export function encode41(doc) {
  const w = new Writer();
  const strings = [];
  const ids = new Map();
  const ref = (text) => {
    if (text == null) return 0;
    if (!ids.has(text)) {
      strings.push(text);
      ids.set(text, strings.length);
    }
    return ids.get(text);
  };
  const bone = new Map(doc.bones.map((b, i) => [b.name, i]));
  const slot = new Map(doc.slots.map((s, i) => [s.name, i]));
  const at = (map, name) => {
    assert.ok(map.has(name), `unknown reference ${name}`);
    return map.get(name);
  };
  assert.ok(!doc.path?.length, 'path constraints are not supported');
  assert.equal(doc.skins.length, 1, 'only the default skin is supported');

  for (const b of doc.bones) {
    w.string(b.name);
    if (b.parent != null) w.uint(at(bone, b.parent));
    w.float(b.rotation ?? 0, b.x ?? 0, b.y ?? 0, b.scaleX ?? 1, b.scaleY ?? 1, b.shearX ?? 0, b.shearY ?? 0);
    w.float(b.length ?? 0);
    const mode = INHERIT.indexOf(b.inherit ?? 'normal');
    assert.ok(mode >= 0);
    w.uint(mode);
    w.bool(b.skin);
  }
  w.uint(doc.slots.length);
  for (const s of doc.slots) {
    w.string(s.name);
    w.uint(at(bone, s.bone));
    w.int32(rgba(s.color));
    assert.ok(!s.dark, 'two-colour slots are not supported');
    w.int32(-1);
    w.uint(ref(s.attachment));
    w.uint(Math.max(0, BLEND.indexOf(s.blend ?? 'normal')));
  }
  // Without physics the remaining constraint orders must stay contiguous, or the runtime skips them.
  const constraints = [...(doc.ik ?? []), ...(doc.transform ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const order = new Map(constraints.map((c, i) => [c, i]));
  w.uint(doc.ik?.length ?? 0);
  for (const c of doc.ik ?? []) {
    w.string(c.name);
    w.uint(order.get(c));
    w.bool(c.skin);
    w.uint(c.bones.length);
    for (const name of c.bones) w.uint(at(bone, name));
    w.uint(at(bone, c.target));
    w.float(c.mix ?? 1, c.softness ?? 0);
    w.byte(c.bendPositive === false ? -1 : 1);
    w.bool(c.compress);
    w.bool(c.stretch);
    w.bool(c.uniform);
  }
  w.uint(doc.transform?.length ?? 0);
  for (const c of doc.transform ?? []) {
    w.string(c.name);
    w.uint(order.get(c));
    w.bool(c.skin);
    w.uint(c.bones.length);
    for (const name of c.bones) w.uint(at(bone, name));
    w.uint(at(bone, c.target));
    w.bool(c.local);
    w.bool(c.relative);
    w.float(c.rotation ?? 0, c.x ?? 0, c.y ?? 0, c.scaleX ?? 0, c.scaleY ?? 0, c.shearY ?? 0);
    const mixX = c.mixX ?? 1;
    const mixScaleX = c.mixScaleX ?? 1;
    w.float(c.mixRotate ?? 1, mixX, c.mixY ?? mixX, mixScaleX, c.mixScaleY ?? mixScaleX, c.mixShearY ?? 1);
  }
  w.uint(0); // path constraints

  const skin = Object.entries(doc.skins[0].attachments);
  w.uint(skin.length);
  for (const [slotName, attachments] of skin) {
    w.uint(at(slot, slotName));
    const entries = Object.entries(attachments);
    w.uint(entries.length);
    for (const [key, a] of entries) {
      w.uint(ref(key));
      w.uint(ref(a.name ?? key));
      const path = a.path ?? a.name ?? key;
      assert.ok(!a.sequence, 'sequences are not supported');
      const vertices = (count) => {
        const v = a.vertices;
        const weighted = v.length !== count * 2;
        w.bool(weighted);
        if (!weighted) return w.float(...v);
        let i = 0;
        for (let n = 0; n < count; n++) {
          const bones = v[i++];
          w.uint(bones);
          for (let b = 0; b < bones; b++) {
            w.uint(v[i++]);
            w.float(v[i++], v[i++], v[i++]);
          }
        }
        assert.equal(i, v.length);
      };
      switch (a.type ?? 'region') {
        case 'region':
          w.byte(0);
          w.uint(ref(path));
          w.float(a.rotation ?? 0, a.x ?? 0, a.y ?? 0, a.scaleX ?? 1, a.scaleY ?? 1, a.width, a.height);
          w.int32(rgba(a.color));
          w.bool(false);
          break;
        case 'mesh': {
          const count = a.uvs.length / 2;
          w.byte(2);
          w.uint(ref(path));
          w.int32(rgba(a.color));
          w.uint(count);
          w.float(...a.uvs);
          w.uint(a.triangles.length);
          for (const t of a.triangles) w.short(t);
          vertices(count);
          w.uint(a.hull);
          w.bool(false);
          break;
        }
        case 'clipping':
          w.byte(6);
          w.uint(at(slot, a.end));
          w.uint(a.vertexCount);
          vertices(a.vertexCount);
          break;
        default:
          throw new Error(`unsupported attachment ${a.type}`);
      }
    }
  }
  w.uint(0); // no additional skins
  const events = Object.keys(doc.events ?? {});
  w.uint(events.length);
  for (const name of events) {
    w.uint(ref(name));
    w.uint(0);
    w.float(0);
    w.string(null);
    w.string(null);
  }

  const clips = Object.entries(doc.animations);
  w.uint(clips.length);
  for (const [name, clip] of clips) {
    w.string(name);
    for (const key of Object.keys(clip))
      assert.ok(['slots', 'bones', 'events', 'deform'].includes(key), `unsupported ${key}`);
    const slots = Object.entries(clip.slots ?? {});
    const bones = Object.entries(clip.bones ?? {});
    const deform = Object.entries(clip.deform ?? {}); // slot -> attachment -> frames, default skin only
    const count = [...slots, ...bones, ...deform].reduce((n, [, t]) => n + Object.keys(t).length, 0);
    w.uint(count + Number(!!clip.events?.length));
    w.uint(slots.length);
    for (const [slotName, timelines] of slots) {
      w.uint(at(slot, slotName));
      w.uint(Object.keys(timelines).length);
      for (const [type, frames] of Object.entries(timelines)) {
        if (type === 'attachment') {
          w.byte(0);
          w.uint(frames.length);
          for (const f of frames) {
            w.float(f.time ?? 0);
            w.uint(ref(f.name));
          }
        } else if (type === 'rgba') {
          w.byte(1);
          w.uint(frames.length);
          w.uint(beziers(frames, 4));
          frames.forEach((f, i) => {
            w.float(f.time ?? 0);
            w.int32(rgba(f.color));
            if (i) writeCurve(w, frames[i - 1].curve, 4);
          });
        } else throw new Error(`unsupported slot timeline ${type}`);
      }
    }
    w.uint(bones.length);
    for (const [boneName, timelines] of bones) {
      w.uint(at(bone, boneName));
      w.uint(Object.keys(timelines).length);
      for (const [type, frames] of Object.entries(timelines)) {
        assert.ok(BONE_TIMELINES[type], `unsupported bone timeline ${type}`);
        const [id, keys, fallback] = BONE_TIMELINES[type];
        w.byte(id);
        w.uint(frames.length);
        w.uint(beziers(frames, keys.length));
        frames.forEach((f, i) => {
          w.float(f.time ?? 0, ...keys.map((k) => f[k] ?? fallback));
          if (i) writeCurve(w, frames[i - 1].curve, keys.length);
        });
      }
    }
    for (let i = 0; i < 3; i++) w.uint(0); // IK, transform, path
    w.uint(Number(deform.length > 0));
    if (deform.length) {
      w.uint(0); // the default skin
      w.uint(deform.length);
      for (const [slotName, attachments] of deform) {
        w.uint(at(slot, slotName));
        w.uint(Object.keys(attachments).length);
        for (const [key, frames] of Object.entries(attachments)) {
          w.uint(ref(key));
          w.byte(0);
          w.uint(frames.length);
          w.uint(beziers(frames, 1));
          frames.forEach((f, i) => {
            w.float(f.time ?? 0);
            if (i) writeCurve(w, frames[i - 1].curve, 1);
            const v = f.vertices ?? [];
            w.uint(v.length);
            if (!v.length) return;
            w.uint(f.offset ?? 0);
            w.float(...v);
          });
        }
      }
    }
    w.uint(0); // draw order
    w.uint(clip.events?.length ?? 0);
    for (const e of clip.events ?? []) {
      w.float(e.time ?? 0);
      w.uint(events.indexOf(e.name));
      w.uint(0);
      w.float(0);
      w.bool(false);
    }
  }

  const head = new Writer();
  head.int32(0);
  head.int32(1);
  head.string('4.1.24');
  const s = doc.skeleton;
  head.float(s.x, s.y, s.width, s.height);
  head.bool(false);
  head.uint(strings.length);
  for (const text of strings) head.string(text);
  head.uint(doc.bones.length);
  return Buffer.concat([head.done(), w.done()]);
}
