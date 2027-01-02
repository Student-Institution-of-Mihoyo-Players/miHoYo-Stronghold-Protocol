// Render-only companions. The sim publishes positions; this view never affects targeting or occupancy.
import { unitDepthKey } from './units.js';

/** Resolve a line in the viewer's language, using a supplied English line until its translation is known. */
export function chimeraSpeechLine(lines, lang, index = 0, roll = null) {
  const pool = lang?.startsWith('en') ? lines?.en : lines?.zh?.length ? lines.zh : lines?.en;
  return Array.isArray(pool) && pool.length
    ? pool[
        Number.isFinite(roll)
          ? Math.min(pool.length - 1, Math.floor(Math.max(0, roll) * pool.length))
          : Math.max(0, Math.trunc(index)) % pool.length
      ]
    : '';
}

const tileKey = (r, c) => `${r},${c}`;
const neighbors = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

function largestComponent(tiles) {
  const seen = new Set(),
    allowed = new Set(tiles.map(([r, c]) => tileKey(r, c)));
  let largest = new Set();
  for (const [row, col] of tiles) {
    const start = tileKey(row, col);
    if (seen.has(start)) continue;
    const queue = [[row, col]],
      component = new Set([start]);
    seen.add(start);
    for (let i = 0; i < queue.length; i++) {
      const [r, c] = queue[i];
      for (const [dr, dc] of neighbors) {
        const key = tileKey(r + dr, c + dc);
        if (!allowed.has(key) || seen.has(key)) continue;
        seen.add(key);
        component.add(key);
        queue.push([r + dr, c + dc]);
      }
    }
    if (component.size > largest.size) largest = component;
  }
  return largest;
}

/** Local, cosmetic prep-board motion; the match state and board occupancy remain authoritative. */
export class PrepChimeraRoam {
  constructor(random = Math.random) {
    this.random = random;
    this.agents = new Map();
    this.tiles = new Set();
    this.destinations = new Set();
    this.time = 0;
  }

  setState(gardens, tiles, destinations = tiles) {
    const point = gardens?.find((g) => g.active && g.rally)?.rally;
    if (point) {
      const inside = ([r, c]) => Math.abs(r - point.row) <= point.radius && Math.abs(c - point.col) <= point.radius;
      tiles = tiles.filter(inside);
      destinations = destinations.filter(inside);
    }
    this.tiles = largestComponent(tiles);
    this.destinations = new Set(destinations.map(([r, c]) => tileKey(r, c)).filter((key) => this.tiles.has(key)));
    const starts = (destinations.length ? destinations : tiles).filter(([r, c]) => this.tiles.has(tileKey(r, c)));
    if (!starts.length) starts.push(...tiles.filter(([r, c]) => this.tiles.has(tileKey(r, c))));
    const seen = new Set();
    for (const garden of gardens ?? []) {
      if (!garden?.active || garden.rally === null) continue;
      for (const species of garden.species ?? []) {
        const count = Math.min(32, Math.max(0, Math.trunc(garden.inventory?.[species.id] ?? 0)));
        for (let i = 0; i < count; i++) {
          const key = `${garden.bondId}:${species.id}:${i}`;
          if (!starts.length) continue;
          seen.add(key);
          let agent = this.agents.get(key);
          if (!agent) {
            const start = starts[Math.floor(this.random() * starts.length)];
            if (!start) continue;
            agent = {
              key,
              x: start[1],
              y: start[0],
              path: [],
              nextMoveAt: this.time + i * 0.7,
              nextIdleAt: Infinity,
              speechIndices: {},
            };
            this.agents.set(key, agent);
          }
          if (agent.path.some(([r, c]) => !this.tiles.has(tileKey(r, c)))) agent.path = [];
          agent.visual = species.visual;
          agent.roam = species.roam ?? {};
          agent.speech = species.speech ?? {};
          if (agent.nextIdleAt === Infinity && agent.speech.idle) agent.nextIdleAt = this.time + this.idleDelay(agent);
          if (!this.tiles.has(tileKey(Math.round(agent.y), Math.round(agent.x)))) {
            const start = starts[0];
            if (start) {
              agent.y = start[0];
              agent.x = start[1];
              agent.path = [];
            }
          }
        }
      }
    }
    for (const key of this.agents.keys()) if (!seen.has(key)) this.agents.delete(key);
  }

  clear() {
    this.agents.clear();
    this.tiles.clear();
    this.destinations.clear();
  }

  idleDelay(agent) {
    const min = agent.roam.idleSpeechMin ?? 10,
      max = agent.roam.idleSpeechMax ?? 12;
    return min + this.random() * (max - min);
  }

  speech(agent, context, randomize = false) {
    const lines = agent.speech?.[context];
    if (!lines) return null;
    const index = agent.speechIndices[context] ?? 0;
    agent.speechIndices[context] = index + 1;
    return { key: agent.key, x: agent.x, y: agent.y, lines, index, ...(randomize ? { roll: this.random() } : {}) };
  }

  route(agent) {
    const start = [Math.round(agent.y), Math.round(agent.x)];
    const origin = tileKey(...start),
      queue = [start],
      prev = new Map([[origin, null]]);
    for (let i = 0; i < queue.length; i++) {
      const [r, c] = queue[i];
      for (const [dr, dc] of neighbors) {
        const nr = r + dr,
          nc = c + dc,
          key = tileKey(nr, nc);
        if (!this.tiles.has(key) || prev.has(key)) continue;
        prev.set(key, tileKey(r, c));
        queue.push([nr, nc]);
      }
    }
    const destinations = queue.slice(1).filter(([r, c]) => this.destinations.has(tileKey(r, c)));
    const choices = destinations.length ? destinations : queue.slice(1);
    if (!choices.length) return [];
    const [r, c] = choices[Math.floor(this.random() * choices.length)];
    const path = [];
    for (let key = tileKey(r, c); key !== origin; key = prev.get(key)) {
      const [row, col] = key.split(',').map(Number);
      path.push([row, col]);
    }
    return path.reverse();
  }

  tick(dt) {
    this.time += Math.max(0, dt);
    const events = [];
    for (const agent of this.agents.values()) {
      if (!agent.path.length && this.time >= agent.nextMoveAt) {
        agent.path = this.route(agent);
        agent.nextMoveAt = this.time + (agent.roam.pause ?? 2.5);
        if (agent.path.length && this.random() < (agent.roam.movingSpeechChance ?? 0)) {
          const event = this.speech(agent, 'moving');
          if (event) events.push(event);
        }
      }
      let budget = (agent.roam.moveSpeed ?? 1.6) * Math.max(0, dt);
      while (agent.path.length && budget > 0) {
        const [r, c] = agent.path[0];
        if (!this.tiles.has(tileKey(r, c))) {
          agent.path = [];
          break;
        }
        const dx = c - agent.x,
          dy = r - agent.y,
          distance = Math.abs(dx) + Math.abs(dy);
        if (distance <= budget + 1e-7) {
          agent.x = c;
          agent.y = r;
          agent.path.shift();
          budget -= distance;
        } else {
          agent.x += Math.sign(dx) * Math.min(budget, Math.abs(dx));
          agent.y += Math.sign(dy) * Math.max(0, budget - Math.abs(dx));
          budget = 0;
        }
      }
      if (!agent.path.length && agent.nextMoveAt <= this.time) agent.nextMoveAt = this.time + (agent.roam.pause ?? 2.5);
      if (this.time >= agent.nextIdleAt) {
        if (!agent.path.length && this.random() < (agent.roam.idleSpeechChance ?? 0)) {
          const event = this.speech(agent, 'idle', true);
          if (event) events.push(event);
        }
        agent.nextIdleAt = this.time + this.idleDelay(agent);
      }
    }
    return events;
  }

  purchase() {
    const candidates = [...this.agents.values()].filter((agent) => agent.speech?.treasure);
    if (!candidates.length) return null;
    const agent = candidates[Math.floor(this.random() * candidates.length)];
    return this.random() < (agent.roam.purchaseSpeechChance ?? 0) ? this.speech(agent, 'treasure') : null;
  }

  entries() {
    return [...this.agents.values()].map((agent) => {
      const next = agent.path[0];
      return {
        key: agent.key,
        x: agent.x,
        y: agent.y,
        visual: agent.visual,
        moving: !!next,
        ...(next ? { heading: [next[1] - agent.x, next[0] - agent.y] } : {}),
      };
    });
  }
}

/** Flip a configured companion at staggered, deterministic times; keep the footprint fixed. */
export function chimeraTurnScale(key, time, visual) {
  const interval = Number(visual?.turnInterval);
  if (!(interval > 0) || !Number.isFinite(time)) return 1;
  let hash = 2166136261;
  for (const char of String(key)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const elapsed = time + ((hash >>> 0) / 4294967296) * interval;
  const turns = Math.floor(elapsed / interval);
  const within = elapsed - turns * interval;
  const facing = turns % 2 ? -1 : 1;
  const duration = Number(visual.turnDuration) || 0;
  if (!(duration > 0) || within >= duration) return facing;
  const width = Math.max(0.12, Math.abs(1 - (2 * within) / duration));
  return (within < duration / 2 ? -facing : facing) * width;
}

/** The source sheet faces left; other species can declare right-facing source art. */
export function chimeraFacingScale(visual, screenDx, turnScale = 1) {
  const natural = visual?.facing === 'right' ? 1 : -1;
  if (!Number.isFinite(screenDx) || Math.abs(screenDx) < 1e-4) return turnScale;
  return (screenDx > 0 ? 1 : -1) === natural ? 1 : -1;
}

export class ChimeraViews {
  constructor(P, layers, assets, cam, heightAt) {
    Object.assign(this, { P, layers, assets, cam, heightAt });
    this.views = new Map();
    this.bubbles = [];
  }

  sync(entries, time = 0) {
    const seen = new Set();
    const positions = new Map(entries.map((entry) => [entry.key, entry]));
    for (const entry of entries) {
      seen.add(entry.key);
      let view = this.views.get(entry.key);
      if (!view) {
        const visual = entry.visual;
        if (
          !visual ||
          typeof visual.spriteKey !== 'string' ||
          !Number.isInteger(visual.frames) ||
          visual.frames < 1 ||
          visual.frames > 16
        )
          continue;
        const urls = Array.from({ length: visual.frames }, (_, i) =>
          this.assets.ui?.(`${visual.spriteKey}/${i}`),
        ).filter(Boolean);
        if (!urls.length) continue;
        const body = new this.P.AnimatedSprite(urls.map((url) => this.P.Texture.from(url)));
        body.anchor.set(0.5, 1);
        body.animationSpeed = visual.frames / (visual.cycle * 60);
        const root = new this.P.Container();
        root.addChild(body);
        const shadow = new this.P.Graphics();
        shadow.beginFill(0x000000, 0.32).drawEllipse(0, 0, 1, 0.32).endFill();
        this.layers.units.addChild(root);
        this.layers.shadow.addChild(shadow);
        view = { root, body, shadow };
        this.views.set(entry.key, view);
      }
      const z = this.heightAt(Math.round(entry.y), Math.round(entry.x));
      const ground = this.cam().project(entry.x, entry.y, z);
      view.root.position.set(ground.x, ground.y);
      view.root.zIndex = unitDepthKey(this.cam(), entry.x, entry.y) - 0.01;
      view.body.width = ground.s * entry.visual.width;
      view.body.height = ground.s * entry.visual.height;
      const heading = entry.heading;
      const screenDx =
        entry.moving && Array.isArray(heading) && heading.length === 2
          ? this.cam().project(entry.x + heading[0], entry.y + heading[1], z).x - ground.x
          : NaN;
      view.facingScale = chimeraFacingScale(
        entry.visual,
        screenDx,
        entry.moving ? (view.facingScale ?? 1) : chimeraTurnScale(entry.key, time, entry.visual),
      );
      view.body.scale.x = Math.abs(view.body.scale.x) * view.facingScale;
      view.shadow.position.set(ground.x, ground.y);
      view.shadow.scale.set(ground.s * 0.38, ground.s * 0.2);
      if (entry.moving && !view.body.playing) view.body.play();
      else if (!entry.moving && view.body.playing) {
        view.body.stop();
        view.body.gotoAndStop(0);
      }
    }
    for (const [key, view] of this.views)
      if (!seen.has(key)) {
        view.root.destroy({ children: true });
        view.shadow.destroy();
        this.views.delete(key);
      }
    for (const bubble of [...this.bubbles]) {
      if (time >= bubble.until || !entries.length) {
        bubble.root.destroy({ children: true });
        this.bubbles.splice(this.bubbles.indexOf(bubble), 1);
        continue;
      }
      const speaker = positions.get(bubble.key);
      if (speaker) {
        bubble.x = speaker.x;
        bubble.y = speaker.y;
      }
      const p = this.cam().project(
        bubble.x,
        bubble.y,
        this.heightAt(Math.round(bubble.y), Math.round(bubble.x)) + 0.85,
      );
      bubble.root.position.set(p.x, p.y);
    }
  }

  speak(text, x, y, time, key = null) {
    if (typeof text !== 'string' || !text || text.length > 80) return;
    const label = new this.P.Text(text, { fill: 0xffffff, fontSize: 15, wordWrap: true, wordWrapWidth: 210 });
    const bg = new this.P.Graphics();
    bg.beginFill(0x15232a, 0.88)
      .drawRoundedRect(-label.width / 2 - 8, -label.height - 8, label.width + 16, label.height + 12, 6)
      .endFill();
    label.position.set(-label.width / 2, -label.height - 3);
    const root = new this.P.Container();
    root.addChild(bg, label);
    this.layers.text.addChild(root);
    const p = this.cam().project(x, y, this.heightAt(Math.round(y), Math.round(x)) + 0.85);
    root.position.set(p.x, p.y);
    this.bubbles.push({ root, key, x, y, until: time + 1.4 });
  }

  destroy() {
    this.sync([]);
  }
}
