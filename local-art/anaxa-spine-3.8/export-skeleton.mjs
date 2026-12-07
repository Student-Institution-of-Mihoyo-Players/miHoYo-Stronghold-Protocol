// Local authoring export for the supplied HSR 3.8 rigs.
// Binary layout follows the installed @pixi-spine/runtime-3.8 SkeletonBinary reader.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node export-skeleton.mjs <rig.json> <rig.skel>');
const rig = JSON.parse(readFileSync(input, 'utf8'));
assert.match(rig.skeleton.spine, /^3\.8/);
assert.deepEqual(
  rig.skins.map(({ name }) => name),
  ['default'],
);
assert.equal(rig.path?.length ?? 0, 0);

const chunks = [];
const strings = new Map();
const byte = (value) => chunks.push(Buffer.from([value]));
function uint(value) {
  assert.ok(Number.isInteger(value) && value >= 0);
  while (value > 127) {
    byte((value & 127) | 128);
    value >>>= 7;
  }
  byte(value);
}
function floats(...values) {
  const buffer = Buffer.alloc(values.length * 4);
  for (const [i, value] of values.entries()) buffer.writeFloatBE(value, i * 4);
  chunks.push(buffer);
}
function string(value) {
  if (value == null) return uint(0);
  const buffer = Buffer.from(value, 'utf8');
  uint(buffer.length + 1);
  chunks.push(buffer);
}
function ref(value) {
  if (value == null) return uint(0);
  if (!strings.has(value)) strings.set(value, strings.size + 1);
  uint(strings.get(value));
}
function color(value = 'ffffffff') {
  assert.match(value, /^[a-f0-9]{8}$/i);
  chunks.push(Buffer.from(value, 'hex'));
}
function list(values, write) {
  uint(values.length);
  values.forEach(write);
}
function entries(object, write) {
  list(Object.entries(object ?? {}), ([name, value]) => write(name, value));
}
function index(values, value) {
  const i = values.indexOf(value);
  assert.ok(i >= 0, `Unknown Spine name: ${value}`);
  uint(i);
}
const bone = (name) =>
  index(
    rig.bones.map((b) => b.name),
    name,
  );
const slot = (name) =>
  index(
    rig.slots.map((s) => s.name),
    name,
  );
const attachment = (value) => (value == null ? uint(0) : ref(value));
const ik = (name) =>
  index(
    (rig.ik ?? []).map((constraint) => constraint.name),
    name,
  );
const boneTimelines = ['rotate', 'translate', 'scale', 'shear'];

list(rig.bones, (b, i) => {
  string(b.name);
  if (i) bone(b.parent);
  floats(
    b.rotation ?? 0,
    b.x ?? 0,
    b.y ?? 0,
    b.scaleX ?? 1,
    b.scaleY ?? 1,
    b.shearX ?? 0,
    b.shearY ?? 0,
    b.length ?? 0,
  );
  index(
    ['normal', 'onlyTranslation', 'noRotationOrReflection', 'noScale', 'noScaleOrReflection'],
    b.transform ?? 'normal',
  );
  byte(!!b.skin);
});
list(rig.slots, (s) => {
  string(s.name);
  bone(s.bone);
  color(s.color);
  color(s.dark ? `ff${s.dark}` : 'ffffffff');
  attachment(s.attachment);
  index(['normal', 'additive', 'multiply', 'screen'], s.blend ?? 'normal');
});
list(rig.ik ?? [], (c) => {
  string(c.name);
  uint(c.order ?? 0);
  byte(!!c.skin);
  list(c.bones, bone);
  bone(c.target);
  floats(c.mix ?? 1, c.softness ?? 0);
  byte(c.bendPositive === false ? -1 : 1);
  byte(!!c.compress);
  byte(!!c.stretch);
  byte(!!c.uniform);
});
list(rig.transform ?? [], (c) => {
  string(c.name);
  uint(c.order ?? 0);
  byte(!!c.skin);
  list(c.bones, bone);
  bone(c.target);
  byte(!!c.local);
  byte(!!c.relative);
  floats(
    c.rotation ?? 0,
    c.x ?? 0,
    c.y ?? 0,
    c.scaleX ?? 0,
    c.scaleY ?? 0,
    c.shearY ?? 0,
    c.rotateMix ?? 1,
    c.translateMix ?? 1,
    c.scaleMix ?? 1,
    c.shearMix ?? 1,
  );
});
uint(0); // Path constraints.
function vertices(values, count) {
  const weighted = values.length !== count * 2;
  byte(weighted);
  if (weighted) {
    let cursor = 0;
    for (let i = 0; i < count; i++) {
      const weights = values[cursor++];
      uint(weights);
      for (let j = 0; j < weights; j++) {
        uint(values[cursor++]);
        floats(...values.slice(cursor, cursor + 3));
        cursor += 3;
      }
    }
    assert.equal(cursor, values.length);
  } else floats(...values);
}
entries(rig.skins[0].attachments, (slotName, parts) => {
  slot(slotName);
  entries(parts, (key, part) => {
    ref(key);
    ref(part.name);
    if (!part.type || part.type === 'region') {
      byte(0);
      ref(part.path);
      floats(part.rotation ?? 0, part.x ?? 0, part.y ?? 0, part.scaleX ?? 1, part.scaleY ?? 1, part.width, part.height);
      color(part.color);
      return;
    }
    if (part.type === 'clipping') {
      byte(6);
      slot(part.end);
      uint(part.vertexCount);
      vertices(part.vertices, part.vertexCount);
      return;
    }
    assert.equal(part.type, 'mesh');
    byte(2);
    ref(part.path);
    color(part.color);
    const count = part.uvs.length / 2;
    uint(count);
    floats(...part.uvs);
    list(part.triangles, (triangle) => {
      const buffer = Buffer.alloc(2);
      buffer.writeUInt16BE(triangle);
      chunks.push(buffer);
    });
    vertices(part.vertices, count);
    uint(part.hull ?? 0);
  });
});
uint(0); // Additional skins.
const eventNames = Object.keys(rig.events ?? {});
entries(rig.events, (name, value) => {
  ref(name);
  assert.equal(value.int ?? 0, 0);
  assert.equal(value.audio, undefined);
  uint(0);
  floats(value.float ?? 0);
  string(value.string ?? '');
  string(null);
});

function curve(frame) {
  if (frame.curve === 'stepped') byte(1);
  else if (typeof frame.curve === 'number') {
    byte(2);
    floats(frame.curve, frame.c2 ?? 0, frame.c3 ?? 1, frame.c4 ?? 1);
  } else {
    assert.equal(frame.curve, undefined);
    byte(0);
  }
}
entries(rig.animations, (name, animation) => {
  string(name);
  assert.ok(Object.keys(animation).every((key) => ['slots', 'bones', 'ik', 'deform', 'events'].includes(key)));
  entries(animation.slots, (slotName, timelines) => {
    slot(slotName);
    entries(timelines, (kind, frames) => {
      assert.equal(kind, 'attachment');
      byte(0);
      list(frames, (f) => {
        floats(f.time ?? 0);
        attachment(f.name);
      });
    });
  });
  entries(animation.bones, (boneName, timelines) => {
    bone(boneName);
    entries(timelines, (kind, frames) => {
      index(boneTimelines, kind);
      list(frames, (f, i) => {
        floats(f.time ?? 0);
        if (kind === 'rotate') floats(f.angle ?? 0);
        else {
          const fallback = kind === 'scale' ? 1 : 0;
          floats(f.x ?? fallback, f.y ?? fallback);
        }
        if (i < frames.length - 1) curve(f);
      });
    });
  });
  entries(animation.ik, (name, frames) => {
    ik(name);
    list(frames, (f, i) => {
      floats(f.time ?? 0, f.mix ?? 1, f.softness ?? 0);
      byte(f.bendPositive === false ? -1 : 1);
      byte(!!f.compress);
      byte(!!f.stretch);
      if (i < frames.length - 1) curve(f);
    });
  });
  uint(0); // Transform timelines.
  uint(0); // Path timelines.
  entries(animation.deform, (skin, slots) => {
    assert.equal(skin, 'default');
    uint(0);
    entries(slots, (slotName, parts) => {
      slot(slotName);
      entries(parts, (key, frames) => {
        ref(key);
        list(frames, (f, i) => {
          floats(f.time ?? 0);
          const values = f.vertices ?? [];
          uint(values.length);
          if (values.length) {
            uint(f.offset ?? 0);
            floats(...values);
          }
          if (i < frames.length - 1) curve(f);
        });
      });
    });
  });
  uint(0); // Draw order timelines.
  list(animation.events ?? [], (event) => {
    floats(event.time ?? 0);
    index(eventNames, event.name);
    assert.equal(event.int ?? 0, 0);
    uint(0);
    floats(event.float ?? 0);
    byte(event.string !== undefined);
    if (event.string !== undefined) string(event.string);
  });
});

const body = chunks.splice(0);
const { hash, x, y, width, height } = rig.skeleton;
string(hash);
string('3.8.99');
floats(x, y, width, height);
byte(0); // No editor metadata.
list([...strings.keys()], string);
writeFileSync(output, Buffer.concat([...chunks, ...body]));
