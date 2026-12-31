import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_tribbie_one';
const ID = 'plugin:hsr-tribbie';
const AURA = `${ID}:dmg`;
const SYNC = 0.25;

// One state per battle: every copy of Tribbie, whoever owns it, shares the listeners and the coverage.
const states = new WeakMap();

/** Damage from a basic attack or a skill hit. Damage over time and true damage do not count. */
const attackDamage = (dmg) =>
  !!dmg &&
  (dmg.isAttack || dmg.isSkill) &&
  dmg.type !== 'true' &&
  dmg.attackType !== 'BUFF' &&
  !dmg.tags?.some((tag) => tag === 'dot' || tag === 'periodic');

const present = (u) => !!u?.alive && u.deployed && !u.hidden;
const alive = (enemy) => enemy.alive && (enemy.bossPool?.hp ?? enemy.hp) > 0;
// `open` is set after the opening hit, so that hit adds no damage of its own.
const following = (u) => present(u) && !!u.skill?.active && !!u.mem.tribbie?.open;
const beside = (a, b) => Math.abs(a.tileR - b.tileR) + Math.abs(a.tileC - b.tileC) === 1;

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb, chess) => {
    const dmgBonus = kit.num(bb?.dmg_bonus, 0.3);
    const allyEnergy = kit.num(bb?.ally_attack_sp, 0.2);
    const openingScale = kit.num(bb?.atk_scale, 1);
    const ratio = kit.num(bb?.additional_atk_scale, 0.2);
    // Same numbers as `hsr_layer_cap` in data/trait.json: a kit cannot read garrison records.
    const layerCap = chess?.isGolden ? 14 : 7;

    /** Keep `buff` on exactly the operators `sourceOf` names a Tribbie for. */
    function hold(battle, key, sourceOf, buff) {
      for (const ally of battle.allyUnits) {
        if (ally.kind !== 'op') continue;
        const source = present(ally) ? sourceOf(ally) : null;
        const held = ally.findBuff(key);
        if (source && !held) battle.addBuff(ally, { key, source, visible: true, duration: Infinity, ...buff });
        else if (source) held.source = source;
        else if (held) battle.removeBuff(ally, held);
      }
    }

    function stateOf(battle) {
      let state = states.get(battle);
      if (state) return state;
      state = { tribbies: new Set(), attacks: false, damage: false };
      states.set(battle, state);

      const onAttack = ({ attacker }) => {
        if (attacker?.kind !== 'op') return;
        // Her own attack already gives the normal 1 energy.
        for (const unit of state.tribbies)
          if (unit !== attacker && present(unit) && battle.alliesInGrid(unit).includes(attacker))
            kit.giveSp(unit, allyEnergy, 'talent');
      };

      const onDamage = ({ source, target, dmg }) => {
        if (source?.kind !== 'op' || target?.side !== 'enemy' || !attackDamage(dmg) || !alive(target)) return;
        // [ASSUMED] Same-name effects do not stack: only the covering Tribbie with the highest ATK adds damage.
        let best = null;
        for (const unit of state.tribbies)
          if (following(unit) && (!best || unit.s.atk > best.s.atk) && battle.alliesInGrid(unit).includes(source))
            best = unit;
        if (!best) return;
        // Neither isAttack nor isSkill, so it triggers no attack-damage effect, this one included.
        battle.dealDamage({
          source: best,
          target,
          type: 'true',
          fixedTrue: true,
          amount: best.s.atk * ratio,
          attackType: 'BUFF',
          canDodge: false,
          ignoreSelect: true,
          tags: [ID, 'additional'],
        });
      };

      // Every callback spends the plugin's action budget, so each listener exists only while it can do something.
      const listen = (name, event, fn, want) => {
        if (state[name] === want) return;
        state[name] = want;
        if (want) battle.on(event, fn);
        else battle.off(event, fn);
      };

      state.sync = () => {
        const here = [...state.tribbies].filter(present);
        listen(
          'attacks',
          'attack',
          onAttack,
          here.some((unit) => !unit.skill?.active),
        );
        listen('damage', 'damageApplied', onDamage, here.some(following));
        const covered = new Map();
        for (const unit of here)
          for (const ally of battle.alliesInGrid(unit)) if (!covered.has(ally)) covered.set(ally, unit);
        // [ASSUMED] One bonus however many copies cover a character.
        hold(battle, AURA, (ally) => covered.get(ally), { mods: { dmgDealtMul: 1 + dmgBonus } });
        // Trait: each copy raises the caps on its own, so two of them add up.
        for (const unit of state.tribbies)
          hold(battle, `${ID}:cap:${unit.id}`, (ally) => (present(unit) && beside(unit, ally) ? unit : null), {
            data: { hsrLayerCap: unit.mem.tribbie.layerCap },
          });
      };

      battle.on('deploy', state.sync);
      battle.on('death', ({ unit }) => unit.kind === 'op' && state.sync());
      battle.every(SYNC, state.sync);
      return state;
    }

    return {
      skill: {
        kind: 'duration',
        // [ASSUMED] Starts when an enemy is in her range, like the other timed skills.
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 6),
        onStart({ battle, unit }) {
          unit.mem.tribbie.open = false;
          for (const target of [...kit.enemiesInGrid(battle, unit, null)])
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys', // [ASSUMED] same type as her basic attack
              amount: unit.s.atk * openingScale,
              isSkill: true,
              tags: ['skill', ID],
            });
          unit.mem.tribbie.open = true;
          stateOf(battle).sync();
        },
        onEnd({ battle, unit }) {
          unit.mem.tribbie.open = false;
          stateOf(battle).sync();
        },
      },
      install(battle, unit) {
        unit.mem.tribbie = { open: false, layerCap };
        stateOf(battle).tribbies.add(unit);
      },
    };
  });
}
