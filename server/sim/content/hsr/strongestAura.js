/**
 * Shared strongest-effect coordinator for source-driven buffs whose lifetime tracks active
 * sources rather than fixed timers ("同名效果取最高").
 * @param {string} key
 * @param {{ mods: (v: number) => object, visible?: boolean, sourceActive?: (src: object) => boolean, spreadLinked?: boolean, wrap?: (target: object, fn: () => void) => void }} opts
 */
export function strongestSourceBuff(
  key,
  { mods, visible = false, sourceActive = null, spreadLinked = false, wrap = null } = {},
) {
  const holders = new WeakMap(); // target -> Map<sourceUnit, number>
  const run = (target, fn) => (wrap ? wrap(target, fn) : fn());
  const roots = new WeakMap(); // copied target -> Map<source, original target>
  const copies = new WeakMap(); // original target -> Map<source, Set<copied target>>

  function unlink(target, source) {
    const origin = roots.get(target)?.get(source);
    if (!origin) return;
    roots.get(target).delete(source);
    copies.get(origin)?.get(source)?.delete(target);
  }

  function clearCopies(battle, target, source) {
    const linked = copies.get(target)?.get(source);
    if (!linked) return;
    copies.get(target).delete(source);
    for (const recipient of linked) {
      roots.get(recipient)?.delete(source);
      holders.get(recipient)?.delete(source);
      sync(battle, recipient);
    }
  }

  function spreadTo({ battle, unit, target, buff }) {
    const source = buff.source;
    const origin = roots.get(unit)?.get(source) ?? unit;
    const val = holders.get(unit)?.get(source);
    if (!(val > 0) || !source?.alive || !source.deployed || !holders.get(origin)?.has(source)) return false;
    let sources = holders.get(target);
    if (!sources) holders.set(target, (sources = new Map()));
    // Never turn an original application into a copy (or change its designated target).
    if (!sources.has(source)) {
      let origins = roots.get(target);
      if (!origins) roots.set(target, (origins = new Map()));
      origins.set(source, origin);
      let bySource = copies.get(origin);
      if (!bySource) copies.set(origin, (bySource = new Map()));
      let linked = bySource.get(source);
      if (!linked) bySource.set(source, (linked = new Set()));
      linked.add(target);
      sources.set(source, val);
    }
    sync(battle, target, true, source);
    return !!target.findBuff(key);
  }

  function sync(battle, target, spread = false, spreadSource = null) {
    const sources = holders.get(target);
    if (!target || !target.alive || !target.deployed) {
      if (sources)
        for (const src of [...sources.keys()]) {
          sources.delete(src);
          unlink(target, src);
          clearCopies(battle, target, src);
        }
      return;
    }
    let best = 0;
    let bestSource = null;
    if (sources) {
      for (const [src, val] of sources) {
        if (!src.alive || !src.deployed || (sourceActive && !sourceActive(src))) {
          sources.delete(src);
          unlink(target, src);
          clearCopies(battle, target, src);
          continue;
        }
        if (val > best) {
          best = val;
          bestSource = src;
        }
      }
    }
    const cur = target.findBuff(key);
    const curVal = cur?.data?.v ?? 0;
    if (!(best > 0)) {
      if (cur) run(target, () => battle.removeBuff(target, cur));
      return;
    }
    if (cur && Math.abs(curVal - best) <= 1e-12) {
      cur.source = bestSource;
      if (spread && battle.areaAttack?.isDebuff(target, cur))
        battle.emit('debuffApplied', { source: spreadSource, target, buff: cur, spread: true });
      return;
    }
    run(target, () =>
      battle.addBuff(target, {
        key,
        source: bestSource,
        visible,
        mods: mods(best),
        data: { v: best },
        spread,
        spreadable: spreadLinked,
        onSpread: spreadLinked ? spreadTo : null,
        onRemove: spreadLinked
          ? () => {
              // The marked origin was cleansed: copies must not survive this incarnation.
              for (const src of [...(copies.get(target)?.keys() ?? [])]) clearCopies(battle, target, src);
              for (const src of [...(roots.get(target)?.keys() ?? [])]) {
                unlink(target, src);
                holders.get(target)?.delete(src);
              }
            }
          : null,
      }),
    );
  }

  return {
    key,
    set(battle, target, source, value) {
      let sources = holders.get(target);
      if (!sources) holders.set(target, (sources = new Map()));
      unlink(target, source);
      sources.set(source, value);
      sync(battle, target);
    },
    clear(battle, target, source) {
      holders.get(target)?.delete(source);
      unlink(target, source);
      clearCopies(battle, target, source);
      sync(battle, target);
    },
    drop(battle, target, source) {
      holders.get(target)?.delete(source);
      unlink(target, source);
      clearCopies(battle, target, source);
    },
    sync,
  };
}
