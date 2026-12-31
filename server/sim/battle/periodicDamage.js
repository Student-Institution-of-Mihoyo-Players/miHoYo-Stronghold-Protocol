// A periodic effect owns its clock. A detonation reads the same payload without advancing that clock.
// [ASSUMED] Public script limits, including extensions and distinct keys.
const maxTicks = 600;
const maxEffects = 256;
const pulses = new WeakMap();
export function applyDot(battle, target, spec) {
  if (!spec || typeof spec !== 'object') return null;
  const {
    key,
    source,
    type = 'phys',
    amount,
    atkRatio,
    initialAtk,
    ticks,
    interval = 1,
    tags = [],
    isSkill = true,
    canDodge = false,
    extend = true,
    refresh = 'independent',
  } = spec;
  const payload = atkRatio ?? amount;
  if (
    typeof key !== 'string' ||
    !key.trim() ||
    !Number.isFinite(payload) ||
    payload <= 0 ||
    !Array.isArray(tags) ||
    !source ||
    !target?.alive ||
    !(interval >= battle.dt) ||
    !Number.isFinite(interval) ||
    !Number.isSafeInteger(ticks) ||
    ticks < 1 ||
    ticks > maxTicks
  )
    return null;
  const bonus = extend ? (battle.dotExtension?.(source, target) ?? 0) : 0;
  const base = ticks + Math.floor(bonus / interval + 1e-9);
  const extended = battle.areaAttack?.extend(target, { source, key, tags: ['dot'] });
  const total = Math.min(maxTicks, base * (extended ? 1.25 : 1));
  if (base > maxTicks || !Number.isFinite(total * interval)) return null;
  if (target.buffs.filter((buff) => pulses.has(buff)).length >= maxEffects) return null;
  const start = battle.time;
  const labels = tags.includes('dot') ? tags : [...tags, 'dot'];
  let lastAtk = initialAtk ?? source.s.atk;

  const snapshot = () => {
    if (source.alive && source.deployed) lastAtk = source.s.atk;
  };
  function pulse(victim, scale) {
    snapshot();
    const value = scale * (atkRatio == null ? amount : lastAtk * atkRatio);
    if (!(value > 0) || !victim.alive || !victim.deployed) return;
    battle.dealDamage({
      source,
      credit: source,
      target: victim,
      amount: value,
      type,
      attackType: 'BUFF',
      calculation: 'precomputed',
      canDodge,
      ignoreSelect: true,
      isSkill,
      tags: labels.slice(),
    });
  }
  function attach(victim, mode, tick = 1, spread = false, span = total) {
    let count = Math.floor(span + 1e-9);
    const effect = battle.addBuff(victim, {
      key,
      source,
      tags: labels,
      visible: true,
      // Keep one visible key per source, but expire each application by object identity.
      refresh: mode,
      maxStacks: mode === 'independent' ? maxEffects : 1,
      // The buff pass can include the application frame. Remove immediately after the last paid tick.
      durationResolved: true,
      spread,
      duration: Math.max(0, start + span * interval - battle.time) + battle.dt,
      onTick({ buff }) {
        snapshot();
        if (tick > count || battle.time + 1e-9 < start + tick * interval) return;
        tick++;
        pulse(victim, 1);
        if (tick > count && count === span) battle.removeBuff(victim, buff);
      },
    });
    if (effect)
      pulses.set(effect, {
        pulse,
        transfer(to, spread = false) {
          // A lethal natural tick has already advanced the clock. Never replay it or renew the duration.
          if (tick <= count || battle.time < start + span * interval)
            return attach(to, 'independent', tick, spread, span);
        },
        extend(seconds, max) {
          const left = start + span * interval - battle.time;
          const add = Math.min(seconds, max - left, (maxTicks - span) * interval);
          if (!(add > 0)) return false;
          span += add / interval;
          count = Math.floor(span + 1e-9);
          effect.timeLeft += add;
          effect.duration = Math.max(effect.duration, effect.timeLeft);
          return true;
        },
      });
    return effect;
  }
  return attach(target, refresh);
}

export const hasSpreadDot = (buff) => pulses.has(buff);

// An independent cursor keeps the original deadline and never replays paid ticks.
export function spreadDot(buff, to) {
  const clock = pulses.get(buff);
  if (!clock) return null;
  if (to.buffs.filter((b) => pulses.has(b)).length >= maxEffects) return false;
  return !!clock.transfer(to, true);
}

export function transferDots(battle, from, to, eligible) {
  let room = maxEffects - to.buffs.filter((b) => pulses.has(b)).length;
  for (const buff of from.buffs.slice()) {
    const clock = pulses.get(buff);
    if (!clock || !eligible(buff.source)) continue;
    battle.removeBuff(from, buff);
    if (room > 0 && clock.transfer(to)) room--;
  }
}

/** Lengthen every periodic effect on `target` by `seconds`, to at most `max` seconds left; never shortens one. */
export function extendDots(target, seconds, max = Infinity) {
  let n = 0;
  if (target?.alive && seconds > 0) for (const buff of target.buffs) if (pulses.get(buff)?.extend(seconds, max)) n++;
  return n;
}

export function detonateDots(targets, scale) {
  // Snapshot the whole cast so a transfer into another selected enemy cannot fire twice.
  const hits = [];
  for (const target of targets)
    for (const buff of target.buffs) {
      const clock = pulses.get(buff);
      if (clock) hits.push({ target, buff, clock });
    }
  for (const { target, buff, clock } of hits) {
    if (target.alive && target.buffs.includes(buff)) clock.pulse(target, scale);
  }
}
