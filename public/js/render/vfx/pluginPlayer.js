// Author flipbooks use Pixi's sprite/quad path on either board, on the same battle clock as official effects.
import { flipbookFrame } from './pluginFormat.js';
import { mergePluginFx } from './pluginLibrary.js';
import { skillRecordOf } from './skills.js';
import { UF } from '../../../../shared/constants.js';
import { SKELETON_TILT } from './mounts.js';

// UnitView.boneOffset reports a drawn Spine bone in screen-right/up tile units. The model's
// 30° tilt maps its vertical axis onto the board plane, as for official BoneFollower mounts.
function launchPoint(view, bone, strike = false) {
  const p = view?.boneOffset?.(bone, undefined, strike);
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.up)) return null;
  const tilt = (SKELETON_TILT * Math.PI) / 180;
  return {
    x: view.x + p.x,
    y: view.y + p.up * Math.cos(tilt),
    // The projectile renderer adds 0.8 tile of visual height in two steps below.
    z: (view.z || 0) + p.up * Math.sin(tilt) - 0.8,
  };
}

export class PluginFxPlayer {
  constructor({ P, layer, assets, cam, enabled, record, speed, ofx }) {
    Object.assign(this, { P, layer, assets, cam, enabled, record, speed, ofx });
    this.live = new Set();
    this.loops = new Map();
    this.time = 0;
    this.textures = new Map();
    // Per-shot arrivals, keyed by the shot object; never a target-wide claim on damage events.
    this.hitClaims = new Map();
    this.source = null;
    this.catalog = mergePluginFx(null, {});
  }
  refresh() {
    const source = this.assets?.manifest?.fx;
    if (source !== this.source) {
      this.clear();
      this.clearTextures();
      this.source = source;
      this.catalog = mergePluginFx(null, source);
    }
  }
  binding(v) {
    const rec = this.record(v?.info),
      idx = v?.info?.skillIndex ?? rec?.skill?.index;
    this.ofx.lib?.notePluginUnit?.(rec?.fx?.unit);
    const sk = skillRecordOf(rec, idx),
      all = this.catalog.bindings[rec?.charId];
    return all?.[String(idx)] || all?.[sk?.skillId] || {};
  }
  _texture(url) {
    let base = this.textures.get(url);
    if (!base) {
      base = this.P.BaseTexture.from(url);
      this.textures.set(url, base);
    }
    return base;
  }
  preloadSkill(v) {
    if (!this.enabled()) return;
    this.refresh();
    const key = this.binding(v).skillStart;
    const start = this.catalog.books.get(key);
    if (!start?.launchBone) return;
    // Short launches can finish before a cold texture request returns, especially at 2x.
    this._texture(start.url);
  }
  play(
    key,
    at,
    { owner = null, duration = null, target = null, flight = null, charge = 0, loop = false, done = null } = {},
  ) {
    this.refresh();
    if (!this.enabled() || !at || owner?.destroyed || owner?.alive === false || this.live.size >= 128) return null; // [ASSUMED] 128 plugin instances on either board.
    const b = this.catalog.books.get(key),
      prefab = this.catalog.descriptors.has(key);
    if (!b && !prefab) return null;
    if (prefab && !this.ofx.active) return null;
    const pos = { x: at.x, y: at.y, z: at.z || 0 };
    const e = {
      key,
      b,
      owner,
      target,
      flight,
      charge,
      loop,
      done,
      pos,
      start: this.time,
      end: this.time + (duration ?? (loop ? 600 : b ? b.frames / b.fps : 4)),
      dead: false,
      sprite: null,
      handle: null,
    };
    if (b) {
      const base = this._texture(b.url);
      e.texture = new this.P.Texture(base);
      e.sprite = new this.P.Sprite(e.texture);
      e.sprite.anchor.set(...(b.anchor || [0.5, 0.5]));
      e.sprite.blendMode = b.blend === 'add' ? this.P.BLEND_MODES.ADD : this.P.BLEND_MODES.NORMAL;
      this.layer.addChild(e.sprite);
    } else {
      e.handle = this.ofx.spawn(key, { pos: [pos.x - 10, pos.y - 9, -pos.z] }, { owner, loop });
      if (!e.handle) return null;
    }
    e.stop = () => {
      if (e.dead) return;
      e.dead = true;
      e.handle?.kill();
      e.sprite?.destroy();
      e.texture?.destroy(false);
      this.live.delete(e);
    };
    this.live.add(e);
    return e;
  }
  phase(v, phase, at = v, options = {}) {
    this.refresh();
    return this.play(this.binding(v)[phase], at, { owner: v, ...options });
  }
  skill(v, on) {
    const id = v?.info?.id ?? v?.id;
    this.loops.get(id)?.stop();
    this.loops.delete(id);
    if (!on) return !!this.phase(v, 'skillEnd');
    const start = this.phase(v, 'skillStart');
    if (start?.b?.launchBone) {
      start.launchBone = start.b.launchBone;
      start.charge = start.b.chargeTime ?? 0;
      start.end += start.charge;
      start.mirror = v.modelFlip?.() < 0;
    }
    const e = this.phase(v, 'skillLoop', v, { loop: true });
    if (e) this.loops.set(id, e);
    return !!(start || e);
  }
  sync(views) {
    if (!this.enabled()) return;
    for (const v of views) {
      const id = v?.info?.id ?? v?.id,
        on = v.alive !== false && !!((v.flags | 0) & UF.SKILL);
      const held = this.loops.get(id);
      if (!on && held) {
        held.stop();
        this.loops.delete(id);
      }
      if (on && (!held || held.dead)) {
        const e = this.phase(v, 'skillLoop', v, { loop: true });
        if (e) this.loops.set(id, e);
      }
    }
  }
  attack(src, tgt, kind) {
    if (!src || !tgt) return false;
    const cast = this.phase(src, 'attack');
    if (!kind || kind === 'none') return !!cast;
    // [ASSUMED] Match the generic projectile speed; the event does not carry an authoritative arrival time.
    const visual = this.catalog.books.get(this.binding(src).projectile);
    const dx = tgt.x - src.x,
      dy = tgt.y - src.y,
      distance = Math.hypot(dx, dy);
    const offset = Math.min(distance, visual?.launchOffset ?? 0);
    const origin =
      (visual?.launchBone && launchPoint(src, visual.launchBone, true)) ||
      (distance ? { x: src.x + (dx / distance) * offset, y: src.y + (dy / distance) * offset, z: src.z } : src);
    const flight = Math.max(
      0.05,
      Math.min(3, (distance - offset) / Math.max(1, visual?.flightSpeed ?? this.speed(kind))),
    );
    const charge = visual?.chargeTime ?? 0;
    const projectile = this.phase(src, 'projectile', origin, {
      owner: src,
      target: tgt,
      flight,
      charge,
      duration: charge + flight,
    });
    if (projectile && visual?.launchBone) projectile.launchBone = visual.launchBone;
    if (this.enabled() && src.alive !== false && !src.destroyed && this.binding(src).hit && this.hitClaims.size < 128) {
      this.hitClaims.set({ src, tgt }, this.time + charge + flight);
    }
    return !!projectile;
  }
  hit(src, target) {
    // [ASSUMED] The damage tuple has no ranged source id. Only an identified source that draws a hit may
    // suppress this event's spark; estimated arrivals cannot claim unrelated ranged, husk or paired damage.
    return src ? !!this.phase(src, 'hit', target) : false;
  }
  simFx(kind, x, y, extra) {
    this.refresh();
    if (kind === 'phase' && this.catalog.silent.has(extra?.kind)) return true;
    if (kind !== 'plugin') return false;
    // A missing/disabled plugin effect is a silent visual no-op, never a procedural fallback.
    if (typeof extra?.skill === 'string')
      this.play(
        extra.skill,
        { x, y },
        { duration: Number.isFinite(extra.dur) ? Math.max(0, Math.min(30, extra.dur)) : null },
      );
    return true;
  }
  update(dt) {
    this.refresh();
    if (!this.enabled()) {
      this.clear();
      return;
    }
    this.time += Math.max(0, dt);
    for (const [shot, at] of this.hitClaims) {
      const { src, tgt } = shot;
      if (src.destroyed || src.alive === false || tgt.destroyed || tgt.alive === false) this.hitClaims.delete(shot);
      else if (at <= this.time) {
        this.hitClaims.delete(shot);
        this.phase(src, 'hit', tgt);
      }
    }
    for (const e of [...this.live]) {
      if (e.owner && (e.owner.destroyed || e.owner.alive === false)) {
        e.stop();
        continue;
      }
      if (this.time >= e.end) {
        e.stop();
        e.done?.();
        continue;
      }
      let age = this.time - e.start;
      if (e.launchBone && !e.launchLocked) {
        const p = launchPoint(e.owner, e.launchBone);
        if (p) {
          if (!e.flight) p.z += 0.4; // stationary flipbooks have only one visual height offset
          e.pos = p;
        }
        if (age >= e.charge) e.launchLocked = true;
      }
      if (e.launchBone && !e.flight) {
        age -= e.charge;
        if (age < 0) {
          e.sprite.visible = false;
          continue;
        }
      }
      let pos = e.loop && e.owner ? e.owner : e.pos;
      if (e.flight && e.target) {
        const f = Math.min(1, Math.max(0, age - e.charge) / e.flight);
        pos = {
          x: e.pos.x + (e.target.x - e.pos.x) * f,
          y: e.pos.y + (e.target.y - e.pos.y) * f,
          z: (e.pos.z || 0) + 0.4,
        };
      }
      e.handle?.place({ pos: [pos.x - 10, pos.y - 9, -(pos.z || 0)] });
      if (!e.b) continue;
      const frame = flipbookFrame({ ...e.b, loop: e.loop || !!e.flight || e.b.loop }, age);
      if (!frame) {
        e.stop();
        continue;
      }
      const base = e.texture.baseTexture;
      if (!base.valid) {
        e.sprite.visible = false;
        continue;
      }
      const w = e.b.w / e.b.cols,
        h = e.b.h / frame.rows;
      e.texture.frame = new this.P.Rectangle(frame.col * w, frame.row * h, w, h);
      const p = this.cam().project(pos.x, pos.y, (pos.z || 0) + 0.4);
      e.sprite.visible = true;
      e.sprite.position.set(p.x, p.y);
      const charging = e.flight && e.charge > 0 && age < e.charge;
      const chargeScale = charging ? 0.55 + (0.45 * age) / e.charge : 1;
      e.sprite.width = p.s * (e.b.scale ?? 1) * chargeScale;
      e.sprite.height = (e.sprite.width * h) / w;
      if (e.mirror) e.sprite.scale.x = -Math.abs(e.sprite.scale.x);
      e.sprite.alpha = charging ? 0.65 + (0.35 * age) / e.charge : 1;
      if (e.flight && e.target && e.b.orientToFlight) {
        const start = this.cam().project(e.pos.x, e.pos.y, (e.pos.z || 0) + 0.4);
        const end = this.cam().project(e.target.x, e.target.y, (e.target.z || 0) + 0.4);
        e.sprite.rotation = Math.atan2(end.y - start.y, end.x - start.x);
      }
    }
  }
  finish() {
    for (const e of [...this.live]) if (e.loop) e.stop();
    this.loops.clear();
    this.hitClaims.clear();
  }
  clear() {
    for (const e of [...this.live]) e.stop();
    this.loops.clear();
    this.hitClaims.clear();
  }
  clearTextures() {
    for (const base of this.textures.values()) base.destroy();
    this.textures.clear();
  }
  destroy() {
    this.clear();
    this.clearTextures();
  }
}
