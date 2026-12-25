import { kit, math } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_sunday_one';
const SKILL_ID = 'skx_hsr_sunday_benison';
const DMG_BUFF_KEY = 'plugin:hsr-sunday:benison-dmg';
const THORNS_BUFF_KEY = 'plugin:hsr-sunday:thorns';
const PAPER_DOLL_FX = 'plugin:hsr-sunday:paper_doll';
const TRAIN_IMPACT_EVENT = 'hsr:trainImpact';
const TRAIN_IMPACT_TAGS = new Set(['express_rail_train', 'train_impact', 'hsr_train']);

const battleStates = new WeakMap();

function stateOf(battle) {
  let st = battleStates.get(battle);
  if (!st) {
    st = {
      auraHolders: new WeakMap(), // allyUnit -> Map<sundayUnit, { dmgBonus: number, spPerSec: number }>
      thorns: new Map(), // enemyUnit -> { lastX, lastY, dist, secAcc, source, snapshotAtk, ratio, seq, expiring }
      thornsTickInstalled: false,
      buffSeq: 0,
    };
    battleStates.set(battle, st);
  }
  return st;
}

function ensureThornsTick(battle) {
  const bState = stateOf(battle);
  if (bState.thornsTickInstalled) return;
  bState.thornsTickInstalled = true;
  battle.on('tick', ({ dt }) => {
    if (!bState.thorns.size) return;
    for (const [enemy, entry] of [...bState.thorns]) {
      if (!enemy.alive || !enemy.deployed) {
        bState.thorns.delete(enemy);
        continue;
      }
      const movedStep = math.hypot(enemy.x - entry.lastX, enemy.y - entry.lastY);
      entry.lastX = enemy.x;
      entry.lastY = enemy.y;
      if (movedStep > 0) entry.dist += movedStep;
      if (entry.source.alive) entry.snapshotAtk = entry.source.s.atk;
      entry.secAcc += dt;
      while (entry.secAcc + 1e-9 >= 1) {
        entry.secAcc -= 1;
        const moved = entry.dist;
        entry.dist = 0;
        if (moved > 0 && enemy.alive) {
          const atk = entry.source.alive ? entry.source.s.atk : entry.snapshotAtk;
          // [ASSUMED] 1 tile = 1 meter; Thorns deals Arts damage.
          const amount = atk * entry.ratio * moved;
          if (amount > 0) {
            battle.dealDamage({
              source: entry.source,
              target: enemy,
              amount,
              type: 'arts',
              attackType: 'BUFF',
              calculation: 'precomputed',
              canDodge: false,
              ignoreSelect: true,
              tags: ['plugin:hsr-sunday', 'thorns', 'dot'],
            });
          }
        }
      }
      if (entry.expiring || !enemy.findBuff(THORNS_BUFF_KEY)) {
        bState.thorns.delete(enemy);
      }
    }
  });
}

function sourceSkillActive(src) {
  return !!(src && src.alive && src.deployed && src.skill && src.skill.active && src.skill.id === SKILL_ID);
}

function syncAuraTarget(battle, target) {
  const bState = stateOf(battle);
  const sources = bState.auraHolders.get(target);
  if (!target || !target.alive || !target.deployed) {
    if (sources) sources.clear();
    return;
  }
  let bestDmg = 0;
  let bestDmgSource = null;
  if (sources) {
    for (const [src, entry] of sources) {
      if (!sourceSkillActive(src)) {
        sources.delete(src);
        continue;
      }
      if (entry.dmgBonus > bestDmg || (entry.dmgBonus === bestDmg && bestDmgSource && src.id < bestDmgSource.id)) {
        bestDmg = entry.dmgBonus;
        bestDmgSource = src;
      }
    }
  }
  const cur = target.findBuff(DMG_BUFF_KEY);
  const curVal = cur?.data?.v ?? 0;
  if (!(bestDmg > 0)) {
    if (cur) battle.removeBuff(target, cur);
    return;
  }
  if (cur && Math.abs(curVal - bestDmg) <= 1e-12) {
    cur.source = bestDmgSource;
    return;
  }
  battle.addBuff(target, {
    key: DMG_BUFF_KEY,
    source: bestDmgSource,
    visible: true,
    tags: ['plugin:hsr-sunday'],
    mods: { dmgDealtMul: 1 + bestDmg },
    data: { v: bestDmg },
  });
}

function bestSpSource(battle, target) {
  const sources = stateOf(battle).auraHolders.get(target);
  if (!sources) return null;
  let bestVal = 0;
  let winner = null;
  for (const [src, entry] of sources) {
    if (!sourceSkillActive(src)) {
      sources.delete(src);
      continue;
    }
    if (entry.spPerSec > bestVal || (entry.spPerSec === bestVal && winner && src.id < winner.id)) {
      bestVal = entry.spPerSec;
      winner = src;
    }
  }
  return winner;
}

function setAura(battle, target, sunday, values) {
  const bState = stateOf(battle);
  let sources = bState.auraHolders.get(target);
  if (!sources) {
    sources = new Map();
    bState.auraHolders.set(target, sources);
  }
  sources.set(sunday, values);
  syncAuraTarget(battle, target);
}

function clearAuraTarget(battle, target, sunday) {
  const sources = stateOf(battle).auraHolders.get(target);
  if (sources) sources.delete(sunday);
  syncAuraTarget(battle, target);
}

function refreshRangeAura(battle, unit) {
  const state = unit.mem.sunday;
  if (!state) return;
  const current = new Set(battle.alliesInGrid(unit).filter((a) => a !== unit && a.alive && a.deployed));
  for (const prev of state.tracked) {
    if (!current.has(prev)) clearAuraTarget(battle, prev, unit);
  }
  const values = { dmgBonus: state.dmgBonus, spPerSec: state.spPerSec };
  for (const ally of current) {
    setAura(battle, ally, unit, values);
  }
  state.tracked = current;
}

function clearAuraFrom(battle, unit) {
  const state = unit.mem.sunday;
  if (!state) return;
  for (const ally of state.tracked) clearAuraTarget(battle, ally, unit);
  state.tracked.clear();
}

function applyThorns(battle, sunday, enemy) {
  const state = sunday.mem.sunday;
  if (!state || !sunday.alive || !sunday.deployed) return;
  if (!enemy || !enemy.alive || !enemy.deployed || enemy.side !== 'enemy') return;
  return putThorns(battle, enemy, {
    source: sunday,
    snapshotAtk: sunday.s.atk,
    ratio: state.thornsRatio,
    duration: state.thornsDur,
  });
}

function putThorns(battle, enemy, { source, snapshotAtk, ratio, duration, spread = false }) {
  if (!enemy?.alive || !enemy.deployed || enemy.side !== 'enemy') return false;
  ensureThornsTick(battle);
  const bState = stateOf(battle);
  let entry = bState.thorns.get(enemy);
  if (entry) {
    // Preserve accumulated movement in the current 1-second window and keep the strongest Sunday source.
    entry.expiring = false;
    if (!entry.source.alive || snapshotAtk >= entry.snapshotAtk) {
      entry.source = source;
      entry.snapshotAtk = snapshotAtk;
    }
    if (ratio > entry.ratio) entry.ratio = ratio;
    // Spreading an already-applied copy must not shorten a longer recipient effect.
    if (spread) duration = Math.max(duration, enemy.findBuff(THORNS_BUFF_KEY)?.timeLeft ?? 0);
  } else {
    entry = {
      lastX: enemy.x,
      lastY: enemy.y,
      dist: 0,
      secAcc: 0,
      source,
      snapshotAtk,
      ratio,
      seq: 0,
      expiring: false,
    };
    bState.thorns.set(enemy, entry);
  }
  const mySeq = ++bState.buffSeq;
  entry.seq = mySeq;
  const added = battle.addBuff(enemy, {
    key: THORNS_BUFF_KEY,
    source: entry.source,
    duration,
    durationResolved: spread,
    spread,
    refresh: 'replace',
    visible: true,
    tags: ['plugin:hsr-sunday', 'thorns'],
    onSpread({ battle, target, buff }) {
      return putThorns(battle, target, {
        source: entry.source,
        snapshotAtk: entry.source.alive ? entry.source.s.atk : entry.snapshotAtk,
        ratio: entry.ratio,
        duration: buff.timeLeft,
        spread: true,
      });
    },
    onExpire() {
      // Allow the final tick's post-movement handler to settle the 5th second cleanly before cleanup.
      if (entry.seq === mySeq) entry.expiring = true;
    },
    onRemove() {
      if (entry.seq === mySeq) bState.thorns.delete(enemy);
    },
  });
  return !!added;
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const dmgBonus = kit.num(bb?.dmg_bonus, 0.15);
    const spPerSec = kit.num(bb?.sp_per_sec, 1);
    const endCooldown = kit.num(bb?.end_cooldown, 7);
    const thornsRatio = kit.num(bb?.thorns_ratio, 0.5);
    const thornsDur = kit.num(bb?.thorns_duration, 5);

    return {
      skill: {
        kind: 'duration',
        trigger: 'SP_FULL',
        allyTargets: false,
        endCooldown,
        attack: { noAttack: true },
        onStart({ battle, unit, skill }) {
          const state = unit.mem.sunday;
          state.elapsed = 0;
          state.pulses = 0;
          state.fxAcc = 0;
          state.maxPulses = Math.max(1, Math.floor(kit.num(skill?.duration, 7) + 1e-9));
          battle.fx('plugin', { x: unit.x, y: unit.y, id: unit.id, skill: PAPER_DOLL_FX });
          refreshRangeAura(battle, unit);
        },
        onTick({ battle, unit, dt }) {
          const state = unit.mem.sunday;
          refreshRangeAura(battle, unit);
          state.elapsed += dt;
          state.fxAcc += dt;
          if (state.fxAcc + 1e-9 >= 1.75) {
            state.fxAcc -= 1.75;
            battle.fx('plugin', { x: unit.x, y: unit.y, id: unit.id, skill: PAPER_DOLL_FX });
          }
          while (state.pulses < state.maxPulses && state.elapsed + 1e-9 >= state.pulses + 1) {
            state.pulses += 1;
            for (const ally of state.tracked) {
              if (!ally.alive || !ally.deployed) continue;
              if (bestSpSource(battle, ally) !== unit) continue;
              kit.giveSp(ally, state.spPerSec, 'skill');
            }
          }
        },
        onEnd({ battle, unit }) {
          clearAuraFrom(battle, unit);
        },
      },
      install(battle, unit) {
        unit.mem.sunday = {
          dmgBonus,
          spPerSec,
          thornsRatio,
          thornsDur,
          elapsed: 0,
          pulses: 0,
          fxAcc: 0,
          maxPulses: 7,
          tracked: new Set(),
        };

        battle.on(
          'death',
          ({ unit: departed }) => {
            if (departed.id === unit.id) {
              clearAuraFrom(battle, unit);
              return;
            }
            if (unit.mem.sunday.tracked.has(departed)) {
              unit.mem.sunday.tracked.delete(departed);
              clearAuraTarget(battle, departed, unit);
            }
          },
          { owner: unit },
        );

        battle.on(
          'deploy',
          ({ unit: arrived }) => {
            if (sourceSkillActive(unit) && (arrived.id === unit.id || arrived.side === 'ally')) {
              refreshRangeAura(battle, unit);
            }
          },
          { owner: unit },
        );

        // Talent: apply 5s Thorns when an Astral Express train impacts an enemy.
        battle.on(
          'damageApplied',
          (ctx) => {
            if (!unit.alive || !unit.deployed) return;
            const enemy = ctx?.target;
            if (!enemy || enemy.side !== 'enemy' || !enemy.alive) return;
            if (ctx.source?.ownerId && ctx.source.ownerId !== unit.ownerId) return;
            const tags = ctx.dmg?.tags;
            if (!Array.isArray(tags) || !tags.some((t) => TRAIN_IMPACT_TAGS.has(t))) return;
            applyThorns(battle, unit, enemy);
          },
          { owner: unit },
        );

        battle.on(
          TRAIN_IMPACT_EVENT,
          (ev) => {
            if (!unit.alive || !unit.deployed) return;
            const enemy = ev?.enemy ?? ev?.target;
            if (!enemy || enemy.side !== 'enemy' || !enemy.alive) return;
            const ownerId = ev?.ownerId ?? ev?.source?.ownerId ?? null;
            if (ownerId && ownerId !== unit.ownerId) return;
            applyThorns(battle, unit, enemy);
          },
          { owner: unit },
        );
      },
    };
  });
}
