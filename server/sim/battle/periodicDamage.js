// A periodic effect owns its clock. A detonation reads the same payload without advancing that clock.
const pulses = new WeakMap();
export function registerPulse(buff, pulse) {
  pulses.set(buff, pulse);
}

export function applyDot(
  battle,
  target,
  {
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
  },
) {
  if (
    !source ||
    !target?.alive ||
    !(interval > 0) ||
    !Number.isFinite(interval) ||
    !Number.isSafeInteger(ticks) ||
    ticks < 1
  )
    return null;
  const bonus = extend ? (battle.dotExtension?.(source) ?? 0) : 0;
  const count = ticks + Math.floor(bonus / interval + 1e-9);
  const start = battle.time;
  const labels = tags.includes('dot') ? tags : [...tags, 'dot'];
  let lastAtk = initialAtk ?? source.s.atk;
  let tick = 1;
  const snapshot = () => {
    if (source.alive && source.deployed) lastAtk = source.s.atk;
  };
  function pulse(scale) {
    snapshot();
    const value = scale * (atkRatio == null ? amount : lastAtk * atkRatio);
    if (!(value > 0) || !target.alive || !target.deployed) return;
    battle.dealDamage({
      source,
      credit: source,
      target,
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
  const effect = battle.addBuff(target, {
    key,
    source,
    tags: labels,
    visible: true,
    // Keep one visible key per source, but expire each application by object identity.
    refresh,
    maxStacks: refresh === 'independent' ? Infinity : 1,
    // The buff pass can include the application frame. Remove immediately after the last paid tick.
    duration: count * interval + battle.dt,
    onTick({ buff }) {
      snapshot();
      if (battle.time + 1e-9 < start + tick * interval) return;
      tick++;
      pulse(1);
      if (tick > count) battle.removeBuff(target, buff);
    },
  });
  if (effect) registerPulse(effect, pulse);
  return effect;
}

export function detonateDots(target, scale) {
  for (const buff of target.buffs.slice()) {
    if (!target.alive) break;
    if (target.buffs.includes(buff)) pulses.get(buff)?.(scale);
  }
}
