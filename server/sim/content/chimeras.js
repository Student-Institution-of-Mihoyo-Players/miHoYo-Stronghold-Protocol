// Non-combat roaming companions supplied by a bond's data. They do not join
// Battle.units, occupancy, blocking, targeting, HP, or deployment accounting.
import { chimeraRoamComponent } from '../../../shared/chimeraRoam.js';

const STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

const tileKey = (r, c) => `${r},${c}`;
function roamSeed(key, seed) {
  let hash = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash;
}
// The raised tile in front can obscure a low tile, but that low tile is still traversable.
// Prefer visible resting places without cutting the route to an unbuffed ally.
const canEnter = (grid, r, c) => grid.groundPassable(r, c);
const visibleStop = (grid, r, c) => grid.tile?.(r - 1, c)?.height !== 'HIGH';
// Units are traversable, but stopping inside one can hide the companion behind its model.
// This is only a visual preference for spawn/goal tiles; routing still crosses occupied tiles.
function occupied(battle, ownerId, r, c) {
  const units = battle.units ?? [...battle.allies(ownerId), ...battle.aliveEnemies()];
  return units.some((u) => u.alive && u.deployed && Math.round(u.y) === r && Math.round(u.x) === c);
}
function companionAt(battle, agent, r, c) {
  return (battle.chimeraAgents ?? []).some(
    (other) => other !== agent && other.ready && Math.round(other.y) === r && Math.round(other.x) === c,
  );
}
const inArea = (u, x, y, area) => {
  const dx = Math.abs(u.x - x),
    dy = Math.abs(u.y - y);
  const radius = Math.max(0, Math.min(4, Number(area?.radius) || 0));
  return area?.shape === 'square' ? dx <= radius + 0.5 && dy <= radius + 0.5 : dx * dx + dy * dy <= radius * radius;
};

function speak(battle, agent, context) {
  const lines = agent.spec.speech?.[context];
  if (!lines) return;
  const index = agent.speechIndices[context] ?? 0;
  agent.speechIndices[context] = index + 1;
  battle.fx('chimeraSpeech', { key: agent.key, x: agent.x, y: agent.y, lines, index });
}

function inside(agent, r, c) {
  const point = agent.rally;
  return !point || (Math.abs(r - point.row) <= point.radius && Math.abs(c - point.col) <= point.radius);
}
function route(grid, from, goal, agent) {
  const start = tileKey(from[0], from[1]),
    end = tileKey(goal[0], goal[1]);
  const queue = [from],
    seen = new Set([start]),
    prev = new Map();
  for (let i = 0; i < queue.length; i++) {
    const [r, c] = queue[i];
    if (tileKey(r, c) === end) {
      const path = [];
      let k = end;
      // loop-cap: each predecessor was visited once on the finite board.
      while (k !== start) {
        const [y, x] = k.split(',').map(Number);
        path.push([y, x]);
        k = prev.get(k);
      }
      return path.reverse();
    }
    for (const [dr, dc] of STEPS) {
      const nr = r + dr,
        nc = c + dc,
        k = tileKey(nr, nc);
      if (seen.has(k) || !inside(agent, nr, nc) || !canEnter(grid, nr, nc)) continue;
      seen.add(k);
      prev.set(k, tileKey(r, c));
      queue.push([nr, nc]);
    }
  }
  return null;
}

function candidates(battle, agent) {
  const spec = agent.spec;
  const targets = spec.targetSide === 'enemy' ? battle.aliveEnemies() : battle.allies(agent.ownerId);
  const buffKey = `chimera:${agent.bondId}:${agent.speciesId}`;
  const reserved = new Set(
    (battle.chimeraAgents ?? [])
      .filter(
        (other) =>
          other !== agent &&
          other.ownerId === agent.ownerId &&
          other.bondId === agent.bondId &&
          other.speciesId === agent.speciesId &&
          other.target?.alive &&
          other.path?.length,
      )
      .map((other) => other.target.id),
  );
  const ranked = targets
    .filter((u) => u.alive && u.deployed)
    .map((u) => ({
      unit: u,
      rank:
        (spec.preferDistinctTargets && reserved.has(u.id) ? 4 : 0) +
        (spec.preferUnbuffed && u.findBuff?.(buffKey) ? 2 : 0) +
        (spec.preferAttacking && !(u.lastAttackAt >= battle.time - (spec.attackingWindow ?? 1)) ? 1 : 0),
    }))
    .sort((a, b) => a.rank - b.rank || a.unit.id - b.unit.id);
  return ranked;
}

function goalFor(battle, agent) {
  const from = [Math.round(agent.y), Math.round(agent.x)];
  for (const { unit } of candidates(battle, agent)) {
    const r0 = Math.round(unit.y),
      c0 = Math.round(unit.x);
    const choices = [];
    const reach = Math.max(0, Math.min(4, Math.trunc(agent.spec.area?.radius ?? 0)));
    for (let r = r0 - reach; r <= r0 + reach; r++)
      for (let c = c0 - reach; c <= c0 + reach; c++) {
        if (!inside(agent, r, c) || !canEnter(battle.grid, r, c) || !inArea(unit, c, r, agent.spec.area)) continue;
        choices.push([r, c]);
      }
    const restRank = ([r, c]) =>
      (visibleStop(battle.grid, r, c) ? 0 : 4) +
      (occupied(battle, agent.ownerId, r, c) ? 2 : 0) +
      (companionAt(battle, agent, r, c) ? 3 : 0) +
      (r === from[0] && c === from[1] ? 1 : 0);
    choices.sort(
      (a, b) =>
        restRank(a) - restRank(b) ||
        Math.abs(a[0] - from[0]) + Math.abs(a[1] - from[1]) - (Math.abs(b[0] - from[0]) + Math.abs(b[1] - from[1])) ||
        a[0] - b[0] ||
        a[1] - b[1],
    );
    for (const goal of choices) {
      const path = route(battle.grid, from, goal, agent);
      if (path) return { path, target: unit };
    }
  }
  return null;
}

function release(battle, agent) {
  const spec = agent.spec,
    effect = spec.effect;
  if (!effect || !Number.isFinite(effect.value)) return;
  const units = spec.targetSide === 'enemy' ? battle.aliveEnemies() : battle.allies(agent.ownerId);
  const key = `chimera:${agent.bondId}:${agent.speciesId}`;
  for (const unit of units) {
    if (!inArea(unit, agent.x, agent.y, spec.area)) continue;
    if (effect.kind === 'buff' && effect.duration > 0 && typeof effect.stat === 'string') {
      battle.addBuff(unit, {
        key,
        duration: effect.duration,
        refresh: effect.stack === 'refresh' ? 'replace' : 'independent',
        maxStacks: effect.stack === 'independent' ? (effect.maxStacks ?? 32) : 1,
        mods: { [effect.stat]: effect.value },
      });
    } else if (effect.kind === 'damage' && effect.value > 0) {
      battle.dealDamage({ source: null, target: unit, amount: effect.value, type: effect.type || 'arts' });
    } else if (effect.kind === 'heal' && effect.value > 0) {
      battle.heal({ source: null, target: unit, amount: effect.value });
    }
  }
}

function spawnTile(battle, agent) {
  const allies = battle.allies(agent.ownerId).filter((u) => u.alive && u.deployed);
  const rect = battle.grid.rect ?? battle.rect;
  let field = [];
  if (rect)
    for (let r = rect.r0; r <= rect.r1; r++)
      for (let c = rect.c0; c <= rect.c1; c++) if (inside(agent, r, c)) field.push([r, c]);
  const component = agent.rally
    ? chimeraRoamComponent(
        field.filter(([r, c]) => canEnter(battle.grid, r, c)),
        agent.rally,
      )
    : null;
  const reachable = ([r, c]) => !component || component.has(tileKey(r, c));
  field = field.filter(reachable);
  const nearby = allies
    .flatMap((u) => {
      const r = Math.round(u.y),
        c = Math.round(u.x);
      return [[r, c], ...STEPS.map(([dr, dc]) => [r + dr, c + dc])];
    })
    .filter(reachable);
  const free = ([r, c]) => !occupied(battle, agent.ownerId, r, c) && !companionAt(battle, agent, r, c);
  const near = nearby.find(([r, c]) => canEnter(battle.grid, r, c) && visibleStop(battle.grid, r, c) && free([r, c]));
  if (near) return near;
  field.sort((a, b) => {
    const distance = ([r, c]) =>
      allies.length ? Math.min(...allies.map((u) => Math.abs(u.y - r) + Math.abs(u.x - c))) : 0;
    return distance(a) - distance(b) || a[0] - b[0] || a[1] - b[1];
  });
  return (
    field.find(([r, c]) => canEnter(battle.grid, r, c) && visibleStop(battle.grid, r, c) && free([r, c])) ??
    nearby.find(([r, c]) => canEnter(battle.grid, r, c) && visibleStop(battle.grid, r, c)) ??
    field.find(([r, c]) => canEnter(battle.grid, r, c) && visibleStop(battle.grid, r, c)) ??
    field.find(([r, c]) => canEnter(battle.grid, r, c) && free([r, c])) ??
    field.find(([r, c]) => canEnter(battle.grid, r, c))
  );
}

function roamGoal(battle, agent) {
  const rect = battle.grid.rect ?? battle.rect;
  if (!rect) return null;
  const from = [Math.round(agent.y), Math.round(agent.x)];
  const minDistance = agent.spec.idleRoam.minDistance;
  const visible = [],
    obscured = [];
  for (let r = rect.r0; r <= rect.r1; r++)
    for (let c = rect.c0; c <= rect.c1; c++) {
      if (
        Math.abs(r - from[0]) + Math.abs(c - from[1]) < minDistance ||
        !inside(agent, r, c) ||
        !canEnter(battle.grid, r, c) ||
        occupied(battle, agent.ownerId, r, c) ||
        companionAt(battle, agent, r, c)
      )
        continue;
      (visibleStop(battle.grid, r, c) ? visible : obscured).push([r, c]);
    }
  for (const choices of [visible, obscured]) {
    // loop-cap: one candidate is removed on every iteration.
    while (choices.length) {
      // Cosmetic travel uses its own sequence and never advances the battle's gameplay RNG.
      agent.roamSeed = (Math.imul(agent.roamSeed, 1664525) + 1013904223) >>> 0;
      const index = agent.roamSeed % choices.length;
      const [goal] = choices.splice(index, 1);
      const path = route(battle.grid, from, goal, agent);
      if (path?.length) return path;
    }
  }
  return null;
}

function tick(battle, agent, dt) {
  if (!agent.ready) {
    const first = spawnTile(battle, agent);
    if (!first) return;
    agent.y = first[0];
    agent.x = first[1];
    agent.ready = true;
    agent.nextAt = battle.time + Math.max(0.1, agent.spec.cadence || 8);
    agent.nextRoamAt = battle.time + (agent.spec.idleRoam?.pause ?? Infinity);
    agent.nextSpeechAt = battle.time + 3 + agent.speechOffset;
  }
  if (battle.time >= agent.nextAt) {
    const goal = goalFor(battle, agent);
    agent.nextAt = battle.time + Math.max(0.1, agent.spec.cadence || 8);
    if (goal) {
      agent.path = goal.path;
      agent.target = goal.target;
      if (goal.path.length) {
        speak(battle, agent, 'moving');
        agent.nextSpeechAt = battle.time + (agent.spec.speech?.idleEvery ?? 12);
      }
    }
  }
  if (!agent.path && agent.spec.idleRoam && battle.time >= agent.nextRoamAt) {
    agent.path = roamGoal(battle, agent);
    agent.target = null;
    agent.nextRoamAt = battle.time + agent.spec.idleRoam.pause;
  }
  let budget = Math.max(0, Math.min(8, Number(agent.spec.moveSpeed) || 2)) * dt;
  // loop-cap: each completed step removes one entry from the finite path.
  while (agent.path?.length && budget > 0) {
    const [r, c] = agent.path[0];
    if (!canEnter(battle.grid, r, c)) {
      agent.path = null;
      break;
    }
    const dx = c - agent.x,
      dy = r - agent.y;
    const distance = Math.abs(dx) + Math.abs(dy);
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
  if (agent.path && !agent.path.length) {
    if (agent.target?.alive) release(battle, agent);
    agent.path = null;
    agent.target = null;
    agent.nextRoamAt = battle.time + (agent.spec.idleRoam?.pause ?? Infinity);
  }
  if (!agent.path && battle.time >= agent.nextSpeechAt) {
    speak(battle, agent, 'idle');
    agent.nextSpeechAt = battle.time + (agent.spec.speech?.idleEvery ?? 12);
  }
}

export function installChimeras(battle) {
  const agents = [];
  for (const player of battle.players)
    for (const entry of player.input?.chimeras ?? []) {
      if (
        !entry ||
        typeof entry.key !== 'string' ||
        !entry.battle ||
        !['ally', 'enemy'].includes(entry.battle.targetSide)
      )
        continue;
      const point = entry.rally;
      const [row, col] = point ? battle._boardTile(player, point.row, point.col) : [];
      agents.push({
        rally: point ? { row, col, radius: point.radius } : null,
        key: entry.key,
        ownerId: player.playerId,
        bondId: entry.bondId,
        speciesId: entry.speciesId,
        visual: entry.visual,
        spec: entry.battle,
        ready: false,
        x: 0,
        y: 0,
        nextAt: Infinity,
        nextSpeechAt: Infinity,
        speechOffset: agents.length % 4,
        speechIndices: {},
        path: null,
        target: null,
        nextRoamAt: Infinity,
        roamSeed: roamSeed(entry.key, battle.seed ?? 0),
      });
    }
  if (!agents.length) return;
  battle.chimeraAgents = agents;
  battle.on('tick', ({ dt }) => {
    for (const agent of agents) tick(battle, agent, dt);
  });
  battle.on('battleEnd', () => {
    for (const agent of agents) if (agent.ready) speak(battle, agent, 'afterBattle');
  });
  battle.on('treasureOpen', ({ ownerId } = {}) => {
    for (const agent of agents) if (agent.ready && agent.ownerId === ownerId) speak(battle, agent, 'treasure');
  });
}
