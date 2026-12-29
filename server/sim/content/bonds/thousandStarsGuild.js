import { bondTier, directMods, isElite, isMember } from '../support/index.js';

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

export function install(battle) {
  const bb = battle.data.rawBond?.(ID)?.bb ?? battle.data.raw?.bonds?.[ID]?.bb;
  if (!bb) return;

  // The starting roster already includes command reserves. Count them now,
  // but grant the bonus only when each Elite deploys (including redeploys).
  const bonuses = new Map();
  for (const { playerId, units } of battle.players) {
    if (bondTier(battle, playerId, ID) < 2) continue;
    const elites = units.filter((u) => u.kind === 'op' && isElite(u));
    // [ASSUMED] The plugin's base rate is provisionally 5% per Elite.
    const base = bb.bonus_per_elite * elites.length;
    for (const unit of elites) bonuses.set(unit, isMember(battle, unit, ID) ? base * bb.member_multiplier : base);
  }
  if (!bonuses.size) return;
  battle.on('deploy', ({ unit, move }) => {
    const ratio = bonuses.get(unit);
    if (move || !ratio) return;
    battle.addBuff(unit, { key: ID, mods: directMods({ atk: ratio, hp: ratio }), refresh: 'replace' });
  });
}
