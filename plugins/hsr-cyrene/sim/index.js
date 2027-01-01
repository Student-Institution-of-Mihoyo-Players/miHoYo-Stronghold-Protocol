import { constants, kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_cyrene_one';
const ID = 'plugin:hsr-cyrene';
const AURA = `${ID}:damage`;
const SLOW = `${ID}:sluggish`;
const SYNC = 0.25;

// Every tile of the field from any tile and in any direction.
const REACH = Math.max(constants.ROWS, constants.COLS) - 1;
const WHOLE_MAP = [];
for (let row = -REACH; row <= REACH; row++) for (let col = -REACH; col <= REACH; col++) WHOLE_MAP.push([row, col]);

// One state per battle: every copy, whoever owns it, shares the coverage. Same-name effects do not add up [ASSUMED].
const states = new WeakMap();

const present = (u) => !!u?.alive && u.deployed && !u.hidden;
const casting = (u) => present(u) && !!u.skill?.active;
const isAlly = (u) => present(u) && (u.kind === 'op' || u.kind === 'token');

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
 * The engine only classifies debuffs on enemies. [ASSUMED] On an ally: a harmful status, anything an enemy put there,
 * DoT, and timed stat reductions without a source. Drawbacks from its own side stay.
 */
function isDebuff(buff) {
  if (buff.flags?.burstLock || buff.tags?.includes('notDebuff')) return false;
  if (NEGATIVE.has(buff.status) || buff.source?.side === 'enemy') return true;
  if (!Number.isFinite(buff.timeLeft)) return false;
  if (buff.tags?.some((tag) => tag === 'debuff' || tag === 'dot')) return true;
  return !buff.source && !!buff.mods && lowers(buff.mods);
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const coldChance = kit.num(bb?.cold_chance, 0.24);
    const coldChanceSkill = kit.num(bb?.cold_chance_skill, 0.48);
    const coldDuration = kit.num(bb?.cold_duration, 4);
    const damageUp = kit.num(bb?.damage_up, 0.12);
    const summonDamageUp = kit.num(bb?.summon_damage_up, 0.12);
    const debuffCut = kit.num(bb?.debuff_cut, 0.24);
    const slow = kit.num(bb?.slow, 0.24);
    const maxHpRatio = kit.num(bb?.max_hp_ratio, 0.1);
    // 迟钝: move speed and attack speed × (1 − slow).
    const slowMods = { moveMul: 1 - slow, batPct: slow / (1 - slow) };

    /** Keep one standing buff on each target while any copy casts, and take it away otherwise. */
    function hold(battle, target, key, source, spec) {
      const own = target.findBuff(key);
      if (source && !own) battle.addBuff(target, { key, source, visible: true, ...spec });
      else if (source) own.source = source;
      else if (own) battle.removeBuff(target, own);
    }

    /**
     * Shorten what was applied since the last look. No event reports a debuff on an ally, so this compares the
     * remaining time with the expected one: a new buff, or one an application extended in place. A weaker debuff that
     * waits behind a stronger one is shortened while it waits. `application` identifies it when it resumes.
     */
    function shorten(battle, state, target) {
      const now = battle.time;
      for (const buff of target.buffs.slice()) {
        if (!isDebuff(buff)) continue;
        for (let waiting = buff.data?.tail; waiting; waiting = waiting.tail) {
          if (!waiting.application || !Number.isFinite(waiting.until) || state.seen.has(waiting.application)) continue;
          waiting.until -= Math.max(0, waiting.until - now) * debuffCut;
          state.seen.set(waiting.application, { left: waiting.until - now, at: now });
        }
        if (!Number.isFinite(buff.timeLeft)) continue;
        const id = buff.application ?? buff;
        const known = state.seen.get(id);
        const expected = known ? known.left - (now - known.at) : 0;
        if (!known || buff.timeLeft > expected + 0.05) {
          const full = Number.isFinite(buff.duration) ? Math.min(buff.duration, buff.timeLeft + SYNC) : buff.timeLeft;
          buff.timeLeft = Math.max(expected, buff.timeLeft - full * debuffCut);
          if (!(buff.timeLeft > 1e-9)) {
            battle.removeBuff(target, buff);
            continue;
          }
        }
        state.seen.set(id, { left: buff.timeLeft, at: now });
      }
    }

    function stateOf(battle) {
      let state = states.get(battle);
      if (state) return state;
      state = { copies: new Set(), seen: new WeakMap(), on: false };
      states.set(battle, state);
      state.sync = () => {
        const source = [...state.copies].find(casting) ?? null;
        if (!source && !state.on) return;
        state.on = !!source;
        for (const ally of battle.allyUnits) {
          if (!isAlly(ally)) continue;
          const up = damageUp + (ally.kind === 'token' ? summonDamageUp : 0);
          hold(battle, ally, AURA, source, { mods: { dmgDealtMul: 1 + up } });
          if (source) shorten(battle, state, ally);
        }
        // A standing debuff, not a timed one: a refresh would count as another application.
        for (const enemy of battle.enemies)
          if (present(enemy))
            hold(battle, enemy, SLOW, source, { mods: slowMods, tags: ['debuff'], spreadable: false });
      };
      battle.on('deploy', state.sync);
      battle.on('death', ({ unit }) => state.copies.has(unit) && state.sync());
      battle.every(SYNC, state.sync);
      return state;
    }

    return {
      trait: {
        // Kept while the skill runs. One roll for each attack that lands.
        onEachHit(battle, unit, victim, hit) {
          if (hit?.kind !== 'main' || !victim?.alive || victim.side !== 'enemy') return;
          if (battle.rng.chance(unit.skill?.active ? coldChanceSkill : coldChance))
            battle.applyStatus(victim, 'cold', { source: unit, duration: coldDuration });
        },
      },
      skill: {
        kind: 'duration',
        // [ASSUMED] Waits for an enemy in the range of the skill, which is the whole map.
        trigger: { rule: 'SKILL_RANGE', grid: WHOLE_MAP },
        endCooldown: kit.num(bb?.end_cooldown, 24),
        targeting: { rangeGrid: WHOLE_MAP },
        attack: {
          // Part of the same hit: 100% ATK + 10% max HP, mitigated once.
          dmgMul: (battle, unit) => (unit.s.atk > 0 ? 1 + (unit.s.maxHp * maxHpRatio) / unit.s.atk : 1),
        },
        onStart({ battle }) {
          for (const ally of battle.allyUnits) {
            if (!isAlly(ally)) continue;
            for (const buff of ally.buffs.slice())
              if (ally.buffs.includes(buff) && isDebuff(buff)) battle.removeBuff(ally, buff);
          }
          stateOf(battle).sync();
        },
        onEnd({ battle }) {
          stateOf(battle).sync();
        },
      },
      install(battle, unit) {
        stateOf(battle).copies.add(unit);
      },
    };
  });
}
