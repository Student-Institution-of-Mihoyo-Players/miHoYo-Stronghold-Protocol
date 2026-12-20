// Range keys use the shared 21-column battlefield stride.
const columns = 21;

export default function setup(sp) {
  // A walking enemy retains its spawn tileR/tileC. Use the current board coordinates.
  const tileOf = (target) => {
    const row = sp.math.roundHalfEven(target.y);
    const col = sp.math.roundHalfEven(target.x);
    return col < 0 || col >= columns ? -1 : row * columns + col;
  };
  sp.kits.register('char_x_hsr_natasha_one', () => {
    let stacks = 0;
    return {
      trait: {
        healScale: 0.5,
        beforeAttack(battle, unit, ctx) {
          if (ctx.isSkill || !ctx.profile.heal) return;
          ctx.profile.healScale = (5 + stacks) / 10;
          stacks = 0;
        },
      },
      skill: {
        kind: 'instant',
        // Offensive skill on a healer: injured allies must only trigger basic heals.
        trigger: 'SEARCH',
        heal: false,
        allyTargets: false,
        endCooldown: 10,
        onStart({ battle, unit }) {
          // Recheck the live range on landing because enemies may move during the drop.
          const inRange = (target) => target.alive && target.deployed && unit.rangeKeySet.has(tileOf(target));
          const rain = (at) => battle.fx('plugin', { x: at.x, y: at.y, skill: 'plugin:hsr-natasha:candy' });
          battle.after(1.03, () => {
            const tiles = new Set();
            for (const target of battle.enemies) {
              if (!inRange(target)) continue;
              const tile = tileOf(target);
              if (tiles.has(tile)) continue;
              tiles.add(tile);
              rain(target);
            }
            if (!tiles.size) rain(unit);
          });
          battle.after(1.4, () => {
            for (const target of battle.enemies) {
              if (!inRange(target)) continue;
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
          if (unit.rangeKeySet.has(tileOf(target))) stacks++;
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
