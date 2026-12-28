// Shared by the personal choice UI, the match's wave builder and the bond.
export const HUNTERS = 'bond_x_currency_protocol_stellaron_hunters';
export const BOUNTY = 'item_x_currency_protocol_bounty';
export const SPECIAL_BOUNTY = 'item_x_currency_protocol_special_bounty';
export const HUNT_REWARDS = Object.freeze([
  'effect_x_currency_protocol_hunt_equip',
  'effect_x_currency_protocol_hunt_atk',
  'effect_x_currency_protocol_hunt_def',
]);

export const isHunterTicket = (id) => id === BOUNTY || id === SPECIAL_BOUNTY;
