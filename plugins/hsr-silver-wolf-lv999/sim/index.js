import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_silver_wolf_lv999_one';
const CHECK = 0.2;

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
        onStart({ battle, unit }) {
          // Only Punchline gained from here on counts towards extra time.
          unit.mem.silverWolf.punchline = 0;
          unit.mem.silverWolf.seen = battle.elation?.teams.get(unit.ownerId)?.gained ?? 0;
        },
      },
      install(battle, unit) {
        const state = { punchline: 0, seen: 0 };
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
        battle.on(
          'deploy',
          (ctx) => {
            if (ctx.unit === unit) state.seen = team()?.gained ?? 0;
          },
          { owner: unit },
        );
        battle.every(
          CHECK,
          () => {
            const pool = team();
            if (!pool) return;
            // The running total, not the pool: Aha Instant empties the pool, and that must not hide a gain.
            const amount = pool.gained - state.seen;
            state.seen = pool.gained;
            if (!(amount > 0) || !unit.alive || !unit.deployed) return;
            if (!unit.skill.active) {
              // Energy from this talent generates no Punchline.
              const mul = unit.punchlineMul ?? 1;
              unit.punchlineMul = 0;
              kit.giveSp(unit, amount, 'talent');
              unit.punchlineMul = mul;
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
