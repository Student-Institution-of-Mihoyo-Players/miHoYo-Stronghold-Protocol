import { targeting } from 'sp:sdk@1';

// Gift of Rebirth reaches five tiles further than the basic attack.
const SKILL_GRID = [
  [0, 0],
  ...[-1, 0, 1].map((col) => [-2, col]),
  ...[-2, -1, 0, 1, 2].map((col) => [-1, col]),
  ...[-2, -1, 1, 2].map((col) => [0, col]),
  ...[-2, -1, 0, 1, 2].map((col) => [1, col]),
  ...[-1, 0, 1].map((col) => [2, col]),
];

export default function setup(sp) {
  const targets = (battle, unit) => battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true });
  const skillTargets = (battle, unit) =>
    battle.enemiesInKeys(
      targeting.absoluteRangeKeys(SKILL_GRID, unit.tileR, unit.tileC, unit.dir, unit.s.rangeExtend),
      unit,
      { canHitFly: true },
    );
  sp.kits.register('char_x_hsr_natasha_one', () => {
    let stacks = 0;
    return {
      trait: {
        beforeAttack(battle, unit, ctx) {
          if (ctx.isSkill || !ctx.profile.heal) return;
          ctx.profile.healScale = unit.def.basicCombat.healScale * (1 + stacks * 0.2);
          stacks = 0;
        },
      },
      skill: {
        kind: 'instant',
        // Offensive skill on a healer: injured allies must only trigger basic heals.
        trigger: 'SEARCH',
        searchTrigger: ({ battle, unit }) => skillTargets(battle, unit).length > 0,
        heal: false,
        allyTargets: false,
        endCooldown: 10,
        onStart({ battle, unit }) {
          const seq = unit.deploySeq;
          const current = () => unit.alive && unit.deployed && unit.deploySeq === seq;
          const rain = (at) => battle.fx('plugin', { x: at.x, y: at.y, skill: 'plugin:hsr-natasha:candy' });
          battle.after(1.03, () => {
            const tiles = new Set();
            if (!current()) return;
            for (const target of skillTargets(battle, unit)) {
              const tile = sp.math.roundHalfEven(target.y) + ':' + sp.math.roundHalfEven(target.x);
              if (tiles.has(tile)) continue;
              tiles.add(tile);
              rain(target);
            }
            if (!tiles.size) rain(unit);
          });
          battle.after(1.4, () => {
            if (!current()) return;
            for (const target of skillTargets(battle, unit)) {
              battle.applyDot(target, {
                source: unit,
                key: 'plugin:hsr-natasha:gift',
                type: 'arts',
                atkRatio: 1,
                ticks: 5,
              });
            }
          });
        },
      },
      install(battle, unit) {
        // Use the live healing query, including range modifiers and unhealable summons.
        // Refresh the stance for spectators joining mid-battle without emitting every tick.
        let aiming = false;
        let refreshAt = 0;
        battle.on('tick', () => {
          if (!unit.alive || !unit.deployed || unit.hidden) {
            aiming = false;
            return;
          }
          const needed = battle.injuredAlliesInKeys(unit.rangeKeys, unit).some((a) => !a.s.flags.healFree);
          if (needed === aiming && (!needed || battle.time < refreshAt)) return;
          aiming = needed;
          refreshAt = battle.time + 1;
          battle.fx('plugin', { id: unit.id, aimRange: aiming });
        });
        battle.on('damaged', ({ target, dmg, amount }) => {
          if (!unit.alive || !unit.deployed || target.side !== 'enemy' || !(amount > 0) || !dmg?.tags?.includes('dot'))
            return;
          if (targets(battle, unit).includes(target)) stacks++;
        });
        battle.on('deploy', ({ unit: deployed }) => {
          if (deployed === unit) {
            stacks = 0;
            aiming = false;
          }
        });
      },
    };
  });
}
