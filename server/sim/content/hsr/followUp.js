import { bondLayers, bondTier, isMember, onField } from '../support/index.js';

const ID = 'bond_x_currency_protocol_follow_up';
const SPEED = 'bond:followUp:aspd';

function attackDamage(dmg) {
  return (
    (dmg.isAttack || dmg.isSkill) &&
    (dmg.type === 'phys' || dmg.type === 'arts') &&
    dmg.attackType !== 'BUFF' &&
    !dmg.tags?.some((tag) => tag === 'dot' || tag === 'periodic')
  );
}

export function installFollowUp(battle) {
  const record = battle.data.rawBond ? battle.data.rawBond(ID) : battle.data.raw?.bonds?.[ID];
  const bb = record?.bb;
  if (!bb || !battle.players.some((p) => p.bonds?.[ID])) return;

  // [ASSUMED] Overlapping auras grant the strongest bonus once, including in joint defense.
  const projected = new Map();
  const refresh = () => {
    projected.clear();
    for (const u of battle.allyUnits) {
      if (u.kind !== 'op' || !onField(u) || !bondTier(battle, u.ownerId, ID) || !isMember(battle, u, ID)) continue;
      const speed = bb.base_aspd + bb.aspd_per_stack * bondLayers(battle, u.ownerId, ID);
      for (const ally of battle.allyUnits) {
        if (ally.kind !== 'op' || !onField(ally)) continue;
        if (Math.abs(ally.tileR - u.tileR) + Math.abs(ally.tileC - u.tileC) > 1) continue;
        if (speed > (projected.get(ally) ?? 0)) projected.set(ally, speed);
      }
    }
    for (const u of battle.allyUnits) {
      if (u.kind !== 'op' || !onField(u)) continue;
      const speed = projected.get(u);
      if (u.findBuff(SPEED)?.mods?.aspd === speed) continue;
      if (speed) battle.addBuff(u, { key: SPEED, mods: { aspd: speed }, refresh: 'replace' });
      else battle.removeBuff(u, SPEED);
    }
  };
  refresh();
  battle.on('deploy', refresh);
  battle.on('death', ({ unit }) => {
    if (unit.kind === 'op') refresh();
  });
  battle.on('tick', refresh);

  // KO belongs to the enemy. A later hit from any source can finish it.
  const executing = new WeakSet();
  battle.on('damageApplied', ({ source, credit, target, dmg, hpRemoved, liveHpRemoved }) => {
    if (target.side !== 'enemy' || !target.alive) return;
    const hp = target.bossPool?.hp ?? target.hp;
    if (hp <= 0) return;
    let total = target.mem.followUpKo ?? 0;
    if (source?.kind === 'op' && source.side === 'ally' && attackDamage(dmg) && isMember(battle, source, ID)) {
      const tier = bondTier(battle, source.ownerId, ID);
      if (tier >= 2) {
        const base = bb.damage_value + bb.ko_per_stack * bondLayers(battle, source.ownerId, ID);
        // [ASSUMED] Use actual HP removed. Boss reduction applies to the entire gain.
        const gain = base + (tier >= 3 ? hpRemoved * bb.damage_ratio : 0);
        total += target.isBoss || target.bossPool || target.def?.rank === 'BOSS' ? gain * bb.boss_ratio : gain;
        target.mem.followUpKo = total;
      }
    }
    // Replayed hits rebuild KO but cannot trigger an execution against the live pool until they credit new HP loss.
    if (liveHpRemoved > 0 && hp + 1e-9 < total && !executing.has(target)) {
      const { x, y, id } = target;
      executing.add(target);
      try {
        // Use HP loss to settle shared boss pools and kill credit without triggering another attack.
        const removed = battle.dealHPLose({
          source,
          credit,
          target,
          amount: hp,
          noHitLimit: true,
          tags: ['followUp:execute'],
        });
        if (removed > 0 && !target.alive) {
          delete target.mem.followUpKo;
          battle.fx('followUpKo', { id, x, y });
        }
      } finally {
        executing.delete(target);
      }
    }
  });
}
