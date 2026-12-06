// Persistent fields come from snapshots. Older recordings supply one-shot events.
import { clamp } from './limits.js';
import { gravityLensGLSL, LENS_LIMIT } from './gravityLens.js';

function arc(g, rx, ry, tilt, start, span) {
  const sinTilt = Math.sin(tilt);
  const cosTilt = Math.cos(tilt);
  const steps = Math.ceil(span * 8);
  for (let i = 0; i <= steps; i++) {
    const a = start + (span * i) / steps;
    const x = rx * Math.cos(a);
    const y = ry * Math.sin(a);
    const px = x * cosTilt - y * sinTilt;
    const py = x * sinTilt + y * cosTilt;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
}

function drawDisk(g, t, radius) {
  const tilt = -0.11;
  const horizon = radius * 0.37;
  g.beginFill(0x000000).drawCircle(0, 0, horizon).endFill();

  // A thin photon ring and the secondary images of the back of the disk.
  g.lineStyle(radius * 0.09, 0xedf1ff, 0.1);
  arc(g, radius * 0.48, radius * 0.44, tilt, Math.PI, Math.PI);
  for (let i = 0; i < 4; i++) {
    const r = radius * (0.42 + i * 0.037);
    g.lineStyle(radius * (0.036 - i * 0.007), 0xf0f3fc, 0.86 - i * 0.23);
    arc(g, r * 1.08, r * 0.98, tilt, Math.PI + 0.05, Math.PI - 0.1);
    g.lineStyle(radius * (0.021 - i * 0.004), 0xe1e7f4, 0.62 - i * 0.17);
    arc(g, r, r * 0.87, tilt, 0.14, Math.PI - 0.28);
  }
  g.lineStyle(radius * 0.011, 0xffffff, 0.58).drawCircle(0, 0, horizon * 1.035);

  // Inclination compresses the direct image into a narrow band in front of the shadow.
  g.lineStyle(radius * 0.11, 0xfff6e8, 0.12);
  arc(g, radius * 0.82, radius * 0.087, tilt, 0.04, Math.PI - 0.08);
  for (let i = 11; i >= 0; i--) {
    const r = radius * (0.45 + i * 0.047);
    const brightness = 0.95 - i * 0.065;
    g.lineStyle(radius * 0.023, i < 6 ? 0xfff8eb : 0xb4bdcc, brightness * 0.55);
    arc(g, r, r * 0.105, tilt, 0, Math.PI);
    g.lineStyle(radius * 0.011, 0xffffff, brightness);
    arc(g, r, r * 0.105, tilt, (t * (2.2 - i * 0.1) + i * 1.97) % Math.PI, 0.52);
  }
}

const pixiLensFragment = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform highp vec4 inputSize;
uniform vec4 inputClamp;
${gravityLensGLSL}
void main() {
  vec2 pixel = vTextureCoord * inputSize.xy;
  vec2 source = lensSource(pixel) * inputSize.zw;
  gl_FragColor = texture2D(uSampler, clamp(source, inputClamp.xy, inputClamp.zw));
}
`;

export class BlackHoles {
  constructor(ctx, groundZ) {
    this.ctx = ctx;
    this.groundZ = groundZ;
    this.fields = new Map();
    this.snapshotFields = undefined;
    this.lenses = new Float32Array(LENS_LIMIT * 4);
    this.activeLenses = 0;
    this.filter = null;
    this.p = { x: 0, y: 0, s: 0, depth: 0 };
    this.q = { x: 0, y: 0, s: 0, depth: 0 };
  }

  spawn(x, y, z, radius, duration, start) {
    if (!(duration > 0 && radius > 0)) return;
    this.addField(Symbol(), x, y, z, radius, start, start + duration);
  }

  addField(id, x, y, z, radius, start, end) {
    const { P, layers } = this.ctx;
    const range = new P.Graphics();
    layers.groundFx.addChild(range);
    this.fields.set(id, { x, y, z, radius, start, end, disc: null, range });
  }

  sync(fields) {
    if (fields === this.snapshotFields) return;
    this.snapshotFields = fields;
    const ids = new Set();
    for (const [id, x, y, radius, start, end] of fields ?? []) {
      ids.add(id);
      const existing = this.fields.get(id);
      if (existing) existing.end = end;
      else this.addField(id, x, y, this.groundZ(x, y), radius, start, end);
    }
    for (const [id, field] of this.fields) {
      if (typeof id === 'number' && !ids.has(id)) this.destroyField(id, field);
    }
  }

  update(time) {
    if (!this.fields.size && !this.activeLenses) return;
    for (const [id, field] of this.fields) {
      if (field.end <= time) this.destroyField(id, field);
    }
    this.lenses.fill(0);
    const cam = this.ctx.cam();
    const { p, q } = this;
    let lenses = 0;
    let rangesOnly = Math.max(0, this.fields.size - LENS_LIMIT);
    for (const field of this.fields.values()) {
      const age = Math.max(0, time - field.start);
      const alpha = Math.min(1, (field.end - time) / 0.4, 0.3 + age / 0.28);
      const { x, y, z, radius, range } = field;
      cam.project(x, y, z + 0.03, p);
      cam.project(x, y + radius, z + 0.03, q);
      range.position.set(p.x, p.y);
      range.alpha = Math.max(0.3, alpha);
      const width = radius * p.s,
        height = Math.max(1, p.y - q.y);
      if (width !== field.width || height !== field.height) {
        field.width = width;
        field.height = height;
        range
          .clear()
          .lineStyle(1.5, 0xd5acff, 0.63)
          .beginFill(0x5d2e8f, 0.12)
          .drawEllipse(0, 0, width, height)
          .endFill();
      }

      // Each active field keeps its ground ring. Only the newest fields draw a disk and warp the scene.
      if (rangesOnly > 0) {
        rangesOnly--;
        field.disc?.destroy();
        field.disc = null;
        field.discAge = undefined;
        continue;
      }
      if (!field.disc) {
        const { P, layers } = this.ctx;
        field.disc = new P.Graphics();
        (layers.blackHole || layers.fxNormal).addChild(field.disc);
      }
      const { disc } = field;
      disc.position.set(p.x, p.y - 1.94 * p.s);
      disc.alpha = alpha;
      const discRadius = p.s * clamp(radius * 1.02, 0.55, 1.6) * Math.min(1, 0.55 + age * 1.8);
      this.lenses.set([disc.x, disc.y, discRadius * 0.37, alpha], lenses++ * 4);
      if (field.discAge !== age || field.discRadius !== discRadius) {
        field.discAge = age;
        field.discRadius = discRadius;
        disc.clear();
        drawDisk(disc, age, discRadius);
      }
    }
    this.activeLenses = lenses;
    this.updateFilter();
  }

  updateFilter() {
    const { lensLayer, P, screenSize } = this.ctx;
    if (!lensLayer) return;
    if (!this.activeLenses) {
      lensLayer.filters = null;
      return;
    }
    if (!this.filter) {
      this.filter = new P.Filter(undefined, pixiLensFragment, {
        uViewport: new Float32Array(2),
        uLenses: this.lenses,
      });
      lensLayer.filterArea = new P.Rectangle();
    }
    const size = screenSize();
    lensLayer.filterArea.width = size.width;
    lensLayer.filterArea.height = size.height;
    this.filter.uniforms.uViewport.set([size.width, size.height]);
    if (!lensLayer.filters) lensLayer.filters = [this.filter];
  }

  destroyField(id, { disc, range }) {
    disc?.destroy();
    range.destroy();
    this.fields.delete(id);
  }

  clear() {
    for (const [id, field] of this.fields) this.destroyField(id, field);
    this.snapshotFields = undefined;
    this.activeLenses = 0;
    this.lenses.fill(0);
    this.updateFilter();
  }

  destroy() {
    this.clear();
    this.filter?.destroy();
  }
}
