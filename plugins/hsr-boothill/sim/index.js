const recipientsByBattle = new WeakMap();
function inspire(battle, unit) {
  let recipients = recipientsByBattle.get(battle);
  if (!recipients) {
    recipients = new Set();
    recipientsByBattle.set(battle, recipients);
    // Register only after a successful cast, not during kit installation.
    // The single battle-owned listener outlives Boothill and applies each recipient's own stacks once.
    battle.on(
      'hsr:beforeToughness',
      (ctx) => {
        ctx.effect += 10 * (ctx.source.mem.boothillStacks ?? 0);
      },
      { sourceSet: recipients },
    );
  }
  for (const ally of battle.unitsInGrid(unit, null, { side: 'ally' })) {
    ally.mem.boothillStacks = Math.min(5, (ally.mem.boothillStacks ?? 0) + 1);
    recipients.add(ally);
  }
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
