import { kit } from 'sp:sdk@1';

const TOKEN = 'token_x_hsr_lingsha_fuyuan';

export default function setup(sp) {
  sp.kits.register('char_x_hsr_lingsha_one', (bb) => {
    const healScale = kit.num(bb?.heal_scale, 0.5);
    const maxStack = kit.num(bb?.max_stack, 10);
    const tokenToughness = kit.num(bb?.token_toughness, 10);

    const enemies = (battle, unit) => kit.enemiesInGrid(battle, unit, null);
    const isFuyuan = (unit, u) => u?.kind === 'token' && u.defId === TOKEN && u.ownerUnit === unit;

    /** The Talent's recovery effect: every ally in range, summons included. */
    function mist(battle, unit) {
      for (const ally of kit.alliesInGridOf(battle, unit)) battle.heal(unit, ally, unit.s.atk * healScale);
    }

    return {
      skill: {
        kind: 'instant',
        // An offensive skill on a healer: only enemies in range trigger it, never injured allies.
        trigger: { rule: 'SEARCH', rangeOnly: true, canHitFly: true },
        heal: false,
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 4),
        onStart({ battle, unit }) {
          const { fallen } = unit.mem.lingsha;
          if (fallen && battle.spawnToken(unit, TOKEN, fallen.row, fallen.col, { dir: fallen.dir }))
            unit.mem.lingsha.fallen = null;
          for (const target of enemies(battle, unit)) {
            if (!target.alive) continue;
            battle.dealDamage({
              source: unit,
              target,
              type: 'arts',
              amount: unit.s.atk * kit.num(bb?.atk_scale, 1),
              isSkill: true,
              tags: ['skill', 'plugin:hsr-lingsha'],
            });
            battle.reduceToughness(unit, target, kit.num(bb?.toughness, 50));
          }
          // This heal neither needs nor removes stacks.
          mist(battle, unit);
        },
      },
      install(battle, unit) {
        const stacks = { id: 'mellow-drunk', count: 0, max: maxStack };
        unit.mem.traitStacks = [stacks];
        const state = { fallen: null }; // where a defeated Fuyuan comes back
        unit.mem.lingsha = state;

        battle.on(
          'hsr:toughnessReduced',
          ({ target }) => {
            if (!unit.alive || !unit.deployed || !enemies(battle, unit).includes(target)) return;
            stacks.count++;
            if (stacks.count < maxStack) return;
            stacks.count = 0;
            mist(battle, unit);
          },
          { owner: unit },
        );
        battle.on(
          'damageApplied',
          ({ source, target }) => {
            if (isFuyuan(unit, source) && target.side === 'enemy')
              battle.reduceToughness(source, target, tokenToughness);
          },
          { owner: unit },
        );
        battle.on(
          'deploy',
          ({ unit: arrived, move }) => {
            if (move) return;
            if (arrived === unit) stacks.count = 0;
            else if (isFuyuan(unit, arrived) && !unit.alive) battle.retreat(arrived, { permanent: true });
          },
          { owner: unit },
        );
        battle.on(
          'death',
          ({ unit: departed, reason }) => {
            if (isFuyuan(unit, departed) && reason === 'killed')
              state.fallen = { row: departed.homeR, col: departed.homeC, dir: departed.dir };
            if (departed !== unit) return;
            stacks.count = 0;
            // [ASSUMED] Fuyuan is placed in prep only, so it does not come back with a redeployed Lingsha.
            for (const ally of [...battle.allyUnits])
              if (isFuyuan(unit, ally) && ally.alive) battle.retreat(ally, { permanent: true });
          },
          { owner: unit },
        );
      },
    };
  });
}
