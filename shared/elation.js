export const ELATION = 'bond_x_currency_protocol_elation';
export const momentDuration = (layers) => Math.min(30, 14 + 0.01 * layers);
/** One hit at a 100% multiplier. A hit's own multiplier scales the result. */
export const elationDamage = (layers, baseBonus, punchline) =>
  (800 + layers + baseBonus) * (1 + (2 * punchline) / (punchline + 300));
