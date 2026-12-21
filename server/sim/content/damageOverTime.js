import { bondLayers, bondState, isMember } from './support/index.js';
import { detonateDots, registerPulse } from '../battle/periodicDamage.js';

export const DOT_BOND = 'bond_x_currency_protocol_damage_over_time';
const exposure = 'bond:damage-over-time:exposure';
// [ASSUMED] 50% of one tick plus one percentage point per layer.
const detonation = (layers) => 0.5 + 0.01 * layers;

function members(battle, owner) {
  const state = bondState(battle, owner, DOT_BOND);
  return state?.active ? (state.count ?? [0, 2, 3, 5][state.tier] ?? 0) : 0;
}

// TODO(#52): migrate Black Swan to applyDot using its own dot_ratio, then remove this legacy adapter.
// PR #52's Arcana script owns the first five ticks. Reuse its marker for detonations and
// hand the two bonus ticks to the shared clock only on the script's final removal.
function trackArcana(battle, target, buff) {
  const source = buff.source;
  if (!source || buff.onTick || buff.key !== 'plugin:hsr-black-swan:arcana') return;
  const start = battle.time;
  const extended = battle.dotExtension(source);
  let lastAtk = source.s.atk;
  buff.onTick = () => {
    if (source.alive && source.deployed) lastAtk = source.s.atk;
  };
  registerPulse(buff, (scale) => {
    buff.onTick();
    battle.dealDamage({
      source,
      credit: source,
      target,
      type: 'arts',
      amount: lastAtk * scale,
      attackType: 'BUFF',
      calculation: 'precomputed',
      isSkill: true,
      canDodge: false,
      ignoreSelect: true,
      tags: buff.tags.slice(),
    });
  });
  if (!extended) return;
  buff.onRemove = () => {
    if (!target.alive || !target.deployed || battle.time - start < buff.duration - 0.1 - battle.dt - 1e-9) return;
    battle.applyDot(target, {
      key: buff.key,
      source,
      type: 'arts',
      ticks: extended,
      extend: false,
      atkRatio: 1,
      initialAtk: lastAtk,
      tags: buff.tags,
    });
  };
}

export function install(battle) {
  const teams = battle.players.map((p) => members(battle, p.playerId));
  if (!teams.some((n) => n >= 2)) return;
  const expose = teams.some((n) => n >= 3);
  battle.dotExtension = (source) => (members(battle, source.ownerId) >= 5 ? 2 : 0);
  battle.onDotChange = (target, added) => {
    if (target.side !== 'enemy') return;
    if (added) trackArcana(battle, target, added);
    if (!expose || !target.alive) return;
    // Repeated applications from the same character count separately until they expire.
    let count = 0;
    for (const buff of target.buffs) {
      if (buff.tags.includes('dot') && ++count === 10) break;
    }
    const fraction = count * 0.04;
    if (!fraction) battle.removeBuff(target, exposure);
    else battle.addBuff(target, { key: exposure, mods: { dmgTakenMul: 1 + fraction, moveMul: 1 - fraction } });
  };
  battle.on('skillStart', ({ unit }) => {
    if (unit.kind !== 'op' || unit.side !== 'ally' || !unit.deployed || members(battle, unit.ownerId) < 2) return;
    if (!isMember(battle, unit, DOT_BOND)) return;
    const scale = detonation(bondLayers(battle, unit.ownerId, DOT_BOND));
    const profile = { canHitFly: true };
    const targets = new Set(battle.enemiesInKeys(unit.rangeKeys, unit, profile));
    for (const target of battle.blockedTargets(unit, profile)) targets.add(target);
    for (const target of targets) detonateDots(target, scale);
  });
}
