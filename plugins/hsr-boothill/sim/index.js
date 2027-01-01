function inspire(battle, unit) {
  for (const ally of battle.unitsInGrid(unit, null, { side: 'ally' }))
    ally.mem.boothillStacks = Math.min(5, (ally.mem.boothillStacks ?? 0) + 1);
}
export default function setup(sp) {
  sp.kits.register('char_x_hsr_boothill_one', (_, chess) => ({
    install(battle, unit) {
      const opts = { owner: unit };
      const finish = (target) => {
        if (!target || unit.mem.duel !== target || !unit.skill.active) return;
        if (!unit.mem.duelReward) {
          const bonds = battle.getPlayer(unit.ownerId)?.bonds;
          for (const id of unit.def.bonds ?? unit.def.raw?.bonds ?? []) {
            if (
              bonds?.[id]?.active &&
              battle.addLayers(unit.ownerId, id, chess?.isGolden ? 2 : 1, 'plugin:hsr-boothill', { source: unit }) > 0
            )
              unit.mem.duelReward = true;
          }
        }
        unit.skill.end('duelWon');
        unit.skill.gainSp(15, 'plugin:hsr-boothill');
      };
      battle.on(
        'death',
        ({ unit: victim, reason }) => {
          if (reason === 'killed') finish(victim);
        },
        opts,
      );
      battle.on('hsr:toughnessBroken', ({ target }) => finish(target), opts);
      battle.on(
        'beforeAttack',
        (ctx) => {
          const target = unit.mem.duel;
          if (
            ctx.attacker === unit &&
            target &&
            battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).includes(target)
          )
            ctx.targets = [target];
        },
        opts,
      );
      battle.on(
        'damageOutput',
        (ctx) => {
          if (ctx.source === unit && ctx.target === unit.mem.duel) ctx.amount *= 1.5;
        },
        opts,
      );
      battle.on('hsr:beforeToughness', (ctx) => {
        // Stacks stay on their recipients and are applied once even with multiple Boothills.
        if (ctx.boothillApplied || !ctx.source?.mem?.boothillStacks) return;
        ctx.boothillApplied = true;
        ctx.effect += 10 * ctx.source.mem.boothillStacks;
      });
    },
    trait: {
      onEachHit(battle, unit, target, hit) {
        if (hit.kind === 'main' && hit.dealt > 0)
          battle.reduceToughness(unit, target, unit.mem.duel === target ? 15 : 10);
      },
    },
    skill: {
      kind: 'duration',
      trigger: 'SINGLE_ENEMY',
      allyTargets: false,
      endCooldown: 12,
      onStart({ battle, unit, target }) {
        unit.mem.duel = target;
        inspire(battle, unit);
      },
      onEnd({ battle, unit }) {
        unit.mem.duel = null;
        inspire(battle, unit);
      },
    },
  }));
}
