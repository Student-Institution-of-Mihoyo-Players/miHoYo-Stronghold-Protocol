import { powi } from '../../detmath.js';
import { ELATION, momentDuration, elationDamage } from '../../../../shared/elation.js';
import { bondLayers, bondTier, isMember, isGroundOp, onField } from '../support/index.js';

function installMiracles(battle, pid, m) {
  const own = (u) => u?.kind === 'op' && u.ownerId === pid && u.side === 'ally';
  const squad = () => battle.allyUnits.filter((u) => own(u) && onField(u));
  if (m.strike || m.risk)
    battle.on('enemySpawn', ({ enemy }) => {
      if (
        (enemy.ownerId != null && enemy.ownerId !== pid) ||
        enemy.isBoss ||
        enemy.bossPool ||
        (enemy.def?.rank ?? 'NORMAL') !== 'NORMAL'
      )
        return;
      const ratio = enemy.hp / enemy.s.maxHp;
      battle.addBuff(enemy, {
        key: 'elation:opening',
        mods: { hpMul: Math.max(0.01, 1 + 0.1 * ((m.risk || 0) - (m.strike || 0))) },
      });
      enemy.hp = enemy.s.maxHp * ratio;
    });
  const applyModifiers = (u) => {
    const ground = isGroundOp(u);
    const dealt =
      powi(1.05, m.transfer || 0) * powi(ground ? 0.5 : 1.5, m.high || 0) * powi(ground ? 1.5 : 1, m.low || 0);
    const taken = powi(0.95, m.transfer || 0) * powi(0.9, m.guard || 0) * powi(ground ? 1.5 : 1, m.low || 0);
    if (dealt !== 1 || taken !== 1)
      battle.addBuff(u, { key: 'elation:modifiers', mods: { dmgDealtMul: dealt, dmgTakenMul: taken } });
  };
  battle.on('deploy', ({ unit, initial, move }) => {
    if (!initial && !move && own(unit) && onField(unit)) applyModifiers(unit);
  });
  battle.on('battleStart', () => {
    for (const u of squad()) {
      applyModifiers(u);
      if (isGroundOp(u) && m.shield) battle.addBuff(u, { key: 'elation:shield', shield: u.s.maxHp * 0.5 * m.shield });
    }
    if (m.cast)
      battle.after(5, () => {
        for (const unit of squad()) unit.skill?.activate('elation', { extra: true });
      });
  });
  if (m.repeat) {
    const seen = new Set(),
      waiting = new Set();
    battle.on('skillStart', ({ unit, skill }) => {
      if (!own(unit) || seen.has(unit)) return;
      seen.add(unit);
      waiting.add(skill);
    });
    battle.on('skillEnd', ({ unit, skill, reason }) => {
      if (!waiting.delete(skill) || reason === 'death') return;
      const deployment = unit.deploySeq;
      battle.after(0, () => {
        if (onField(unit) && unit.deploySeq === deployment && unit.skill === skill)
          skill.activate('elation', { extra: true });
      });
    });
  }
}

export function installElation(battle) {
  const teams = new Map();
  for (const p of battle.players) {
    const pid = p.playerId,
      m = p.input?.elation;
    if (m) installMiracles(battle, pid, m);
    const tier = bondTier(battle, pid, ELATION);
    if (!tier) continue;
    const team = {
      ownerId: pid,
      points: 0,
      until: 0,
      started: false,
      tier,
      bonus: m?.bonus || 0,
      shared: 50 * (m?.joke || 0),
    };
    teams.set(pid, team);
  }
  const member = (u) => u?.kind === 'op' && u.side === 'ally' && isMember(battle, u, ELATION);
  const finish = (team) => {
    const before = team.points;
    team.until = 0;
    team.points = team.tier >= 2 ? team.points * 0.5 : 0;
    const amount = before - team.points;
    if (amount > 0) battle.emit('hsr:punchlineLoss', { ownerId: team.ownerId, amount });
  };
  battle.elation = {
    teams,
    /** The Punchline the formula counts right now, Shared Punchline included. Closes a window that has run out first. */
    punchline(ownerId) {
      const team = teams.get(ownerId);
      if (!team) return 0;
      if (team.until && battle.time + 1e-9 >= team.until) finish(team);
      return team.points + (team.until ? team.shared : 0);
    },
    /**
     * Punchline from a member's SP or skill, scaled by the unit's own `punchlineMul` (Sparxie). Each gain emits
     * `hsr:punchlineGain` at once, so a listener sees the battle as it was at that moment.
     */
    gain(unit, amount) {
      const team = teams.get(unit?.ownerId);
      if (!team || !(amount > 0) || !member(unit)) return;
      const total = amount * (unit.punchlineMul ?? 1);
      if (!(total > 0)) return;
      team.points += total;
      battle.emit('hsr:punchlineGain', { ownerId: unit.ownerId, unit, amount: total });
    },
    /**
     * The Elation value of a hit, or null when it stays ordinary damage. `scale` is the hit's own multiplier: 40% ATK
     * becomes 40% of the Elation base. `dmg.elationScale` replaces it for a hit stated in Elation DMG (Silver Wolf).
     * Tagged hits are Elation DMG even without an active bond, on the plain base.
     */
    damage(source, target, dmg, scale = 1) {
      const team = teams.get(source?.ownerId);
      const tagged = dmg.tags.includes('elation');
      if ((!team && !tagged) || target.side !== 'enemy' || !(dmg.amount > 0) || !member(source)) return null;
      const points = this.punchline(source?.ownerId);
      // Skill-applied DoT can carry isSkill, but it is not a direct skill hit.
      if (dmg.tags.some((tag) => tag === 'dot' || tag === 'periodic')) return null;
      if (!tagged && (!team.until || (!dmg.isAttack && !dmg.isSkill) || (dmg.attackType === 'BUFF' && !dmg.isSkill)))
        return null;
      if (!tagged) dmg.tags = [...dmg.tags, 'elation'];
      const base = team
        ? elationDamage(bondLayers(battle, source.ownerId, ELATION), team.bonus, points)
        : elationDamage(0, 0, 0);
      const ratio = dmg.elationScale ?? scale;
      const amount = base * (Number.isFinite(ratio) && ratio > 0 ? ratio : 1);
      // A character's own Elation DMG bonus, set on the hit. Ordinary DMG boosts stay excluded.
      return Number.isFinite(dmg.elationMul) && dmg.elationMul > 0 ? amount * dmg.elationMul : amount;
    },
  };
  if (!teams.size) return;
  battle.on('hsr:ahaMoment', ({ ownerId, duration }) => {
    const team = teams.get(ownerId);
    if (!team) return;
    if (team.until) finish(team);
    team.until = battle.time + Math.min(30, duration ?? momentDuration(bondLayers(battle, ownerId, ELATION)));
  });
  battle.on('tick', () => {
    for (const team of teams.values()) if (team.until && battle.time + 1e-9 >= team.until) finish(team);
  });
  battle.on('damageApplied', ({ source, target }) => {
    const pid = target.side === 'enemy' ? source?.ownerId : source?.side === 'enemy' ? target.ownerId : null;
    const team = teams.get(pid);
    if (!team || team.started) return;
    team.started = true;
    battle.every(30, () => {
      const duration = momentDuration(bondLayers(battle, pid, ELATION));
      battle.emit('hsr:ahaMoment', { ownerId: pid, duration });
    });
  });
}
