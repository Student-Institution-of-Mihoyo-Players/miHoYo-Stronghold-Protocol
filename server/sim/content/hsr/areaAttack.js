import { bondLayers, bondTier, isMember, onField } from '../support/index.js';
import { STATUS } from '../../buffs.js';
import { bodyDist } from '../../body.js';
import { hasSpreadDot, spreadDot } from '../../battle/periodicDamage.js';

const id = 'bond_x_currency_protocol_area_attack';
const aura = 'bond:areaAttack:atk';
const negative = new Set([
  'stun',
  'freeze',
  'cold',
  'sleep',
  'slow',
  'sluggish',
  'bind',
  'fragile',
  'artsFragile',
  'physFragile',
  'elemFragile',
  'silence',
  'fear',
  'tremble',
  'disarm',
  'reveal',
  'levitate',
  'groundbind',
  'palsy',
  'weaken',
  'aspdDown',
  'defDown',
  'resDown',
  'attract',
]);

function debuff(b) {
  if (b.tags?.includes('dot') || b.tags?.includes('periodic')) return true;
  if (b.tags?.includes('notDebuff')) return false;
  if (b.status)
    return (
      negative.has(b.status) ||
      b.tags?.includes('debuff') ||
      (b.source?.side === 'ally' && !Object.hasOwn(STATUS, b.status))
    );
  if (b.source?.side === 'ally' || b.tags?.includes('debuff')) return true;
  const m = b.mods;
  return (
    m &&
    (m.atkFlat < 0 ||
      m.defFlat < 0 ||
      m.atkPct < 0 ||
      m.defPct < 0 ||
      m.aspd < 0 ||
      m.moveMul < 1 ||
      m.defMul < 1 ||
      m.atkMul < 1 ||
      m.resFlat < 0 ||
      m.dmgTakenMul > 1 ||
      m.physTakenMul > 1 ||
      m.artsTakenMul > 1 ||
      m.trueTakenMul > 1 ||
      m.elementalTakenMul > 1)
  );
}

// Unregistered callback-bearing effects may close over the old unit. Count them for
// payout, but require an explicit target-specific spread handler before copying them.
function canSpread(buff) {
  if (!buff.spreadable) return false;
  return (
    buff.status ||
    hasSpreadDot(buff) ||
    buff.onSpread ||
    !(buff.onTick || buff.onExpire || buff.onRemove || buff.injury || buff.observeInjury)
  );
}

// A neutral mark (The Herta's Decipher) opts in to spreading with this tag. It never counts as a debuff.
const mark = (b) => !!b.tags?.includes('hsr:spreadableMark');

// One roll per kind, even when the same DoT has multiple independent timers.
function effects(unit, { spreadable = false, marks = false } = {}) {
  const kinds = new Map();
  for (const buff of unit.buffs) {
    if (!(buff.timeLeft > 0) || !(debuff(buff) || (marks && mark(buff))) || (spreadable && !canSpread(buff))) continue;
    const key = buff.status ?? buff.key;
    if (!kinds.has(key)) kinds.set(key, buff);
  }
  return kinds;
}

function spread(battle, from, target, buff) {
  const source = buff.source;
  if (buff.status) {
    const point = buff.data.attract;
    return battle.applyStatus(target, buff.status, {
      source,
      duration: buff.timeLeft,
      durationResolved: true,
      spread: true,
      stackAs: buff.data.stackAs,
      value: buff.status === 'palsy' ? buff.stacks : buff.data.value,
      point: point && [point.r, point.c],
    });
  }
  const periodic = spreadDot(buff, target);
  if (periodic !== null) return periodic;
  if (buff.onSpread) return !!buff.onSpread({ battle, unit: from, target, buff });
  const copy = battle.addBuff(target, {
    ...buff,
    duration: buff.timeLeft,
    durationResolved: true,
    spread: true,
    data: { ...buff.data },
    mods: buff.mods && { ...buff.mods },
    flags: buff.flags && { ...buff.flags },
    tags: [...buff.tags],
  });
  return !!copy;
}

export function installAreaAttack(battle) {
  const teams = battle.players.filter((p) => bondTier(battle, p.playerId, id));
  // Also without the bond: `debuffApplied` listeners (Jiaoqiu) rely on this classification.
  battle.areaAttack = {
    isDebuff(target, buff) {
      return target.side === 'enemy' && debuff(buff);
    },
    extend(target, buff) {
      return teams.some((p) => bondTier(battle, p.playerId, id) >= 3) && this.isDebuff(target, buff);
    },
  };
  if (!teams.length) return;
  // [ASSUMED] Shared field bonuses never stack. The attacking player's tier controls spread.
  const refresh = () => {
    let atkPct = 0;
    for (const p of teams)
      if (bondTier(battle, p.playerId, id)) atkPct = Math.max(atkPct, 0.2 + 0.007 * bondLayers(battle, p.playerId, id));
    for (const unit of battle.allyUnits) {
      if (unit.kind !== 'op' || !onField(unit)) continue;
      if ((unit.findBuff(aura)?.mods?.atkPct ?? 0) === atkPct) continue;
      if (atkPct) battle.addBuff(unit, { key: aura, mods: { atkPct } });
      else battle.removeBuff(unit, aura);
    }
  };
  battle.on('deploy', refresh);
  battle.on('tick', refresh);
  refresh();
  battle.on('damageApplied', ({ source, target, dmg }) => {
    if (
      source?.kind !== 'op' ||
      source.side !== 'ally' ||
      target.side !== 'enemy' ||
      (!dmg.isAttack && !dmg.isSkill) ||
      !['phys', 'arts'].includes(dmg.type) ||
      dmg.attackType === 'BUFF' ||
      dmg.tags?.some((t) => t === 'dot' || t === 'periodic')
    )
      return;
    const tier = bondTier(battle, source.ownerId, id);
    if (tier < 2 || !isMember(battle, source, id)) return;
    const kinds = effects(target, { spreadable: true, marks: true });
    if (!kinds.size || !battle.rng.chance(0.2)) return;
    const [key, buff] = battle.rng.pick([...kinds]);
    const fresh = [],
      others = [];
    for (const enemy of battle.enemies) {
      if (enemy === target || !onField(enemy) || enemy.hidden || enemy.hp <= 0 || enemy.s.flags.invulnerable) continue;
      if (
        !enemy.isBoss &&
        !enemy.bossPool &&
        enemy.def?.rank !== 'BOSS' &&
        bodyDist(enemy, target.x, target.y) > 1 + 1e-9
      )
        continue;
      (effects(enemy, { marks: true }).has(key) ? others : fresh).push(enemy);
    }
    if (!fresh.length && !others.length) return;
    const to = battle.rng.pick(fresh.length ? fresh : others);
    if (!spread(battle, target, to, buff) || !to.alive) return;
    const kindsOnRecipient = tier >= 3 ? effects(to).size : 0;
    battle.fx('areaAttackSpread', {
      x: to.x,
      y: to.y,
      id: to.id,
      from: target.id,
      startX: target.x,
      startY: target.y,
      n: kindsOnRecipient,
    });
    const amount = 300 + 2 * bondLayers(battle, source.ownerId, id) + 30 * kindsOnRecipient;
    battle.dealDamage({
      source: null,
      credit: source,
      target: to,
      amount,
      type: 'true',
      fixedTrue: true,
      noSp: true,
      tags: ['hsr:areaAttack'],
    });
  });
}
