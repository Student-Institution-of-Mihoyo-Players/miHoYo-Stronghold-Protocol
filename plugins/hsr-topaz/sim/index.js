import { constants } from 'sp:sdk@1';
const TOKEN = 'token_x_hsr_topaz_numby';
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const walkable = (b, r, c) => b.grid.inRect(r, c) && b.grid.groundPassable(r, c) && b.grid.isLow(r, c);
function tiles(b, u) {
  const out = [],
    shared = [];
  for (const key of u.rangeKeys ?? []) {
    const y = Math.floor(key / constants.COLS),
      x = key % constants.COLS;
    if (!walkable(b, y, x)) continue;
    if (!b.isReservedTile(y, x)) out.push({ x, y });
    else if (b.unitAt(y, x)?.alive) shared.push({ x, y });
  }
  return (out.length ? out : shared).sort((a, c) => distance(a, u) - distance(c, u));
}
function summon(b, u) {
  const state = u.mem.topaz;
  if (state.pet?.alive) return;
  for (const p of tiles(b, u)) {
    if (b.spawnToken(u, TOKEN, p.y, p.x, { dir: u.dir })) return;
  }
}
function attach(b, owner, pet) {
  const state = owner.mem.topaz;
  state.pet = pet;
  state.returnTo = null;
  state.travel = null;
  state.patrol = steps[['UP', 'RIGHT', 'DOWN', 'LEFT'].indexOf(owner.dir)];
  syncRange(b, owner);
}
const steps = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
function syncRange(b, owner) {
  const state = owner.mem.topaz;
  state.range = owner.rangeKeys.slice();
  b.setExtraRange(state.pet, state.range);
}
const inRange = (owner, p) => owner.rangeKeys.includes(p.y * constants.COLS + p.x);
const prey = (b, owner) => b.enemiesInKeys(owner.rangeKeys, owner.mem.topaz.pet, { canHitFly: false });

// Use the very same two-tile path to decide whether patrol should stop and to settle the attack.
function dashPlan(b, owner, from, target) {
  if (!inRange(owner, from)) return null;
  const dx = Math.round(target.x) - from.x;
  const dy = Math.round(target.y) - from.y;
  const length = Math.max(Math.abs(dx), Math.abs(dy));
  const [x, y] = length ? [dx / length, dy / length] : steps[['UP', 'RIGHT', 'DOWN', 'LEFT'].indexOf(owner.dir)];
  const keys = [from.y * constants.COLS + from.x];
  let landing = null;
  for (let i = 1; i <= 2; i++) {
    const p = { x: from.x + Math.round(i * x), y: from.y + Math.round(i * y) };
    if (!walkable(b, p.y, p.x)) break;
    keys.push(p.y * constants.COLS + p.x);
    landing = p;
  }
  const targets = b.enemiesInKeys(keys, owner.mem.topaz.pet, { canHitFly: false });
  return targets.length ? { targets, landing } : null;
}

function viableDash(b, owner, from, pool, preferred = null) {
  if (preferred) {
    const plan = dashPlan(b, owner, from, preferred);
    if (plan) return plan;
  }
  for (const target of pool) {
    if (target === preferred) continue;
    const plan = dashPlan(b, owner, from, target);
    if (plan) return plan;
  }
  return null;
}

// Find an in-range launch tile reachable by walking, not by teleporting over a fence.
// BFS chooses the shortest route, with deterministic cardinal step order.
function nextLaunchStep(b, owner, pet, pool) {
  if (!pool.length) return null;
  const queue = [{ x: pet.x, y: pet.y, first: null }];
  const seen = new Set([pet.y * constants.COLS + pet.x]);
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i];
    for (const [dx, dy] of steps) {
      const p = { x: from.x + dx, y: from.y + dy };
      const key = p.y * constants.COLS + p.x;
      if (seen.has(key) || !inRange(owner, p) || !walkable(b, p.y, p.x)) continue;
      seen.add(key);
      const first = from.first ?? p;
      if (viableDash(b, owner, p, pool)) return first;
      queue.push({ ...p, first });
    }
  }
  return null;
}
// Occupancy changes atomically on a tile. Publish intermediate positions to the
// same snapshots used by live clients, spectators and replays.
function travel(state, to, duration, patrol = false) {
  const pet = state.pet;
  const from = pet.mem.displayPosition ?? pet;
  state.travel = { fromX: from.x, fromY: from.y, x: to.x, y: to.y, duration, elapsed: 0, patrol };
  pet.mem.displayPosition = { x: from.x, y: from.y };
}
function pursue(b, owner, dt) {
  const state = owner.mem.topaz,
    pet = state.pet;
  if (!pet?.alive || !pet.deployed || !owner.deployed) return;
  if (owner.rangeKeys.length !== state.range.length || owner.rangeKeys.some((k, i) => k !== state.range[i]))
    syncRange(b, owner);
  const moving = state.travel;
  if (moving) {
    if (
      moving.patrol &&
      (pet.blocking.length ||
        pet.s.flags.stun ||
        !inRange(owner, moving) ||
        !walkable(b, moving.y, moving.x) ||
        viableDash(b, owner, pet, prey(b, owner)))
    ) {
      travel(state, pet, 0.18);
      return;
    }
    moving.elapsed += dt;
    const t = Math.min(1, moving.elapsed / moving.duration);
    pet.mem.displayPosition = {
      x: moving.fromX + (moving.x - moving.fromX) * t,
      y: moving.fromY + (moving.y - moving.fromY) * t,
    };
    if (t < 1) return;
    if (moving.patrol && !b.relocate(pet, moving.y, moving.x)) {
      travel(state, pet, 0.18);
      return;
    }
    state.travel = null;
    pet.mem.displayPosition = null;
  }
  if (!inRange(owner, pet)) {
    const home = state.returnTo ?? pet;
    const choices = tiles(b, owner).sort((a, c) => distance(a, home) - distance(c, home));
    if (state.returnTo && inRange(owner, home) && walkable(b, home.y, home.x)) choices.unshift(home);
    for (const p of choices) {
      const from = { x: pet.x, y: pet.y };
      if (!b.relocate(pet, p.y, p.x)) continue;
      pet.mem.displayPosition = from;
      travel(state, p, 0.3);
      state.returnTo = null;
      break;
    }
    return;
  }
  if (pet.blocking.length || pet.s.flags.stun) return;
  const pool = prey(b, owner);
  if (viableDash(b, owner, pet, pool)) return;
  const launchStep = nextLaunchStep(b, owner, pet, pool);
  if (launchStep) {
    state.patrol = [launchStep.x - pet.x, launchStep.y - pet.y];
    travel(state, launchStep, 1 / pet.def.raw.patrolSpeed, true);
    return;
  }
  const [dx, dy] = state.patrol;
  // Reverse at the edge. Turn sideways only when the lane is blocked.
  for (const [x, y] of [
    [dx, dy],
    [-dx, -dy],
    [-dy, dx],
    [dy, -dx],
  ]) {
    const p = { x: pet.x + x, y: pet.y + y };
    if (inRange(owner, p) && walkable(b, p.y, p.x)) {
      state.patrol = [x, y];
      travel(state, p, 1 / pet.def.raw.patrolSpeed, true);
      break;
    }
  }
}
function charge(b, owner, ctx) {
  const pet = ctx.attacker;
  const pool = prey(b, owner);
  const preferred = ctx.targets.find((e) => pool.includes(e));
  const plan = viableDash(b, owner, pet, pool, preferred);
  ctx.targets = plan?.targets ?? [];
  if (!plan) return;
  const { landing } = plan;
  const state = owner.mem.topaz;
  const home = { x: pet.x, y: pet.y };
  if (ctx.targets.length && landing && b.relocate(pet, landing.y, landing.x)) {
    pet.mem.displayPosition ??= home;
    travel(state, landing, 0.3);
    state.returnTo = inRange(owner, pet) ? null : home;
  }
}
export default function setup(sp) {
  sp.kits.register('char_x_hsr_topaz_one', () => ({
    install(b, u) {
      const state = (u.mem.topaz = { pet: null, remaining: 0, travel: null });
      const opts = { owner: u };
      b.on(
        'deploy',
        ({ unit, move }) => {
          if (!move && unit.ownerUnit === u && unit.defId === TOKEN) attach(b, u, unit);
        },
        opts,
      );
      b.on('tick', ({ dt }) => pursue(b, u, dt), opts);
      b.on(
        'death',
        ({ unit }) => {
          if (unit === u && state.pet?.alive) b.retreat(state.pet, { permanent: true });
          if (unit === state.pet && u.skill.active) u.skill.end('summonLost');
        },
        opts,
      );
      b.on(
        'damageApplied',
        ({ source, target }) => {
          if (source !== u || target.side !== 'enemy') return;
          const player = b.getPlayer(u.ownerId);
          player.topazDebt = { source: u, target };
        },
        opts,
      );
      b.on(
        'damageOutput',
        (ctx) => {
          const debt = b.getPlayer(u.ownerId)?.topazDebt;
          if (!u.alive || !u.deployed || debt?.source !== u || debt.target !== ctx.target) return;
          ctx.amount *= ctx.source?.kind === 'token' && ctx.source.def?.raw?.kind === 'summon' ? 1.3 : 1.15;
        },
        opts,
      );
      b.on(
        'beforeAttack',
        (ctx) => {
          if (ctx.attacker === state.pet) charge(b, u, ctx);
        },
        opts,
      );
      b.on(
        'attack',
        ({ attacker, targets }) => {
          if (attacker !== state.pet || !u.skill.active || !state.remaining) return;
          for (const target of targets) {
            if (!target.alive) continue;
            b.dealDamage({ source: attacker, target, amount: attacker.s.atk, type: 'phys', isSkill: true });
            if (target.alive) b.applyStatus(target, 'stun', { duration: 1, source: attacker });
          }
          if (--state.remaining === 0) u.skill.end('spent');
        },
        opts,
      );
    },
    skill: {
      kind: 'toggle',
      trigger: 'SEARCH',
      allyTargets: false,
      endCooldown: 10,
      searchTrigger({ battle, unit }) {
        const pet = unit.mem.topaz.pet;
        return pet?.alive ? prey(battle, unit).length > 0 : tiles(battle, unit).length > 0;
      },
      onStart({ battle, unit }) {
        summon(battle, unit);
        unit.mem.topaz.remaining = 3;
      },
    },
  }));
}
