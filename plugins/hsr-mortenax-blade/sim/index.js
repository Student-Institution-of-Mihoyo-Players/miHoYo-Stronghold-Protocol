import { kit, targeting } from 'sp:sdk@1';

const ID = 'plugin:hsr-mortenax-blade';
const HEALING = `${ID}:healing-taken`;
// The shared 庇护 effect: the strongest value on a unit counts, whoever grants it.
const PROTECT = 'protect';
const protectMods = (v) => ({ physTakenMul: 1 - v, artsTakenMul: 1 - v });
const SKILL_GRID = [
  [0, 0],
  [0, 1],
  [0, 2],
  [-1, 0],
  [-1, 1],
  [1, 0],
  [1, 1],
  [-2, 0],
  [2, 0],
];
const NEGATIVE = new Set(
  (
    'stun freeze cold sleep silence fear tremble disarm bind levitate palsy sluggish slow slowdown weaken ' +
    'aspdDown defDown resDown attract fragile artsFragile physFragile elemFragile reveal groundbind'
  ).split(' '),
);
const lowers = (m) =>
  ['atkFlat', 'atkPct', 'defFlat', 'defPct', 'aspd', 'resFlat'].some((k) => m[k] < 0) ||
  ['atkMul', 'defMul', 'resMul', 'moveMul', 'healingTakenMul'].some((k) => m[k] < 1) ||
  ['dmgTakenMul', 'physTakenMul', 'artsTakenMul', 'trueTakenMul', 'elementalTakenMul'].some((k) => m[k] > 1);

/**
 * [ASSUMED] A debuff is a harmful status, or anything an enemy put on him. Timed stat reductions without a source count
 * too. Drawbacks from his own side (equipment) stay, and so does the element burst cooldown, which protects him.
 */
function isDebuff(buff) {
  if (buff.flags?.burstLock || buff.tags?.includes('notDebuff')) return false;
  if (NEGATIVE.has(buff.status) || buff.source?.side === 'enemy') return true;
  if (!Number.isFinite(buff.timeLeft)) return false;
  if (buff.tags?.some((tag) => tag === 'debuff' || tag === 'dot')) return true;
  return !buff.source && !!buff.mods && lowers(buff.mods);
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_mortenax_blade_one', (bb) => {
    const protect = kit.num(bb?.protect, 0.2);

    const holdProtect = (battle, unit) => {
      if (unit.alive && unit.deployed)
        battle.applyStrongest(unit, PROTECT, { source: unit, value: protect, mods: protectMods, duration: 1.1 });
    };

    function pulse(battle, unit) {
      battle.dealHPLose({ source: unit, target: unit, amount: kit.num(bb?.hp_loss, 200) });
      // [ASSUMED] A loss that ends the skill also ends this second's hit.
      if (!unit.alive || !unit.deployed || !unit.skill.active) return;
      for (const target of kit.enemiesInGrid(battle, unit, null, { canHitFly: true })) {
        if (!target.alive) continue;
        battle.dealDamage({
          source: unit,
          target,
          type: 'phys',
          amount: unit.s.atk * kit.num(bb?.atk_scale, 0.5),
          isSkill: true,
          tags: ['skill', ID],
        });
        if (target.alive)
          battle.applyStatus(target, 'defDown', {
            source: unit,
            value: kit.num(bb?.def_down, 0.3),
            duration: kit.num(bb?.def_down_duration, 0.8),
          });
      }
    }

    function stopPulse(unit) {
      unit.mem.mortenaxPulse?.cancel();
      unit.mem.mortenaxPulse = null;
    }

    return {
      skill: {
        kind: 'duration',
        // [ASSUMED] He casts once an enemy stands in the expanded range, the area the skill hits.
        trigger: 'SEARCH',
        searchTrigger: ({ battle, unit }) =>
          battle.enemiesInKeys(
            targeting.absoluteRangeKeys(SKILL_GRID, unit.tileR, unit.tileC, unit.dir, unit.s.rangeExtend),
            unit,
            { canHitFly: true },
          ).length > 0,
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 14),
        targeting: { rangeGrid: SKILL_GRID },
        onStart({ battle, unit }) {
          stopPulse(unit);
          // A timer, not onTick: each callback spends the plugin's action budget.
          unit.mem.mortenaxPulse = battle.every(1, () => unit.skill.active && pulse(battle, unit), { owner: unit });
          for (const buff of unit.buffs.slice()) if (isDebuff(buff)) battle.removeBuff(unit, buff);
        },
        onEnd({ unit }) {
          stopPulse(unit);
        },
      },
      install(battle, unit) {
        // Ahead of one-time rescues of other characters.
        battle.on(
          'fatal',
          (ctx) => {
            if (ctx.unit !== unit || ctx.prevented || !unit.skill.active) return;
            ctx.prevented = true;
            unit.hp = Math.max(1, unit.s.maxHp * kit.num(bb?.exit_hp, 0.5));
            unit.skill.stop();
          },
          { owner: unit, priority: 10 },
        );
        battle.on(
          'deploy',
          (ctx) => {
            if (ctx.unit !== unit) return;
            holdProtect(battle, unit);
            battle.addBuff(unit, {
              key: HEALING,
              source: unit,
              refresh: 'replace',
              mods: { healingTakenMul: 1 + kit.num(bb?.heal_taken, 0.2) },
            });
          },
          { owner: unit },
        );
        battle.every(1, () => holdProtect(battle, unit), { owner: unit });
      },
    };
  });
}
