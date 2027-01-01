export default function setup(sp) {
  sp.kits.register('char_x_hsr_pearl_one', () => ({
    install(battle, unit) {
      const pool = { id: 'resistance', count: 0, max: Number.MAX_SAFE_INTEGER };
      (unit.mem.traitStacks ??= []).push(pool);
      function setPool(value) {
        unit.mem.resistance = value;
        pool.count = Math.floor(value);
      }
      setPool(0);
      const opts = { owner: unit };
      const own = (ally) => ally?.kind === 'op' && ally.ownerId === unit.ownerId;
      function gain(amount) {
        if (unit.alive && unit.deployed && amount > 0) setPool(unit.mem.resistance + 20 * amount);
      }
      battle.on(
        'hsr:punchlineLoss',
        ({ ownerId, amount }) => {
          if (ownerId === unit.ownerId) gain(amount);
        },
        opts,
      );
      battle.on(
        'spLoss',
        // The SP a cast spends is counted at `skillStart`.
        ({ unit: ally, amount, reason }) => {
          if (reason !== 'cast' && own(ally)) gain(amount);
        },
        opts,
      );
      battle.on(
        'skillStart',
        ({ unit: ally, skill }) => {
          if (own(ally)) gain(skill.spSpent);
        },
        opts,
      );
      const protectedTargets = new Set(battle.allyUnits.filter(own));
      battle.on(
        'deploy',
        ({ unit: ally }) => {
          if (own(ally)) protectedTargets.add(ally);
        },
        opts,
      );
      // Scope damage hooks before guarded plugin callbacks, especially during long fights.
      const protectionOpts = { owner: unit, targetSet: protectedTargets };
      const protects = (target) => unit.alive && unit.deployed && own(target) && unit.mem.resistance > 0;
      battle.on(
        'damageApplying',
        (ctx) => {
          // Leave native ordered injury untouched unless a live Resistance pool can protect this target.
          if (protects(ctx.target) && ctx.amount > 0) ctx.deferValueShields = true;
        },
        protectionOpts,
      );
      battle.on(
        'damageBeforeValueShields',
        (ctx) => {
          if (!protects(ctx.target) || !(ctx.amount > 0)) return;
          // Multiple Pearls share the same 60% limit on this hit.
          ctx.pearlBudget ??= ctx.amount * 0.6;
          const absorbed = Math.min(ctx.pearlBudget, unit.mem.resistance);
          setPool(unit.mem.resistance - absorbed);
          ctx.pearlBudget -= absorbed;
          ctx.amount -= absorbed;
        },
        protectionOpts,
      );
    },
    skill: {
      kind: 'duration',
      trigger: 'SP_FULL',
      endCooldown: 6,
      mods: { defPct: 0.3 },
      flags: { unlimitedBlock: true },
      onStart({ battle, unit }) {
        battle.heal({ source: unit, target: unit, amount: unit.s.maxHp * 0.3 });
      },
    },
  }));
}
