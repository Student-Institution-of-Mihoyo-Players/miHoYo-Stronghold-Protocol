import { constants, kit, math } from 'sp:sdk@1';

const TOKEN = 'token_x_hsr_summeretto_robin_musician';
const DEF_DOWN = 'plugin:hsr-summeretto-robin:def-down';
const STEP = 0.1; // seconds between two roaming / aura steps: the snapshot rate, and cheap for the script budget
const EDGE = 1e-6;
const { COLS } = constants;
const FOUR_WAYS = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

const keyOf = (unit) => unit.tileR * COLS + unit.tileC;
const onField = (unit) => unit.alive && unit.deployed && !unit.hidden;

// ---- DEF reduction: several Robins do not add up, the strongest one applies ----------------------------------------

const auras = new WeakMap(); // battle -> Map<enemy, Map<robin, share of DEF removed>>

function setDefDown(battle, enemy, robin, value) {
  let targets = auras.get(battle);
  if (!targets) auras.set(battle, (targets = new Map()));
  let sources = targets.get(enemy);
  if (!sources) targets.set(enemy, (sources = new Map()));
  if (value > 0) sources.set(robin, value);
  else sources.delete(robin);
  if (!sources.size) targets.delete(enemy);
  let best = 0;
  let from = null;
  for (const [source, v] of sources)
    if (v > best) {
      best = v;
      from = source;
    }
  if (!enemy.alive) return;
  const buff = enemy.findBuff(DEF_DOWN);
  if (!from) {
    if (buff) battle.removeBuff(enemy, buff);
  } else if (!buff) {
    battle.addBuff(enemy, {
      key: DEF_DOWN,
      source: from,
      refresh: 'replace',
      visible: true,
      tags: ['debuff'],
      spreadable: false, // tied to her range
      mods: { defPct: -best },
    });
  } else if (buff.mods.defPct !== -best) {
    // Same effect, new strength: not another application of a debuff.
    buff.source = from;
    buff.mods = { defPct: -best };
    enemy.markDirty();
  }
}

// ---- Clear Sky Musicians: fly inside her range --------------------------------------------------------------------

/** The next tile on the shortest way from `from` to `to` over `area` (tile keys), or null. */
function nextTile(area, from, to) {
  if (from === to) return to;
  const seen = new Set([to]);
  const queue = [to];
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i];
    const row = Math.floor(key / COLS);
    const col = key % COLS;
    for (const [dr, dc] of FOUR_WAYS) {
      if (col + dc < 0 || col + dc >= COLS) continue;
      const next = (row + dr) * COLS + col + dc;
      if (next === from) return key;
      if (!area.has(next) || seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return null;
}

const clampTo = (value, tile) => Math.max(tile - 0.5 + EDGE, Math.min(tile + 0.5 - EDGE, value));

/** Move up to `distance` tiles straight towards (x, y); true when it arrived. */
function flyTowards(battle, unit, x, y, distance) {
  const dx = x - unit.x;
  const dy = y - unit.y;
  const left = math.hypot(dx, dy);
  if (left <= 1e-6) return true;
  const share = Math.min(1, distance / left);
  unit.x += dx * share;
  unit.y += dy * share;
  unit.moving = true;
  const row = Math.round(unit.y);
  const col = Math.round(unit.x);
  if (row !== unit.tileR || col !== unit.tileC) {
    unit.tileR = row;
    unit.tileC = col;
    unit.ground = battle.grid.isLow(row, col); // over high ground it blocks no ground enemy
    battle.refreshRange(unit);
  }
  return share === 1;
}

function roam(battle, robin, state) {
  const area = new Set(
    robin.rangeKeys.filter((key) => battle.grid.inRect(Math.floor(key / COLS), key % COLS)).sort((a, b) => a - b),
  );
  const tiles = [...area];
  const claimed = new Set();
  for (const musician of state.musicians) {
    const { unit } = musician;
    unit.moving = false;
    if (!onField(unit) || !unit.canAct || unit.s.flags.noMove || unit.blocking.length) continue;
    const distance = unit.s.moveSpeed * constants.MOVE_SCALE * STEP;
    if (!(distance > 0)) continue;

    // An enemy nobody blocks and no other musician flies to comes first, then the nearest one.
    let target = null;
    let best = null;
    for (const enemy of battle.enemiesInKeys(robin.rangeKeys, unit, { canHitFly: true })) {
      const tile = Math.round(enemy.y) * COLS + Math.round(enemy.x);
      if (!area.has(tile)) continue;
      const rank = (enemy.blockedBy ? 2 : 0) + (claimed.has(enemy) ? 1 : 0);
      const far = enemy === musician.target ? -1 : math.hypot(enemy.x - unit.x, enemy.y - unit.y);
      if (best && (rank > best[0] || (rank === best[0] && far >= best[1]))) continue;
      best = [rank, far];
      target = enemy;
    }
    musician.target = target;

    let goal;
    if (target) {
      claimed.add(target);
      goal = Math.round(target.y) * COLS + Math.round(target.x);
    } else {
      // Nobody to fight: patrol her tiles in a fixed order.
      const next = () => tiles[(musician.step += tiles.length > 3 ? 3 : 1) % tiles.length];
      if (!area.has(musician.goal)) musician.goal = next();
      if (keyOf(unit) === musician.goal && flyTowards(battle, unit, unit.tileC, unit.tileR, 0)) musician.goal = next();
      goal = musician.goal;
    }
    const here = keyOf(unit);
    // Outside her range (she was moved): straight back to her.
    const tile = nextTile(area, here, goal) ?? keyOf(robin);
    const row = Math.floor(tile / COLS);
    const col = tile % COLS;
    if (target && tile === goal && here === goal)
      flyTowards(battle, unit, clampTo(target.x, col), clampTo(target.y, row), distance);
    else flyTowards(battle, unit, col, row, distance);
  }
}

// ---- One set of listeners for all Robins of a battle: every callback counts against the script budget ---------------

const performers = new WeakMap(); // battle -> Map<robin, her callbacks>

function perform(battle) {
  let robins = performers.get(battle);
  if (robins) return robins;
  performers.set(battle, (robins = new Map()));
  const all = (name, unit) => {
    for (const robin of robins.values()) robin[name](unit);
  };
  battle.on('attack', ({ attacker, isSkill }) => {
    // An attack made while a timed skill runs is still a basic attack. The attack of an instant skill is the cast.
    if (attacker?.side === 'ally' && (!isSkill || kit.skillBusy(attacker))) all('attack', attacker);
  });
  battle.on('skillStart', ({ unit }) => all('cast', unit));
  battle.on('death', ({ unit }) => all('gone', unit));
  battle.every(STEP, () => all('step'));
  return robins;
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_summeretto_robin_one', (bb) => {
    const perAttack = kit.num(bb?.stack_attack, 1);
    const perSkill = kit.num(bb?.stack_skill, 2);
    const perSecond = kit.num(bb?.stack_per_second, 2);
    const threshold = Math.max(1, kit.num(bb?.stack_count, 30));
    const maxStacks = kit.num(bb?.stack_max, 300);
    const reward = kit.num(bb?.sp, 3);
    const maxMusicians = kit.num(bb?.musician_max, 3);
    const flySpeed = kit.num(bb?.musician_speed, 0.3);
    const spPerSecond = kit.num(bb?.sp_per_sec, 0.5);
    const defPerStack = kit.num(bb?.def_per_stack, 0.001);
    const loss = kit.num(bb?.stack_loss, 0.5);

    const alliesInRange = (battle, unit) => battle.alliesInGrid(unit).filter((ally) => ally.kind === 'op');

    /** One pulse of Energy for each full second the skill has run. */
    function pulse(battle, unit, state) {
      while (battle.time - state.startedAt + 1e-6 >= state.pulses + 1) {
        state.pulses++;
        for (const ally of alliesInRange(battle, unit)) kit.giveSp(ally, spPerSecond, 'skill');
      }
    }

    const defDown = (state) => Math.min(1, state.stacks.count * defPerStack);

    function refreshAura(battle, unit, state, on) {
      const now = new Set(on ? battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }) : []);
      for (const enemy of state.weakened) if (!now.has(enemy)) setDefDown(battle, enemy, unit, 0);
      for (const enemy of now) setDefDown(battle, enemy, unit, defDown(state));
      state.weakened = now;
    }

    function deployMusician(battle, unit, state) {
      if (state.musicians.length >= maxMusicians) return;
      const { tileR, tileC } = unit;
      // `lethaniaPursuit` is the engine's option for a summon that shares tiles and is placed, moved and blocking by
      // its exact position. Nothing else of the Leithania bond comes with it.
      const musician = battle.spawnToken(unit, TOKEN, tileR, tileC, {
        lethaniaPursuit: true,
        position: { x: tileC, y: tileR },
        stats: { moveSpeed: flySpeed / constants.MOVE_SCALE },
        kit: {
          install(_battle, token) {
            token.motion = 'FLY';
          },
        },
      });
      if (musician) state.musicians.push({ unit: musician, target: null, goal: -1, step: state.spawned++ * 5 });
    }

    function gainStacks(battle, unit, state, ally, amount) {
      if (!onField(unit) || !ally || ally.side !== 'ally' || ally.kind === 'device' || !onField(ally)) return;
      if (!unit.rangeKeySet.has(keyOf(ally)) || !battle.allySelectable(ally, unit)) return;
      let second = state.seconds.get(ally);
      if (!second || battle.time + 1e-9 >= second.from + 1)
        state.seconds.set(ally, (second = { from: battle.time, count: 0 }));
      const gain = Math.min(amount, perSecond - second.count, maxStacks - state.stacks.count);
      if (!(gain > 0)) return;
      second.count += gain;
      state.stacks.count += gain;
      if (unit.skill.active) for (const enemy of state.weakened) setDefDown(battle, enemy, unit, defDown(state));
      // Counted apart from the current value, which her skill halves.
      state.gathered += gain;
      while (state.gathered >= threshold) {
        state.gathered -= threshold;
        kit.giveSp(unit, reward, 'talent');
        deployMusician(battle, unit, state);
      }
    }

    return {
      skill: {
        kind: 'duration',
        trigger: 'SP_FULL',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 5),
        attack: { noAttack: true },
        onStart({ battle, unit }) {
          const state = unit.mem.summerettoRobin;
          state.startedAt = battle.time;
          state.pulses = 0;
          refreshAura(battle, unit, state, true);
        },
        onEnd({ battle, unit, reason }) {
          const state = unit.mem.summerettoRobin;
          if (reason !== 'death') pulse(battle, unit, state);
          refreshAura(battle, unit, state, false);
          state.stacks.count = Math.floor(state.stacks.count * (1 - loss));
        },
      },
      install(battle, unit) {
        const stacks = { id: 'ambience', count: 0, max: maxStacks };
        const state = {
          stacks,
          gathered: 0,
          seconds: new Map(), // ally -> { from, count } of its running second
          musicians: [],
          spawned: 0,
          weakened: new Set(),
          startedAt: 0,
          pulses: 0,
        };
        unit.mem.summerettoRobin = state;
        unit.mem.traitStacks = [stacks];

        perform(battle).set(unit, {
          attack: (ally) => gainStacks(battle, unit, state, ally, perAttack),
          cast: (ally) => gainStacks(battle, unit, state, ally, perSkill),
          gone(other) {
            if (other === unit) {
              refreshAura(battle, unit, state, false);
              const band = state.musicians;
              state.musicians = [];
              for (const { unit: musician } of band)
                if (musician.alive) battle.retreat(musician, { permanent: true, reason: 'expired' });
              // A new deployment starts from nothing.
              stacks.count = 0;
              state.gathered = 0;
              state.seconds.clear();
              return;
            }
            state.seconds.delete(other);
            state.musicians = state.musicians.filter((musician) => musician.unit !== other);
            if (state.weakened.delete(other)) setDefDown(battle, other, unit, 0);
          },
          step() {
            if (!onField(unit)) return;
            if (state.musicians.length) roam(battle, unit, state);
            if (!unit.skill.active) return;
            pulse(battle, unit, state);
            refreshAura(battle, unit, state, true);
          },
        });
      },
    };
  });
}
