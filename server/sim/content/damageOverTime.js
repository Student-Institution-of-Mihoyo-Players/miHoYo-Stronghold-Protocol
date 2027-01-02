import { bondLayers, bondState, isMember } from './support/index.js';
import { bodyDist } from '../body.js';
import { detonateDots, extendDots, transferDots } from '../battle/periodicDamage.js';

export const DOT_BOND = 'bond_x_currency_protocol_damage_over_time';
const exposure = 'bond:damage-over-time:exposure';
const detonation = (layers) => 1 + 0.01 * layers;

function members(battle, owner) {
  const state = bondState(battle, owner, DOT_BOND);
  return state?.active ? (state.count ?? [0, 2, 3, 5][state.tier] ?? 0) : 0;
}

export function install(battle) {
  // For character kits that trigger damage over time without the bond.
  battle.detonateDots = (targets, scale = 1) => detonateDots(targets, scale);
  battle.extendDots = (target, seconds, max) => extendDots(target, seconds, max);
  const teams = battle.players.map((p) => members(battle, p.playerId));
  if (!teams.some((n) => n >= 2)) return;
  // [ASSUMED] One shared debuff in joint defense. Use the strongest eligible team, never sum teams.
  const owners = battle.players.filter((p) => members(battle, p.playerId) >= 3);
  const layers = () => owners.reduce((best, p) => Math.max(best, bondLayers(battle, p.playerId, DOT_BOND)), 0);
  let current = layers();
  const eligible = (source) => source?.side === 'ally' && members(battle, source.ownerId) >= 5;
  battle.dotExtension = (source, target) => (target.side === 'enemy' && eligible(source) ? 2 : 0);
  battle.onDotChange = (target) => {
    if (target.side !== 'enemy') return;
    if (!owners.length || !target.alive) return;
    // Repeated applications from the same character count separately until they expire.
    let count = 0;
    for (const buff of target.buffs) {
      if (buff.tags.includes('dot') && ++count === 10) break;
    }
    const fraction = count * (0.02 + layers() * 0.0002);
    if (!fraction) battle.removeBuff(target, exposure);
    else battle.addBuff(target, { key: exposure, mods: { dmgTakenMul: 1 + fraction, moveMul: 1 - count * 0.04 } });
  };
  if (owners.length)
    battle.on('tick', () => {
      const next = layers();
      if (current === next) return;
      current = next;
      for (const enemy of battle.enemies) if (enemy.alive && enemy.findBuff(exposure)) battle.onDotChange(enemy);
    });
  if (teams.some((n) => n >= 5))
    battle.on('death', ({ unit, reason }) => {
      if (reason !== 'killed' || unit.side !== 'enemy' || !unit.buffs.some((b) => b.tags.includes('dot'))) return;
      // [ASSUMED] Resolve distance ties in spawn order and transfer only effects from an eligible team.
      let nearest = null,
        distance = Infinity;
      for (const enemy of battle.foesInRadius(unit.x, unit.y, 1)) {
        if (!enemy.deployed || enemy.s.flags.sleep || enemy.hp <= 0) continue;
        const d = bodyDist(enemy, unit.x, unit.y);
        if (d < distance || (d === distance && enemy.spawnSeq < nearest.spawnSeq)) {
          nearest = enemy;
          distance = d;
        }
      }
      if (nearest) transferDots(battle, unit, nearest, eligible);
    });
  battle.on('skillStart', ({ unit }) => {
    if (unit.kind !== 'op' || unit.side !== 'ally' || !unit.deployed || members(battle, unit.ownerId) < 2) return;
    if (!isMember(battle, unit, DOT_BOND)) return;
    const scale = detonation(bondLayers(battle, unit.ownerId, DOT_BOND));
    const profile = { canHitFly: true };
    const targets = new Set(battle.enemiesInKeys(unit.rangeKeys, unit, profile));
    for (const target of battle.blockedTargets(unit, profile)) targets.add(target);
    detonateDots(targets, scale);
  });
}
