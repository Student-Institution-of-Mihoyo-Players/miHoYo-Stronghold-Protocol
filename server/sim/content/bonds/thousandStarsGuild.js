import { bondTier, directMods, isElite, isMember, playerOps } from '../support/index.js';

const ID = 'bond_x_currency_protocol_ten_thousand_stars';

export function registerMeta(registry) {
  registry.bond(ID, {
    onRefresh(ctx, ev) {
      const bond = ctx.bond(ID);
      if (ev.trigger || !bond?.active) return;
      // [ASSUMED] Every successful manual refresh rolls once, including free ones.
      const bb = ctx.gd.bond(ID).bb;
      const chance = Math.min(1, bb.base_prob + bb.prob_per_stack * bond.layers);
      if (ctx.rng() < chance) ctx.grantFreeRefresh(1);
    },
  });
}

const eligible = (u) => u.kind === 'op' && u.commandReserveFor == null && isElite(u);

export function install(battle) {
  const bb = battle.data.rawBond?.(ID)?.bb ?? battle.data.raw?.bonds?.[ID]?.bb;
  if (!bb || !battle.players.some((p) => bondTier(battle, p.playerId, ID) >= 2)) return;

  // [ASSUMED] Pending final design confirmation: (1) recalculate dynamically on
  // living deployed Elites per owner (deploy/death/withdrawal/redeploy) rather
  // than locking to the initial lineup, (2) exclude Elite command reserves even
  // after they enter combat, and (3) use the provisional 5% base bonus per
  // Elite from the plugin. Replacing the buff preserves current HP ratio.
  const refresh = ({ unit, move }) => {
    if (move || !eligible(unit) || bondTier(battle, unit.ownerId, ID) < 2) return;
    const elites = playerOps(battle, unit.ownerId, { fieldOnly: true }).filter(eligible);
    const base = bb.bonus_per_elite * elites.length;
    for (const target of elites) {
      const ratio = isMember(battle, target, ID) ? base * bb.member_multiplier : base;
      battle.addBuff(target, { key: ID, mods: directMods({ atk: ratio, hp: ratio }), refresh: 'replace' });
    }
  };
  battle.on('deploy', refresh);
  battle.on('death', refresh);
}
