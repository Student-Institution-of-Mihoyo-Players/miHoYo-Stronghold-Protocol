/**
 * Shared strongest-effect coordinator for source-driven buffs whose lifetime tracks active
 * sources rather than fixed timers ("同名效果取最高").
 * @param {string} key
 * @param {{ mods: (v: number) => object, visible?: boolean, sourceActive?: (src: object) => boolean, wrap?: (target: object, fn: () => void) => void }} opts
 */
export function strongestSourceBuff(key, { mods, visible = false, sourceActive = null, wrap = null } = {}) {
  const holders = new WeakMap(); // target -> Map<sourceUnit, number>
  const run = (target, fn) => (wrap ? wrap(target, fn) : fn());

  function sync(battle, target) {
    const sources = holders.get(target);
    if (!target || !target.alive || !target.deployed) {
      if (sources) sources.clear();
      return;
    }
    let best = 0;
    let bestSource = null;
    if (sources) {
      for (const [src, val] of sources) {
        if (!src.alive || !src.deployed || (sourceActive && !sourceActive(src))) {
          sources.delete(src);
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
      return;
    }
    run(target, () =>
      battle.addBuff(target, {
        key,
        source: bestSource,
        visible,
        mods: mods(best),
        data: { v: best },
      }),
    );
  }

  return {
    key,
    set(battle, target, source, value) {
      let sources = holders.get(target);
      if (!sources) holders.set(target, (sources = new Map()));
      sources.set(source, value);
      sync(battle, target);
    },
    clear(battle, target, source) {
      holders.get(target)?.delete(source);
      sync(battle, target);
    },
    drop(target, source) {
      holders.get(target)?.delete(source);
    },
    sync,
  };
}
