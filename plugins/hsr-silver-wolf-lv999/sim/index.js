import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_silver_wolf_lv999_one';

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
          unit.mem.silverWolf.punchline = 0;
        },
      },
      install(battle, unit) {
        const state = { punchline: 0, ahaUntil: 0 };
        unit.mem.silverWolf = state;
        // Her hits during the skill are Elation DMG. [ASSUMED] Tagged physical damage until the Elation formula exists.
        battle.on(
          'hit',
          ({ source, dmg }) => {
            if (source !== unit || !unit.skill.active || !dmg.isAttack) return;
            if (!dmg.tags.includes('elation')) dmg.tags = [...dmg.tags, 'elation'];
            if (battle.time < state.ahaUntil) dmg.amount *= ahaScale / scale;
          },
          { owner: unit },
        );
        battle.on(
          'hsr:ahaMoment',
          ({ ownerId, duration = 10 }) => {
            if (ownerId === unit.ownerId) state.ahaUntil = battle.time + duration;
          },
          { owner: unit },
        );
        battle.on(
          'hsr:punchline',
          ({ ownerId, amount }) => {
            if (ownerId !== unit.ownerId || !(amount > 0) || !unit.alive || !unit.deployed) return;
            if (!unit.skill.active) {
              kit.giveSp(unit, amount, 'talent');
              return;
            }
            state.punchline += amount;
            while (state.punchline + 1e-9 >= step) {
              state.punchline -= step;
              unit.skill.extend(kit.num(bb?.extend, 1));
              battle.forceAttack(unit);
            }
          },
          { owner: unit },
        );
      },
    };
  });
}
