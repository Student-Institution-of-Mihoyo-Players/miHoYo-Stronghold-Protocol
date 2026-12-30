import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_robin_one';
const HASTE = 'plugin:hsr-robin:aspd';
const CONCERTO = 'plugin:hsr-robin:atk';
const SYNC = 0.25;

// One state per battle: every copy of Robin, whoever owns it, shares the listeners and the coverage.
const states = new WeakMap();

/** Damage from a basic attack or a skill hit. Damage over time and true damage do not count. */
const attackDamage = (dmg) =>
  !!dmg &&
  (dmg.isAttack || dmg.isSkill) &&
  dmg.type !== 'true' &&
  dmg.attackType !== 'BUFF' &&
  !dmg.tags?.some((tag) => tag === 'dot' || tag === 'periodic');

const present = (u) => !!u?.alive && u.deployed && !u.hidden;
const performing = (robin) => present(robin) && !!robin.skill?.active;
const alive = (enemy) => enemy.alive && (enemy.bossPool?.hp ?? enemy.hp) > 0;

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const aspd = kit.num(bb?.attack_speed, 15);
    const atkPct = kit.num(bb?.atk, 0.1);
    const ratio = kit.num(bb?.additional_atk_scale, 0.2);

    /** Keep one buff per character while any Robin covers it. All copies give the same value, so none adds up. */
    function hold(battle, key, robins, mods) {
      const covered = new Map();
      for (const robin of robins)
        for (const ally of battle.alliesInGrid(robin))
          if (ally.kind === 'op' && !covered.has(ally)) covered.set(ally, robin);
      for (const ally of battle.allyUnits) {
        if (ally.kind !== 'op') continue;
        const buff = ally.findBuff(key);
        const source = covered.get(ally);
        if (source && !buff) battle.addBuff(ally, { key, source, visible: true, mods });
        else if (source) buff.source = source;
        else if (buff) battle.removeBuff(ally, buff);
      }
    }

    function stateOf(battle) {
      let state = states.get(battle);
      if (state) return state;
      state = { robins: new Set(), listening: false };
      states.set(battle, state);

      state.sync = () => {
        hold(battle, HASTE, [...state.robins].filter(present), { aspd });
        hold(battle, CONCERTO, [...state.robins].filter(performing), { atkPct });
      };

      const onDamage = ({ source, target, dmg }) => {
        if (source?.kind !== 'op' || target?.side !== 'enemy' || !attackDamage(dmg) || !alive(target)) return;
        // [ASSUMED] Same-name effects do not stack: only the covering Robin with the highest ATK adds damage.
        let best = null;
        for (const robin of state.robins)
          if (performing(robin) && (!best || robin.s.atk > best.s.atk) && battle.alliesInGrid(robin).includes(source))
            best = robin;
        if (!best) return;
        // Neither isAttack nor isSkill, so it triggers no attack-damage effect, this one included.
        battle.dealDamage({
          source: best,
          target,
          type: 'true',
          amount: best.s.atk * ratio,
          attackType: 'BUFF',
          canDodge: false,
          ignoreSelect: true,
          tags: ['plugin:hsr-robin', 'additional'],
        });
      };
      // Every callback spends the plugin's action budget, so the damage listener exists only during a skill.
      state.listen = () => {
        const want = [...state.robins].some(performing);
        if (want === state.listening) return;
        state.listening = want;
        if (want) battle.on('damageApplied', onDamage);
        else battle.off('damageApplied', onDamage);
      };

      battle.on('deploy', state.sync);
      battle.on('death', ({ unit }) => unit.kind === 'op' && state.sync());
      battle.every(SYNC, state.sync);
      return state;
    }

    const refresh = ({ battle }) => {
      const state = stateOf(battle);
      state.listen();
      state.sync();
    };

    return {
      skill: {
        kind: 'duration',
        // [ASSUMED] Starts when an enemy is in her range, like the other timed skills.
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 10),
        // Far below any bonus: Block is clamped at 0 and the engine releases what she held.
        mods: { blockCnt: -99 },
        attack: { noAttack: true },
        onStart: refresh,
        onEnd: refresh,
      },
      install(battle, unit) {
        stateOf(battle).robins.add(unit);
      },
    };
  });
}
