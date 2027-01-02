// Percentages are fractions, except Break Effect (points).
import { bondState, unitBonds } from '../support/index.js';

const TOUGHNESS_EPSILON = 1e-8;
const BREAK_BASE = 4000;
const SUPER_BREAK_BASE = 6; // per point of Toughness Reduction
const ids = ['bond_x_currency_roster_test_break', 'bond_x_currency_protocol_break'];
export function hasBreak(unit) {
  return unit.kind === 'op' && unitBonds(unit).some((id) => ids.includes(id));
}

function activeBreak(battle, source) {
  for (const id of ids) {
    const state = bondState(battle, source.ownerId, id);
    if (state?.active) return { state, bb: battle.data.raw.bonds?.[id]?.bb };
  }
  return null;
}

// Use stable roster IDs, never localized display names. Healing basics do not reduce Toughness.
const basics = new Map([
  ['char_x_currency_roster_test_004', 20], // Xueyi
  ['char_x_currency_roster_test_040', 10], // Firefly
]);

// Attribute kills and stats without inheriting attack hooks, crit or outgoing multipliers.
function payout(battle, source, target, amount, tag) {
  if (!(amount > 0) || (target.bossPool?.hp ?? target.hp) <= 0) return 0;
  return battle.dealDamage({
    source: null,
    credit: source,
    target,
    amount,
    type: 'true',
    calculation: 'resolved',
    noSp: true,
    tags: [tag],
  });
}

// Break Effect (points) and Break Efficiency that others give a unit: any buff with `data.hsrBreak`. Keys add up.
function granted(unit) {
  let effect = 0;
  let efficiency = 0;
  for (const buff of unit.buffs ?? []) {
    const give = buff.data?.hsrBreak;
    if (!give || !(buff.timeLeft > 0)) continue;
    effect += Number.isFinite(give.effect) ? give.effect : 0;
    efficiency += Number.isFinite(give.efficiency) ? give.efficiency : 0;
  }
  return { effect, efficiency };
}

// Kits can supply extra reduction, efficiency, Break Effect and Super Break on broken targets.
export function reduceToughness(battle, source, target, base, bonuses = {}) {
  if (
    !(base > 0) ||
    !Number.isFinite(base) ||
    source?.side !== 'ally' ||
    target?.side !== 'enemy' ||
    !target.alive ||
    !target.deployed ||
    !(target.toughnessMax > 0) ||
    target.s.flags.invulnerable ||
    (target.bossPool?.hp ?? target.hp) <= 0
  )
    return 0;
  const modifiers = { source, target, efficiency: bonuses.efficiency ?? 0, effect: bonuses.effect ?? 0 };
  battle.emit('hsr:beforeToughness', modifiers);
  const bond = activeBreak(battle, source);
  const member = bond && hasBreak(source);
  const five = bond?.state.tier >= 2;
  const layers = bond?.state.layers ?? 0;
  const aura = granted(source);
  // Use the tooltip's data parameters; the old roster alias may lack them.
  const bb = bond?.bb;
  const efficiency =
    (member ? (bb?.base_break_efficiency ?? 0.5) + (bb?.break_efficiency_per_stack ?? 0.002) * layers : 0) +
    modifiers.efficiency +
    aura.efficiency;
  const reduction = base * Math.max(0, 1 + efficiency);
  if (!(reduction > 0)) return 0;
  const bonus =
    (member ? (bb?.base_break_dmg ?? 0.35) + (bb?.break_dmg_per_stack ?? 0.008) * layers : 0) + (bonuses.damage ?? 0);
  const multiplier = (1 + (modifiers.effect + aura.effect) / 100) * (1 + bonus);
  const superBase = SUPER_BREAK_BASE * reduction * multiplier;
  if (target.toughnessRecovering) {
    const scale = (five ? 1.5 : member ? 1 : 0) + (bonuses.superBreak ?? 0);
    return payout(battle, source, target, superBase * scale, 'hsr:superBreak');
  }

  // Use the pre-hit state: a crossing hit can Break once plus the five-member 50% rider,
  // never the 150% broken-target payout. Excess reduction is not a second hit.
  const remaining = target.toughness - reduction;
  target.toughness = remaining <= TOUGHNESS_EPSILON ? 0 : remaining;
  // One event per reduction that landed. A broken enemy prevents the reduction, so it emits nothing.
  battle.emit('hsr:toughnessReduced', { source, target, amount: reduction, broke: target.toughness === 0 });
  let dealt = 0;
  if (target.toughness === 0) {
    target.toughnessRecovering = true;
    battle.emit('hsr:toughnessBroken', { source, target });
    battle.applyStatus(target, 'stun', { source, duration: 2, force: true, resistApplied: true });
    dealt = payout(battle, source, target, BREAK_BASE * multiplier, 'hsr:break');
  }
  if (five) dealt += payout(battle, source, target, superBase * 0.5, 'hsr:superBreak');
  return dealt;
}

export function installBreak(battle) {
  // Plugin kits cannot import this module. Same function and same rules, bound to the battle.
  battle.reduceToughness = (source, target, base, bonuses) => reduceToughness(battle, source, target, base, bonuses);
  if (!battle.allyUnits.some(hasBreak)) return;
  battle.on('damageApplied', ({ source, target, dmg }) => {
    if (source?.kind !== 'op' || source.side !== 'ally' || target.side !== 'enemy') return;
    if (hasBreak(source)) {
      const base = basics.get(source.def?.charId);
      if (!base || !dmg.isAttack || dmg.isSkill) return;
      // Members' listed natural basic reduction is once per target per attack.
      if (dmg.attackId && target.mem.breakAttack === dmg.attackId) return;
      if (dmg.attackId) target.mem.breakAttack = dmg.attackId;
      reduceToughness(battle, source, target, base);
    } else if (
      (dmg.isAttack || dmg.isSkill) &&
      dmg.type !== 'true' &&
      dmg.attackType !== 'BUFF' &&
      !dmg.tags?.some((tag) => tag === 'dot' || tag === 'periodic') &&
      activeBreak(battle, source)?.state.tier >= 2
    ) {
      // Unlike roster basics, this rider is per damaging hit, including direct skill hits.
      reduceToughness(battle, source, target, 5);
    }
  });
  battle.on('tick', ({ dt }) => {
    for (const enemy of battle.enemies) {
      if (!enemy.alive || !enemy.toughnessRecovering) continue;
      enemy.toughness += enemy.toughnessMax * 0.2 * dt;
      if (enemy.toughness >= enemy.toughnessMax - TOUGHNESS_EPSILON) {
        enemy.toughness = enemy.toughnessMax;
        enemy.toughnessRecovering = false;
      }
    }
  });
}
