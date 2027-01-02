import { constants, kit } from 'sp:sdk@1';

const ID = 'plugin:hsr-acheron';
// [ASSUMED] One pool of stacks per enemy: every Acheron adds to it and any of them can spend it.
const MARK = `${ID}:crimson-knot`;
// [ASSUMED] An aura keeps itself up by applying a debuff shorter than this again before it runs out (or a permanent one
// again within this time). Only the first application of such a chain counts.
const AURA = 1;
const TICK = 1 / 30;
// How long after its nominal end an application still counts as standing. An effect that has run out before the next
// application was no aura, except one that lasts a single tick and is applied again on every tick.
const slack = (duration) => (duration === Infinity ? 1.5 * TICK : duration < 1.5 * TICK ? 0.5 * TICK : -0.5 * TICK);

const fielded = (unit) => unit.alive && unit.deployed;
const stacksOn = (enemy) => enemy.findBuff(MARK)?.stacks ?? 0;

/** A neutral mark: never a debuff, so it cannot trigger the talent, and the AoE ATK bond does not spread it. */
function addStacks(battle, source, enemy, stacks) {
  battle.addBuff(enemy, {
    key: MARK,
    source,
    debuff: false,
    spreadable: false,
    refresh: 'stack',
    stacks,
    maxStacks: 1e6,
  });
}

function inRange(battle, unit, enemy) {
  if (unit.rangeKeySet?.has(Math.round(enemy.y) * constants.COLS + Math.round(enemy.x))) return true;
  return battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).includes(enemy);
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_acheron_one', (bb, chess) => {
    const layerGain = chess?.isGolden ? 2 : 1;
    const layerCap = chess?.isGolden ? 32 : 16;
    const markSp = kit.num(bb?.mark_sp, 2);
    const markScale = kit.num(bb?.mark_scale, 0.2);
    let attackId;

    /** Take every stack of the most marked enemy among those just hit. */
    function spend(battle, unit, targets) {
      let best = null;
      for (const enemy of targets)
        if (enemy?.alive && enemy.side === 'enemy' && stacksOn(enemy) > (best ? stacksOn(best) : 0)) best = enemy;
      if (!best) return;
      const stacks = stacksOn(best);
      // First, so that a kill has nothing left to hand on and a debuff spread by this hit starts a new count.
      battle.removeBuff(best, MARK);
      battle.dealDamage({
        source: unit,
        target: best,
        type: 'phys',
        amount: unit.s.atk * markScale * stacks,
        isAttack: true,
        isSkill: true,
        attackId,
        tags: ['skill', MARK],
      });
    }

    return {
      skill: {
        kind: 'ammo',
        // Aerial enemies alone are enough, as the skill hits them.
        trigger: { rule: 'SEARCH', canHitFly: true, rangeOnly: true },
        ammo: Math.max(1, Math.round(kit.num(bb?.ammo, 4))),
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 9),
        // [ASSUMED] "All enemy units" includes aerial ones.
        targeting: { allInRange: true, canHitFly: true },
        attack: {
          atkScale: kit.num(bb?.atk_scale, 0.5),
          splashRadius: 0,
          onEachHit(ctx) {
            attackId = ctx.attackId;
          },
        },
        onAttack: ({ battle, unit, targets }) => spend(battle, unit, targets ?? []),
      },
      install(battle, unit) {
        const seen = new WeakMap();
        /** True for an aura that merely renews its own effect. DoTs and Paralysis are always new instances. */
        function renewed(source, target, buff, duration) {
          if (!buff || buff.status === 'palsy' || buff.refresh === 'stack' || buff.tags?.includes('dot')) return false;
          let ends = seen.get(target);
          if (!ends) seen.set(target, (ends = new Map()));
          const key = `${buff.status ?? buff.key}|${source?.id ?? ''}`;
          const end = ends.get(key);
          // A longer debuff is no aura: each application is its own, even while the last one stands.
          if (duration !== Infinity && !(duration < AURA)) {
            ends.delete(key);
            return false;
          }
          ends.set(key, battle.time + Math.min(duration, AURA) + slack(duration));
          return end != null && battle.time < end;
        }

        battle.on(
          'debuffApplied',
          ({ source, target, buff, duration, spread }) => {
            if (!fielded(unit) || !target?.alive || target.side !== 'enemy') return;
            if (!spread && renewed(source, target, buff, duration)) return;
            if (!inRange(battle, unit, target)) return;
            addStacks(battle, unit, target, 1);
            kit.giveSp(unit, markSp, 'talent');
          },
          { owner: unit },
        );
        battle.on(
          'death',
          ({ unit: dead, reason, killer }) => {
            if (dead?.side !== 'enemy' || reason !== 'killed') return;
            if (killer === unit) battle.traitLayers(unit, { id: ID, gain: layerGain, cap: layerCap });
            const stacks = stacksOn(dead);
            if (!stacks) return;
            // The first Acheron to see the death moves the shared stacks, even one that has left the field.
            battle.removeBuff(dead, MARK);
            const near = battle.foesInRadius(dead.x, dead.y, 1).filter((enemy) => enemy !== dead && enemy.alive);
            if (near.length) addStacks(battle, unit, battle.rng.pick(near), stacks);
          },
          { owner: unit },
        );
      },
    };
  });
}
