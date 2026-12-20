// Currency Protocol v0.2. Percentages are fractions, except Break Effect (points).
import { bondState, unitBonds } from '../support/index.js';

const ids = ['bond_x_currency_roster_test_break', 'bond_x_currency_protocol_break'];
export function hasBreak(unit) {
  return unit.kind === 'op' && unitBonds(unit).some((id) => ids.includes(id));
}

// Use stable roster IDs, never localized display names. Healing basics do not reduce Toughness.
const basics = new Map([
  ['char_x_currency_roster_test_004', 20], // Xueyi
  ['char_x_currency_roster_test_028', 5], // Rappa
  ['char_x_currency_roster_test_029', 10], // The Dahlia
  ['char_x_currency_roster_test_040', 10], // Firefly
  ['char_x_currency_roster_test_053', 10], // Fugue
  ['char_x_currency_roster_test_055', 10], // Boothill
]);

// Kits may supply their own base reduction and additive bonuses. Only the attacking
// player's active bond is used, including attacks by allies outside the bond.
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
  const bond = ids.map((id) => bondState(battle, source.ownerId, id)).find((b) => b?.active);
  const efficiency = (bond ? 0.5 : 0) + (bonuses.efficiency ?? 0);
  const reduction = base * Math.max(0, 1 + efficiency);
  if (!(reduction > 0)) return 0;
  const broken = target.toughnessRecovering;
  let amount;
  if (broken) {
    const scale = (bond ? (bond.tier >= 2 ? 1 : 0.5) : 0) + (bonuses.superBreak ?? 0);
    amount = 5 * reduction * scale;
  } else {
    target.toughness = Math.max(0, target.toughness - reduction);
    if (target.toughness > 0) return 0;
    // Spend the whole hit on the initial Break. Overflow cannot cause a second hit.
    target.toughnessRecovering = true;
    battle.applyStatus(target, 'stun', { source, duration: 2, force: true, resistApplied: true });
    amount = 3000;
  }
  const bonus = (bond ? 0.35 + (bond.layers ?? 0) * 0.01 : 0) + (bonuses.damage ?? 0);
  amount *= (1 + (bonuses.effect ?? 0) / 100) * (1 + bonus);
  if (!(amount > 0)) return 0;
  // Attribute kills and stats without inheriting attack hooks, crit or outgoing multipliers.
  return battle.dealDamage({
    source: null,
    credit: source,
    target,
    amount,
    type: 'true',
    calculation: 'resolved',
    noSp: true,
    tags: [broken ? 'hsr:superBreak' : 'hsr:break'],
  });
}

export function installBreak(battle) {
  if (!battle.allyUnits.some(hasBreak)) return;
  battle.on('damageApplied', ({ source, target, dmg }) => {
    if (!source || !dmg.isAttack || dmg.isSkill || target.side !== 'enemy') return;
    const base = basics.get(source.def?.charId);
    if (!base || !hasBreak(source)) return;
    // Multi-hit basics spend their listed reduction once per target.
    if (dmg.attackId && target.mem.breakAttack === dmg.attackId) return;
    if (dmg.attackId) target.mem.breakAttack = dmg.attackId;
    reduceToughness(battle, source, target, base);
  });
  battle.on('tick', ({ dt }) => {
    for (const enemy of battle.enemies) {
      if (!enemy.alive || !enemy.toughnessRecovering) continue;
      enemy.toughness += 200 * dt;
      if (enemy.toughness >= enemy.toughnessMax - 1e-8) {
        enemy.toughness = enemy.toughnessMax;
        enemy.toughnessRecovering = false;
      }
    }
  });
}
