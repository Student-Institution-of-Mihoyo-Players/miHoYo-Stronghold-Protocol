import { constants, kit } from 'sp:sdk@1';

function inRange(battle, unit, enemy) {
  if (unit.rangeKeySet?.has(Math.round(enemy.y) * constants.COLS + Math.round(enemy.x))) return true;
  return battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).includes(enemy);
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_rappa_one', (bb) => {
    const breakSp = kit.num(bb?.break_sp, 3);
    const breakBonus = kit.num(bb?.break_bonus, 0.1);

    function reset(unit) {
      // sp: energy owed at the end of the skill. next: Breaks since the last cast. now: Breaks this cast spends.
      unit.mem.rappa = { sp: 0, next: 0, now: 0 };
    }
    const boost = (unit) => 1 + breakBonus * unit.mem.rappa.now;

    return {
      trait: {
        // [ASSUMED] Enemies hit by the splash take the full 5 as well. The skill has its own reduction.
        onEachHit(battle, unit, victim, hit) {
          if (!hit?.isSkill && victim?.side === 'enemy')
            battle.reduceToughness(unit, victim, kit.num(bb?.basic_toughness, 5));
        },
      },
      skill: {
        kind: 'ammo',
        trigger: 'DEFAULT',
        ammo: Math.max(1, Math.round(kit.num(bb?.ammo, 3))),
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 10),
        targeting: { allInRange: true },
        attack: {
          atkScale: kit.num(bb?.atk_scale, 0.5),
          splashRadius: 0,
          dmgMul: (_battle, unit) => boost(unit),
          onEachHit({ battle, unit, target }) {
            if (target?.side !== 'enemy') return;
            battle.reduceToughness(unit, target, kit.num(bb?.skill_toughness, 50) * boost(unit), {
              superBreak: kit.num(bb?.super_break, 0.5),
            });
            if (target.alive) battle.applyStatus(target, 'palsy', { source: unit, value: kit.num(bb?.palsy, 1) });
          },
        },
        onStart({ unit }) {
          const state = unit.mem.rappa;
          state.now = state.next;
          state.next = 0;
        },
        onEnd({ unit, reason }) {
          const state = unit.mem.rappa;
          const owed = state.sp;
          state.sp = 0;
          state.now = 0;
          if (owed > 0 && reason !== 'death' && unit.alive && unit.deployed) kit.giveSp(unit, owed, 'talent');
        },
      },
      install(battle, unit) {
        reset(unit);
        battle.on('deploy', (ctx) => ctx.unit === unit && reset(unit), { owner: unit });
        // A Break by anyone counts.
        battle.on(
          'hsr:toughnessReduced',
          ({ target, broke }) => {
            if (!broke || !unit.alive || !unit.deployed || !inRange(battle, unit, target)) return;
            const state = unit.mem.rappa;
            state.next++;
            if (unit.skill.active) state.sp += breakSp;
            else kit.giveSp(unit, breakSp, 'talent');
          },
          { owner: unit },
        );
      },
    };
  });
}
