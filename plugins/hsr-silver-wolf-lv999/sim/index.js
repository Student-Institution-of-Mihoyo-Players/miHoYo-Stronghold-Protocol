import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_silver_wolf_lv999_one';
const ENERGY_INTERVAL = 0.2;

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const scale = kit.num(bb?.atk_scale, 0.4);
    const ahaScale = kit.num(bb?.aha_atk_scale, 1);
    const step = Math.max(1, kit.num(bb?.punchline_step, 10));

    return {
      skill: {
        kind: 'duration',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 9),
        mods: { batPct: kit.num(bb?.base_attack_time, -0.4) },
        attack: { atkScale: scale },
        onStart({ unit }) {
          // Only Punchline gained from here on counts towards extra time.
          unit.mem.silverWolf.punchline = 0;
        },
      },
      install(battle, unit) {
        const state = { punchline: 0, energy: 0 };
        const team = () => battle.elation?.teams.get(unit.ownerId);
        unit.mem.silverWolf = state;
        // Her hits during the skill are Elation DMG with their own multiplier. ATK only counts outside the skill.
        battle.on(
          'hit',
          ({ source, dmg }) => {
            if (source !== unit || !unit.skill.active || !dmg.isAttack) return;
            if (!dmg.tags.includes('elation')) dmg.tags = [...dmg.tags, 'elation'];
            dmg.elationScale = team()?.until > battle.time ? ahaScale : scale;
          },
          { owner: unit },
        );
        // The skill state at the moment of the gain decides what it does, so a gain just before the skill ends extends it.
        battle.on(
          'hsr:punchlineGain',
          ({ ownerId, amount }) => {
            if (ownerId !== unit.ownerId || !unit.alive || !unit.deployed) return;
            if (!unit.skill.active) {
              state.energy += amount;
              return;
            }
            state.punchline += amount;
            while (state.punchline + 1e-9 >= step) {
              state.punchline -= step;
              unit.skill.extend(kit.num(bb?.extend, 1));
              // A gain can come from inside another hit: attack once that has settled.
              battle.after(0, () => unit.skill.active && battle.forceAttack(unit), { owner: unit });
            }
          },
          { owner: unit },
        );
        // Natural recovery gains Punchline every tick. Pay the Energy in small sums, not one number per tick.
        battle.every(
          ENERGY_INTERVAL,
          () => {
            const amount = state.energy;
            state.energy = 0;
            if (!(amount > 0) || !unit.alive || !unit.deployed) return;
            // Energy from this talent generates no Punchline.
            const mul = unit.punchlineMul ?? 1;
            unit.punchlineMul = 0;
            kit.giveSp(unit, amount, 'talent');
            unit.punchlineMul = mul;
          },
          { owner: unit },
        );
      },
    };
  });
}
