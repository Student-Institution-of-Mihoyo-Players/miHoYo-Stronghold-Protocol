// Standing effects of one operator on the operators around it (缇宝): buffs, energy for their attacks and additional
// damage for their hits. A plugin states them once. Its own listeners would spend the action budget on every attack.
import { giveSp } from '../kits/shared/tier1.js';

const SYNC = 0.25;

const present = (u) => !!u?.alive && u.deployed && !u.hidden;
const beside = (a, b) => Math.abs(a.tileR - b.tileR) + Math.abs(a.tileC - b.tileC) === 1;

/** Damage from a basic attack or a skill hit. Damage over time and true damage do not count. */
const attackDamage = (dmg) =>
  !!dmg &&
  (dmg.isAttack || dmg.isSkill) &&
  dmg.type !== 'true' &&
  dmg.attackType !== 'BUFF' &&
  !dmg.tags?.some((tag) => tag === 'dot' || tag === 'periodic');

export function installCoverage(battle) {
  const entries = new Map(); // unit -> spec
  const keys = new Set();
  let started = false;

  const inRange = (unit, ally) => battle.alliesInGrid(unit).includes(ally);

  function sync() {
    const wanted = new Map(); // key -> Map(ally -> { source, buff }); the first copy that covers an ally holds the buff
    for (const key of keys) wanted.set(key, new Map());
    for (const [unit, spec] of entries) {
      if (!present(unit)) continue;
      const near = battle.alliesInGrid(unit);
      for (const buff of spec.buffs) {
        const held = wanted.get(buff.key);
        const allies = buff.area === 'beside' ? battle.allyUnits.filter((ally) => beside(unit, ally)) : near;
        for (const ally of allies)
          if (ally.kind === 'op' && present(ally) && !held.has(ally)) held.set(ally, { source: unit, buff });
      }
    }
    for (const [key, held] of wanted)
      for (const ally of battle.allyUnits) {
        if (ally.kind !== 'op') continue;
        const want = held.get(ally);
        const own = ally.findBuff(key);
        if (want && own) own.source = want.source;
        else if (want)
          battle.addBuff(ally, {
            key,
            source: want.source,
            visible: true,
            duration: Infinity,
            mods: want.buff.mods ?? null,
            data: { ...want.buff.data },
          });
        else if (own) battle.removeBuff(ally, own);
      }
  }

  function onAttack({ attacker }) {
    if (attacker?.kind !== 'op') return;
    for (const [unit, spec] of entries)
      if (spec.attackSp > 0 && unit !== attacker && !unit.skill?.active && present(unit) && inRange(unit, attacker))
        giveSp(unit, spec.attackSp, 'talent');
  }

  function onDamage({ source, target, dmg }) {
    if (source?.kind !== 'op' || target?.side !== 'enemy' || !attackDamage(dmg)) return;
    if (!target.alive || !((target.bossPool?.hp ?? target.hp) > 0)) return;
    const best = new Map(); // id -> the covering unit with the highest ATK
    for (const [unit, spec] of entries) {
      if (!spec.open || !unit.skill?.active || !present(unit)) continue;
      const held = best.get(spec.id);
      if ((!held || unit.s.atk > held.s.atk) && inRange(unit, source)) best.set(spec.id, unit);
    }
    for (const [id, unit] of best)
      // Neither isAttack nor isSkill, so it triggers no attack-damage effect, this one included.
      battle.dealDamage({
        source: unit,
        target,
        type: 'true',
        fixedTrue: true,
        amount: unit.s.atk * entries.get(unit).additionalRatio,
        attackType: 'BUFF',
        canDodge: false,
        ignoreSelect: true,
        tags: [id, 'additional'],
      });
  }

  /**
   * Keep the effects of `spec` on the operators around `unit` while it is on the field, whoever owns them.
   *   id               names the effect: of several units with the same id only the one with the highest ATK adds damage
   *   buffs            [{ key, area: 'range' | 'beside', mods, data }], one buff per key and operator
   *   attackSp         energy for `unit` per attack of another operator in range, none while its skill runs
   *   additionalRatio  True DMG (share of the ATK of `unit`) added to each attack damage instance of operators in range
   * Returns { additional(on) }, which switches the additional damage. It also ends with the skill of `unit`.
   */
  battle.cover = (unit, { id, buffs = [], attackSp = 0, additionalRatio = 0 } = {}) => {
    if (!unit || typeof id !== 'string' || !id) return null;
    const spec = { id, buffs: buffs.map((b) => ({ ...b })), attackSp, additionalRatio, open: false };
    entries.set(unit, spec);
    for (const { key } of spec.buffs) keys.add(key);
    if (!started) {
      started = true;
      battle.on('attack', onAttack);
      battle.on('damageApplied', onDamage);
      battle.on('deploy', sync);
      battle.on('death', ({ unit: dead }) => dead.kind === 'op' && sync());
      battle.every(SYNC, sync);
    }
    return { additional: (on) => void (spec.open = !!on && additionalRatio > 0) };
  };
}
