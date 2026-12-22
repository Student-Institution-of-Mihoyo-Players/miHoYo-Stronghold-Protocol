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
  const count = ticks + Math.floor(bonus / interval + 1e-9);
  if (count > maxTicks || !Number.isFinite(count * interval)) return null;
  if (target.buffs.filter((buff) => pulses.has(buff)).length >= maxEffects) return null;
  const start = battle.time;
  const labels = tags.includes('dot') ? tags : [...tags, 'dot'];
  let lastAtk = initialAtk ?? source.s.atk;
  let tick = 1;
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
  function attach(victim, mode) {
    const effect = battle.addBuff(victim, {
      key,
      source,
      tags: labels,
      visible: true,
      // Keep one visible key per source, but expire each application by object identity.
      refresh: mode,
      maxStacks: mode === 'independent' ? maxEffects : 1,
      // The buff pass can include the application frame. Remove immediately after the last paid tick.
      duration: Math.max(0, start + count * interval - battle.time) + battle.dt,
      onTick({ buff }) {
        snapshot();
        if (battle.time + 1e-9 < start + tick * interval) return;
        tick++;
        pulse(victim, 1);
        if (tick > count) battle.removeBuff(victim, buff);
      },
    });
    if (effect)
      pulses.set(effect, {
        pulse,
        transfer(to) {
          // A lethal natural tick has already advanced the clock. Never replay it or renew the duration.
          if (tick <= count) return attach(to, 'independent');
        },
      });
    return effect;
  }
  return attach(target, refresh);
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
