import { dir, kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_hanya_one';
const ID = 'plugin:hsr-hanya';
const AURA = `${ID}:aspd`;
const SYNC = 0.25;

const present = (u) => !!u?.alive && u.deployed && !u.hidden;
const performing = (u) => present(u) && !!u.skill?.active;

// One state per battle: every copy, whoever owns it, shares the listeners and the aura coverage.
const states = new WeakMap();

/** The operator on the tile in front of `unit`, whoever owns it. Summons do not count. */
function inFront(battle, unit) {
  const [row, col] = dir.offsetTile(unit.tileR, unit.tileC, 0, 1, unit.dir);
  const ally = battle.unitAt(row, col);
  return ally?.kind === 'op' && present(ally) ? ally : null;
}

const adjacent = (a, b) => Math.abs(a.tileR - b.tileR) + Math.abs(a.tileC - b.tileC) === 1;

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb, chess) => {
    const elite = !!chess?.isGolden;
    // The same numbers as `bond_add_count` / `max_add_count_per_battle` in data/trait.json, which a kit cannot read.
    const gain = elite ? 2 : 1;
    const cap = elite ? 24 : 12;
    const aspd = kit.num(bb?.attack_speed, 50);
    const energy = kit.num(bb?.sp, 2);
    const interval = kit.num(bb?.interval, 5);
    const talentEnergy = kit.num(bb?.talent_sp, 3);
    const talentExtend = kit.num(bb?.talent_extend, 1);

    function stateOf(battle) {
      let state = states.get(battle);
      if (state) return state;
      state = { hanyas: new Set(), timer: null };
      states.set(battle, state);

      /** [ASSUMED] Same-name effects do not stack: one ATK Speed buff per unit while any performing copy covers it. */
      state.sync = () => {
        const covered = new Map();
        let active = false;
        for (const unit of state.hanyas) {
          if (!performing(unit)) continue;
          active = true;
          for (const ally of battle.alliesInGrid(unit)) if (!covered.has(ally)) covered.set(ally, unit);
        }
        for (const ally of battle.allyUnits) {
          const buff = ally.findBuff(AURA);
          const source = covered.get(ally);
          if (source && !buff) battle.addBuff(ally, { key: AURA, source, visible: true, mods: { aspd } });
          else if (source) buff.source = source;
          else if (buff) battle.removeBuff(ally, buff);
        }
        // The timer follows units that move without redeploying. It exists only during a skill.
        if (active && !state.timer) state.timer = battle.every(SYNC, state.sync);
        else if (!active && state.timer) {
          state.timer.cancel();
          state.timer = null;
        }
      };

      // Extra casts count for both the talent and the trait [ASSUMED].
      battle.on('skillStart', ({ unit: caster }) => {
        if (caster?.kind !== 'op' || caster.side !== 'ally') return;
        for (const unit of state.hanyas) {
          if (caster === unit || !present(unit) || !adjacent(caster, unit)) continue;
          if (unit.skill?.active) unit.skill.extend(talentExtend);
          else kit.giveSp(unit, talentEnergy, 'talent');
          if (inFront(battle, unit) === caster) {
            const { gain, cap } = unit.mem.hanya;
            battle.traitLayers(unit, { id: ID, gain, cap });
          }
        }
      });
      battle.on('deploy', ({ unit }) => unit.side === 'ally' && state.timer && state.sync());
      battle.on('death', ({ unit }) => unit.side === 'ally' && state.timer && state.sync());
      return state;
    }

    function stopPulse(unit) {
      unit.mem.hanya.pulse?.cancel();
      unit.mem.hanya.pulse = null;
    }

    return {
      skill: {
        kind: 'duration',
        // [ASSUMED] Starts when an enemy is in her range, like the other timed skills.
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 10),
        onStart({ battle, unit }) {
          stateOf(battle).sync();
          stopPulse(unit);
          // Units whose own timed skill runs take no energy, herself included.
          const pulse = () => {
            if (!performing(unit)) return;
            for (const ally of battle.alliesInGrid(unit)) kit.giveSp(ally, energy, 'skill');
          };
          unit.mem.hanya.pulse = battle.every(interval, pulse, { owner: unit });
        },
        onEnd({ battle, unit }) {
          stopPulse(unit);
          stateOf(battle).sync();
        },
      },
      install(battle, unit) {
        // Kept per copy: the shared listeners belong to whichever form was installed first.
        unit.mem.hanya = { gain, cap, pulse: null };
        stateOf(battle).hanyas.add(unit);
        // [ASSUMED] The first entry of her own equipment, shared once with whoever stands in front at the start. It is
        // given before the first deployment, so effects that happen on deployment count too, but only once every unit is
        // set up: an item that changes the skill needs the skill to exist, whatever the order of the lineup.
        const item = unit.items?.[0];
        if (!item || unit.commandReserveFor != null) return;
        battle.on('beforeInitialDeploy', () => {
          const [row, col] = dir.offsetTile(unit.homeR, unit.homeC, 0, 1, unit.dir);
          const ally = battle.allyUnits.find(
            (a) => a.kind === 'op' && a.homeR === row && a.homeC === col && a.commandReserveFor == null,
          );
          if (ally) battle.shareItem(ally, item);
        });
      },
    };
  });
}
