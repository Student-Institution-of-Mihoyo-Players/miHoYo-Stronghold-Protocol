import { constants, kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_ruan_mei_one';
const SKILL_ID = 'skx_hsr_ruan_mei_petals';
const GLOBAL_AURA_KEY = 'plugin:hsr-ruan-mei:global-aura';
const PEN_AURA_KEY = 'plugin:hsr-ruan-mei:pen-aura';
const BASIC_SLOW_KEY = 'plugin:hsr-ruan-mei:basic-slow';
const BLOSSOM_KEY = 'plugin:hsr-ruan-mei:thanatoplum';
const PLUM_FIELD_FX = 'plugin:hsr-ruan-mei:plum_field';
const COLS = constants.COLS;

const battleStates = new WeakMap();

function stateOf(battle) {
  let st = battleStates.get(battle);
  if (!st) {
    st = {
      globalHolders: new WeakMap(),
      penHolders: new WeakMap(),
    };
    battleStates.set(battle, st);
  }
  return st;
}

function sourceFieldActive(src) {
  return !!(src && src.alive && src.deployed && src.skill && src.skill.active && src.skill.id === SKILL_ID);
}

function syncGlobalTarget(battle, ally) {
  const bState = stateOf(battle);
  const sources = bState.globalHolders.get(ally);
  if (!ally || !ally.alive || !ally.deployed) {
    if (sources) sources.clear();
    battle.removeBuff(ally, GLOBAL_AURA_KEY);
    return;
  }
  let bestAspd = 0;
  let bestDmg = 0;
  let bestSrc = null;
  if (sources) {
    for (const [src, entry] of sources) {
      if (!src || !src.alive || !src.deployed || src.ownerId !== ally.ownerId) {
        sources.delete(src);
        continue;
      }
      if (
        entry.aspd > bestAspd ||
        (entry.aspd === bestAspd && entry.dmg > bestDmg) ||
        (entry.aspd === bestAspd && entry.dmg === bestDmg && bestSrc && src.id < bestSrc.id)
      ) {
        bestAspd = entry.aspd;
        bestDmg = entry.dmg;
        bestSrc = src;
      }
    }
  }
  if (!bestSrc) {
    battle.removeBuff(ally, GLOBAL_AURA_KEY);
    return;
  }
  const cur = ally.findBuff(GLOBAL_AURA_KEY);
  if (cur && Math.abs((cur.data?.aspd ?? 0) - bestAspd) < 1e-9 && Math.abs((cur.data?.dmg ?? 0) - bestDmg) < 1e-9) {
    cur.source = bestSrc;
    return;
  }
  battle.addBuff(ally, {
    key: GLOBAL_AURA_KEY,
    source: bestSrc,
    refresh: 'replace',
    visible: true,
    tags: ['plugin:hsr-ruan-mei', 'aura'],
    mods: { aspd: bestAspd, dmgDealtMul: 1 + bestDmg },
    data: { aspd: bestAspd, dmg: bestDmg },
  });
}

function refreshGlobalFrom(battle, unit) {
  const st = unit.mem.ruanMei;
  if (!st || !unit.alive || !unit.deployed) return;
  const bState = stateOf(battle);
  const current = new Set(
    battle.allyUnits.filter(
      (a) => a.alive && a.deployed && !a.hidden && a.kind !== 'device' && a.ownerId === unit.ownerId,
    ),
  );
  for (const prev of st.globalTracked) {
    if (!current.has(prev)) {
      bState.globalHolders.get(prev)?.delete(unit);
      syncGlobalTarget(battle, prev);
    }
  }
  for (const ally of current) {
    let sources = bState.globalHolders.get(ally);
    if (!sources) {
      sources = new Map();
      bState.globalHolders.set(ally, sources);
    }
    sources.set(unit, { aspd: st.auraAspd, dmg: st.auraDmg });
    syncGlobalTarget(battle, ally);
  }
  st.globalTracked = current;
}

function clearGlobalFrom(battle, unit) {
  const st = unit.mem.ruanMei;
  if (!st) return;
  const bState = stateOf(battle);
  for (const ally of st.globalTracked) {
    bState.globalHolders.get(ally)?.delete(unit);
    syncGlobalTarget(battle, ally);
  }
  st.globalTracked.clear();
}

function syncPenTarget(battle, ally) {
  const bState = stateOf(battle);
  const sources = bState.penHolders.get(ally);
  if (!ally || !ally.alive || !ally.deployed) {
    if (sources) sources.clear();
    battle.removeBuff(ally, PEN_AURA_KEY);
    return;
  }
  let bestPen = 0;
  let bestSrc = null;
  if (sources) {
    for (const [src, val] of sources) {
      if (!sourceFieldActive(src)) {
        sources.delete(src);
        continue;
      }
      if (val > bestPen || (val === bestPen && bestSrc && src.id < bestSrc.id)) {
        bestPen = val;
        bestSrc = src;
      }
    }
  }
  if (!(bestPen > 0) || !bestSrc) {
    battle.removeBuff(ally, PEN_AURA_KEY);
    return;
  }
  const cur = ally.findBuff(PEN_AURA_KEY);
  if (cur && Math.abs((cur.data?.pen ?? 0) - bestPen) < 1e-9) {
    cur.source = bestSrc;
    return;
  }
  battle.addBuff(ally, {
    key: PEN_AURA_KEY,
    source: bestSrc,
    refresh: 'replace',
    visible: true,
    tags: ['plugin:hsr-ruan-mei', 'pen'],
    mods: { defIgnorePct: bestPen, resIgnorePct: bestPen },
    data: { pen: bestPen },
  });
}

function refreshPenAura(battle, unit) {
  const st = unit.mem.ruanMei;
  if (!st) return;
  const bState = stateOf(battle);
  const current = new Set(kit.alliesInGridOf(battle, unit, null).filter((a) => a.ownerId === unit.ownerId));
  for (const prev of st.penTracked) {
    if (!current.has(prev)) {
      bState.penHolders.get(prev)?.delete(unit);
      syncPenTarget(battle, prev);
    }
  }
  for (const ally of current) {
    let sources = bState.penHolders.get(ally);
    if (!sources) {
      sources = new Map();
      bState.penHolders.set(ally, sources);
    }
    sources.set(unit, st.penPct);
    syncPenTarget(battle, ally);
  }
  st.penTracked = current;
}

function clearPenFrom(battle, unit) {
  const st = unit.mem.ruanMei;
  if (!st) return;
  const bState = stateOf(battle);
  for (const ally of st.penTracked) {
    bState.penHolders.get(ally)?.delete(unit);
    syncPenTarget(battle, ally);
  }
  st.penTracked.clear();
}

function enemyInRange(battle, unit, enemy) {
  if (!enemy || enemy.side !== 'enemy' || !unit.rangeKeys) return false;
  if (unit.rangeKeySet?.has(Math.round(enemy.y) * COLS + Math.round(enemy.x))) return true;
  return battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).includes(enemy);
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const auraAspd = kit.num(bb?.aura_aspd, 12);
    const auraDmg = kit.num(bb?.aura_dmg, 0.12);
    const penPct = kit.num(bb?.pen_pct, 0.25);
    const slowMul = kit.num(bb?.slow_mul, 0.65);
    const vulnPct = kit.num(bb?.vuln_pct, 0.2);
    const burstRatio = kit.num(bb?.burst_ratio, 1.2);
    const endCooldown = kit.num(bb?.end_cooldown, 6);

    return {
      trait: {
        onEachHit(battle, unit, victim, hit) {
          if (!unit.alive || !victim?.alive || victim.side !== 'enemy') return;
          if (!hit || hit.kind !== 'main' || hit.isSkill) return;
          battle.addBuff(victim, {
            key: BASIC_SLOW_KEY,
            source: unit,
            duration: 1.5,
            refresh: 'replace',
            tags: ['plugin:hsr-ruan-mei', 'slow'],
            mods: { moveMul: 0.7 },
          });
        },
      },
      skill: {
        kind: 'duration',
        trigger: 'SP_FULL',
        allyTargets: false,
        endCooldown,
        onStart({ battle, unit }) {
          const st = unit.mem.ruanMei;
          if (!st) return;
          st.blossomed.clear();
          st.fxAcc = 0;
          battle.fx('plugin', { x: unit.x, y: unit.y, id: unit.id, skill: PLUM_FIELD_FX });
          refreshPenAura(battle, unit);
        },
        onTick({ battle, unit, dt }) {
          const st = unit.mem.ruanMei;
          if (!st) return;
          refreshPenAura(battle, unit);
          st.fxAcc += dt;
          if (st.fxAcc + 1e-9 >= 2.0) {
            st.fxAcc -= 2.0;
            battle.fx('plugin', { x: unit.x, y: unit.y, id: unit.id, skill: PLUM_FIELD_FX });
          }
        },
        onEnd({ battle, unit }) {
          const st = unit.mem.ruanMei;
          if (st) st.blossomed.clear();
          clearPenFrom(battle, unit);
        },
      },
      install(battle, unit) {
        const st = {
          auraAspd,
          auraDmg,
          penPct,
          fxAcc: 0,
          globalTracked: new Set(),
          penTracked: new Set(),
          blossomed: new Set(),
        };
        unit.mem.ruanMei = st;
        if (unit.deployed && unit.alive) refreshGlobalFrom(battle, unit);

        battle.on(
          'deploy',
          ({ unit: arrived }) => {
            if (
              arrived === unit ||
              (arrived.side === 'ally' && arrived.ownerId === unit.ownerId && unit.deployed && unit.alive)
            ) {
              refreshGlobalFrom(battle, unit);
              if (sourceFieldActive(unit)) refreshPenAura(battle, unit);
            }
          },
          { owner: unit },
        );

        battle.on(
          'death',
          ({ unit: departed }) => {
            if (departed === unit) {
              st.blossomed.clear();
              clearPenFrom(battle, unit);
              clearGlobalFrom(battle, unit);
              return;
            }
            if (st.globalTracked.has(departed)) {
              st.globalTracked.delete(departed);
              stateOf(battle).globalHolders.get(departed)?.delete(unit);
            }
            if (st.penTracked.has(departed)) {
              st.penTracked.delete(departed);
              stateOf(battle).penHolders.get(departed)?.delete(unit);
            }
            st.blossomed.delete(departed);
          },
          { owner: unit },
        );

        battle.on(
          'damageApplied',
          (ctx) => {
            if (!sourceFieldActive(unit)) return;
            const enemy = ctx?.target;
            if (!enemy || enemy.side !== 'enemy' || !enemy.alive || !(ctx.amount > 0)) return;
            if (ctx.dmg?.tags?.includes('thanatoplum')) return;
            if (st.blossomed.has(enemy)) return;
            if (!enemyInRange(battle, unit, enemy)) return;

            st.blossomed.add(enemy);
            battle.fx('plugin', { x: enemy.x, y: enemy.y, id: enemy.id, skill: PLUM_FIELD_FX });
            battle.addBuff(enemy, {
              key: BLOSSOM_KEY,
              source: unit,
              duration: 3,
              refresh: 'replace',
              visible: true,
              tags: ['plugin:hsr-ruan-mei', 'thanatoplum', 'slow', 'vuln'],
              mods: { moveMul: slowMul, dmgTakenMul: 1 + vulnPct },
            });
            const burst = unit.s.atk * burstRatio;
            if (burst > 0 && enemy.alive) {
              battle.dealDamage({
                source: unit,
                credit: unit,
                target: enemy,
                amount: burst,
                type: 'arts',
                attackType: 'BUFF',
                calculation: 'precomputed',
                isSkill: true,
                canDodge: false,
                ignoreSelect: true,
                tags: ['plugin:hsr-ruan-mei', 'thanatoplum', 'burst'],
              });
            }
          },
          { owner: unit },
        );
      },
    };
  });
}
