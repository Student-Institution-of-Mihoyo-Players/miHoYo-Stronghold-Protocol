import { constants, kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_the_dahlia_one';
const ID = 'plugin:hsr-the-dahlia';
const AURA = `${ID}:break-aura`;
const SYNC = 0.25;
const BREAK_TAGS = new Set(['hsr:break', 'hsr:superBreak']);
const bondsOf = (u) => u.def?.bonds ?? u.def?.raw?.bonds ?? [];
const present = (u) => !!u?.alive && u.deployed && !u.hidden;
const performing = (u) => present(u) && !!u.skill?.active;

// One state per battle: every copy, whoever owns it, shares the listeners, so copies cost no extra action budget.
const states = new WeakMap();

function inRange(battle, unit, enemy) {
  if (unit.rangeKeySet?.has(Math.round(enemy.y) * constants.COLS + Math.round(enemy.x))) return true;
  return battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).includes(enemy);
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb, chess) => {
    const elite = !!chess?.isGolden;
    const layerGain = elite ? 2 : 1;
    const layerCap = elite ? 16 : 8;
    const vuln = 1 + kit.num(bb?.broken_damage_taken, 0.1);
    const hsrBreak = { effect: kit.num(bb?.break_effect, 50), efficiency: kit.num(bb?.break_efficiency, 0.5) };
    const interval = kit.num(bb?.interval, 5);

    /** Trait of one copy: a Break by anyone on an enemy in her range. The cap is per bond and outlives a redeploy. */
    function gainLayers(battle, unit) {
      const { gain, cap, gained } = unit.mem.dahlia;
      const bonds = battle.getPlayer(unit.ownerId)?.bonds ?? {};
      for (const id of bondsOf(unit)) {
        const room = cap - (gained.get(id) ?? 0);
        if (!bonds[id]?.active || room <= 0) continue;
        const added = battle.addLayers(unit.ownerId, id, Math.min(gain, room), ID, { source: unit });
        if (added > 0) gained.set(id, (gained.get(id) ?? 0) + added);
      }
    }

    function stateOf(battle) {
      let state = states.get(battle);
      if (state) return state;
      state = { dahlias: new Set(), listening: false, timer: null };
      states.set(battle, state);

      const onDamage = (ctx) => {
        const { target, dmg } = ctx;
        if (target?.side !== 'enemy') return;
        if (!target.toughnessRecovering) {
          if (!battle.enemies.some((e) => e.alive && e.toughnessRecovering)) listen(false);
          return;
        }
        // The engine carries Break and Super Break DMG as true damage. Real True DMG ignores damage modifiers.
        if (dmg.type === 'true' && !dmg.tags?.some((tag) => BREAK_TAGS.has(tag))) return;
        // [ASSUMED] Same-name effects do not stack: several copies still give one bonus.
        for (const unit of state.dahlias)
          if (present(unit) && inRange(battle, unit, target)) {
            ctx.amount *= vuln;
            return;
          }
      };
      // Every callback spends the plugin's action budget, so the damage listener exists only while an enemy is broken.
      const listen = (want) => {
        if (want === state.listening) return;
        state.listening = want;
        if (want) battle.on('damageApplying', onDamage);
        else battle.off('damageApplying', onDamage);
      };

      /** One aura per unit while any performing copy covers it: +50 / +50% once, gone with the range or the skill. */
      state.sync = () => {
        const covered = new Map();
        let active = false;
        for (const unit of state.dahlias) {
          if (!performing(unit)) continue;
          active = true;
          for (const ally of battle.alliesInGrid(unit)) if (!covered.has(ally)) covered.set(ally, unit);
        }
        for (const ally of battle.allyUnits) {
          const buff = ally.findBuff(AURA);
          const source = covered.get(ally);
          if (source && !buff) battle.addBuff(ally, { key: AURA, source, visible: true, data: { hsrBreak } });
          else if (source) buff.source = source;
          else if (buff) battle.removeBuff(ally, buff);
        }
        if (active && !state.timer) state.timer = battle.every(SYNC, state.sync);
        else if (!active && state.timer) {
          state.timer.cancel();
          state.timer = null;
        }
      };

      // `broke` is announced before the Break DMG, which therefore already meets a broken enemy [ASSUMED].
      battle.on('hsr:toughnessReduced', ({ target, broke }) => {
        if (!broke) return;
        listen(true);
        for (const unit of state.dahlias) if (present(unit) && inRange(battle, unit, target)) gainLayers(battle, unit);
      });
      battle.on('deploy', ({ unit }) => unit.side === 'ally' && state.timer && state.sync());
      battle.on('death', ({ unit }) => unit.side === 'ally' && state.timer && state.sync());
      return state;
    }

    /** The extra hit. It follows her basic attack target while that one is in range, else the basic priorities. */
    function burn(battle, unit) {
      const enemies = kit.enemiesInGrid(battle, unit, null);
      const target = enemies.find((e) => e.id === unit.mem.basicTargetId) ?? enemies[0];
      if (!target) return;
      battle.dealDamage({
        source: unit,
        target,
        type: 'phys', // [ASSUMED] same type as her basic attack
        amount: unit.s.atk * kit.num(bb?.atk_scale, 0.5),
        isSkill: true,
        tags: ['skill', ID],
      });
      battle.reduceToughness(unit, target, kit.num(bb?.skill_toughness, 20));
    }

    function stopBurning(unit) {
      unit.mem.dahlia.burning?.cancel();
      unit.mem.dahlia.burning = null;
    }

    return {
      trait: {
        // Runs once per attack for the main target, however many hits the attack has.
        onEachHit(battle, unit, victim, hit) {
          if (victim?.alive && victim.side === 'enemy' && hit?.kind === 'main')
            battle.reduceToughness(unit, victim, kit.num(bb?.basic_toughness, 10));
        },
      },
      skill: {
        kind: 'duration',
        // [ASSUMED] Starts when an enemy is in her range, like the other timed skills.
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 5),
        onStart({ battle, unit }) {
          stateOf(battle).sync();
          stopBurning(unit);
          unit.mem.dahlia.burning = battle.every(interval, () => performing(unit) && burn(battle, unit), {
            owner: unit,
          });
        },
        onEnd({ battle, unit }) {
          stopBurning(unit);
          stateOf(battle).sync();
        },
      },
      install(battle, unit) {
        unit.mem.dahlia = { gain: layerGain, cap: layerCap, gained: new Map(), burning: null };
        stateOf(battle).dahlias.add(unit);
      },
    };
  });
}
