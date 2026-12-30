import { bodyInKeys, bodyInRange } from '../../body.js';
import { absoluteRangeKeys, canTargetEnemy, sortEnemyTargets } from '../../targeting.js';
import { strongestSourceBuff } from './strongestAura.js';

// Patron retains its original search area independently of the new melee basic attack.
const PATRON_GRID = [
  [0, 0],
  [0, 1],
  [0, 2],
  [0, 3],
  [-1, 0],
  [-1, 1],
  [-1, 2],
  [1, 0],
  [1, 1],
  [1, 2],
];
const PATRON_MARK = strongestSourceBuff('cipher:patronMark', {
  visible: true,
  spreadLinked: true,
  mods: (v) => ({ physTakenMul: 1 + v, artsTakenMul: 1 + v }),
});

/** Current-state range scan so newly spawned or moved enemies are recognized before _buildEnemyIndex(). */
function liveEnemiesInRange(battle, unit) {
  if (!unit.alive || !unit.deployed) return [];
  if (battle.rangeChanged(unit)) battle.refreshRange(unit);
  const keySet = new Set(absoluteRangeKeys(PATRON_GRID, unit.tileR, unit.tileC, unit.dir, unit.s.baseRangeExtend || 0));
  const tiles = !!(unit.profile && unit.profile.rangeTiles);
  const profile = { canHitFly: true };
  const list = [];
  for (const e of battle.enemies) {
    if (!canTargetEnemy(unit, e, profile)) continue;
    if (tiles ? bodyInKeys(e, keySet) : bodyInRange(e, keySet)) list.push(e);
  }
  return sortEnemyTargets(battle, unit, list, null);
}

export function cipherKit(bb) {
  let patron = null;
  let ledger = 0;
  function clearPatron(battle, unit) {
    if (!patron) return;
    const old = patron;
    patron = null;
    PATRON_MARK.clear(battle, old, unit);
  }
  function select(battle, unit) {
    const candidates = liveEnemiesInRange(battle, unit);
    // Keep targeting priority tie-breaking when multiple enemies share the highest maxHp.
    const next = candidates.reduce((best, e) => (!best || e.maxHp > best.maxHp ? e : best), null);
    if (patron === next) {
      if (patron && !patron.findBuff(PATRON_MARK.key)) PATRON_MARK.set(battle, patron, unit, bb.vulnerability);
      return patron;
    }
    clearPatron(battle, unit);
    patron = next;
    if (patron) PATRON_MARK.set(battle, patron, unit, bb.vulnerability);
    return patron;
  }
  return {
    install(battle, unit) {
      battle.on(
        'deploy',
        ({ unit: deployed }) => {
          if (deployed === unit) select(battle, unit);
        },
        { owner: unit },
      );
      battle.on('tick', () => select(battle, unit), { owner: unit });
      // Include arrivals and range changes in the interval before the next tick.
      battle.on(
        'hit',
        ({ target }) => {
          if (target?.side === 'enemy') select(battle, unit);
        },
        { owner: unit },
      );
      battle.on(
        'death',
        ({ unit: departed }) => {
          if (departed === unit || departed === patron) select(battle, unit);
          else PATRON_MARK.drop(battle, departed, unit);
        },
        { owner: unit },
      );
      battle.on(
        'damageApplied',
        ({ target, dmg, hpRemoved }) => {
          if (!unit.alive || !unit.deployed || target.side !== 'enemy' || dmg.type === 'true' || hpRemoved <= 0) return;
          if (battle.rangeChanged(unit)) battle.refreshRange(unit);
          if (bodyInRange(target, unit.rangeKeySet)) {
            ledger += bb.record * hpRemoved;
          }
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'instant',
      trigger: { rule: 'CUSTOM_RANGE', grid: PATRON_GRID, extendCustomRange: true },
      allyTargets: false,
      onStart({ battle, unit }) {
        const main = select(battle, unit);
        if (!main) return;
        const targets = [main, ...battle.foesInRadius(main.x, main.y, 1).filter((e) => e !== main)];
        const total = ledger;
        ledger = 0;
        for (const target of targets) {
          battle.applyStrongest(target, 'cipher:weak', {
            source: unit,
            duration: 6,
            value: bb.weak,
            mods: (v) => ({ dmgDealtMul: 1 - v }),
          });
          const amount = target === main ? total : 0;
          if (amount > 0)
            battle.dealDamage({
              source: unit,
              target,
              amount,
              type: 'true',
              calculation: 'resolved',
              attackType: 'NONE',
              isSkill: true,
            });
        }
      },
    },
  };
}
