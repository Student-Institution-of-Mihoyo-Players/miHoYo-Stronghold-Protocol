import { bondLayers, bondState, isMember } from './support/index.js';
import { detonateDots } from '../battle/periodicDamage.js';

export const DOT_BOND = 'bond_x_currency_protocol_damage_over_time';
const exposure = 'bond:damage-over-time:exposure';
// [ASSUMED] 50% of one tick plus one percentage point per layer.
const detonation = (layers) => 0.5 + 0.01 * layers;

function members(battle, owner) {
  const state = bondState(battle, owner, DOT_BOND);
  return state?.active ? (state.count ?? [0, 2, 3, 5][state.tier] ?? 0) : 0;
}

export function install(battle) {
  const teams = battle.players.map((p) => members(battle, p.playerId));
  if (!teams.some((n) => n >= 2)) return;
  const expose = teams.some((n) => n >= 3);
  battle.dotExtension = (source) => (members(battle, source.ownerId) >= 5 ? 2 : 0);
  battle.onDotChange = (target) => {
    if (target.side !== 'enemy') return;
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
