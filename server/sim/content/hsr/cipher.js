import { bodyInKeys, bodyInRange } from '../../body.js';
import { canTargetEnemy, sortEnemyTargets } from '../../targeting.js';
import { strongestSourceBuff } from './strongestAura.js';

const PATRON_MARK = strongestSourceBuff('cipher:patronMark', {
  visible: true,
  mods: (v) => ({ physTakenMul: 1 + v, artsTakenMul: 1 + v }),
});

/** Current-state range scan so newly spawned or moved enemies are recognized before _buildEnemyIndex(). */
function liveEnemiesInRange(battle, unit) {
  if (!unit.alive || !unit.deployed) return [];
  if (battle.rangeChanged(unit)) battle.refreshRange(unit);
  const keySet = unit.rangeKeySet || (unit.rangeKeys ? new Set(unit.rangeKeys) : null);
  if (!keySet || !keySet.size) return [];
  const tiles = !!(unit.profile && unit.profile.rangeTiles);
  const profile = { canHitFly: true, groundOnly: false, ...(unit.profile || null) };
  const list = [];
  for (const e of battle.enemies) {
    if (!canTargetEnemy(unit, e, profile)) continue;
    if (tiles ? bodyInKeys(e, keySet) : bodyInRange(e, keySet)) list.push(e);
  }
  return sortEnemyTargets(battle, unit, list, profile.priority ?? null);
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
    trait: { splashRadius: 1, splashScale: 0.5 },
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
          else PATRON_MARK.drop(departed, unit);
        },
        { owner: unit },
      );
      battle.on(
        'damageApplied',
        ({ credit, target, dmg, hpRemoved }) => {
          if (target === patron && credit?.side === 'ally' && (dmg.type === 'phys' || dmg.type === 'arts')) {
            ledger += bb.record * hpRemoved;
          }
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'instant',
      trigger: { rule: 'SEARCH' },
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
          const amount = total * (0.75 / targets.length + (target === main ? 0.25 : 0));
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
