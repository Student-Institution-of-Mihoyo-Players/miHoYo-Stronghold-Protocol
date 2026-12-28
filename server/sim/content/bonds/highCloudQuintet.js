import { bondLayers, bondMembers, bondTier, inRange, isMember, onField } from '../support/index.js';

const ID = 'bond_x_currency_protocol_high_cloud_quintet';
const SYNERGY = 'highCloudQuintet';
const deployed = (u) => onField(u) && u.kind === 'op' && u.commandReserveFor == null;

export function install(battle) {
  const owners = battle.players.filter((p) => bondTier(battle, p.playerId, ID));
  if (!owners.length) return;
  const members = (pid) => bondMembers(battle, pid, ID, { fieldOnly: true }).filter(deployed);

  // Re-evaluate coverage at hit time. Overlapping auras on a shared board grant only the strongest bonus.
  battle.on('damageCalculate', ({ source, dmg }) => {
    if (!deployed(source) || source.side !== 'ally') return;
    let bonus = 0;
    for (const { playerId: pid } of owners) {
      const own = source.ownerId === pid && isMember(battle, source, ID);
      if (!own && !(bondTier(battle, pid, ID) >= 3 && members(pid).some((u) => inRange(u, source)))) continue;
      bonus = Math.max(bonus, 0.2 + 0.004 * bondLayers(battle, pid, ID));
    }
    dmg.mul *= 1 + bonus;
  });

  // Wait for timed skills and pending attack overrides to finish. Keep its reward only for this deployment.
  const pending = new Map();
  function flush(unit) {
    const entry = pending.get(unit);
    if (!entry) return;
    const { skill, seq } = entry;
    if (deployed(unit) && unit.deploySeq === seq && unit.skill === skill) {
      if (!unit.canAct || unit.s.flags.silence || skill.pending || (skill.active && skill.isTimed)) return;
      if (!skill.extraTargetSatisfied() || !skill.activate(SYNERGY, { extra: true })) return;
      if (--entry.count === 0) pending.delete(unit);
      battle.fx('quintetSpent', { at: battle.time, id: unit.id, count: entry.count });
      if (entry.count > 0) battle.after(0, () => flush(unit));
    } else pending.delete(unit);
  }
  // Targets can enter range without firing a skill event.
  battle.on('tick', () => {
    for (const unit of pending.keys()) flush(unit);
  });
  battle.on('skillEnd', ({ unit }) => {
    if (pending.has(unit)) battle.after(0, () => flush(unit));
  });

  for (const { playerId: pid, input } of owners) {
    const result = battle._pp(pid);
    const bond = battle.getPlayer(pid).bonds[ID];
    bond.quintetCasts = result.quintetCasts = input.quintetCasts ?? 0;
    battle.on('skillStart', ({ unit, reason }) => {
      if (reason === SYNERGY || unit.ownerId !== pid || !deployed(unit) || !isMember(battle, unit, ID)) return;
      bond.quintetCasts = result.quintetCasts = (result.quintetCasts + 1) % 10;
      if (result.quintetCasts !== 0) return;
      const team = members(pid);
      const rewards = [];
      if (bondTier(battle, pid, ID) >= 2)
        battle.addLayers(pid, ID, team.length, 'bond:highCloudQuintet', { source: unit });
      for (const u of team) {
        if (!u.skill || u.skill.noSkill || u.skill.kind === 'passive') continue;
        const entry = pending.get(u);
        if (entry && entry.seq === u.deploySeq && entry.skill === u.skill) entry.count++;
        else pending.set(u, { skill: u.skill, seq: u.deploySeq, count: 1 });
        rewards.push({ id: u.id, defId: u.defId, count: pending.get(u).count });
        battle.after(0, () => flush(u));
      }
      battle.fx('quintetSynergy', { at: battle.time, members: rewards });
    });
  }
}
