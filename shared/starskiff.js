export const FLEET = 'bond_x_currency_roster_test_xianzhou_fleet';
export const DOCK = { row: 8, col: 2 }; // Immediately below objective (9,2), outside deployment.
export const capacity = (b) => (b?.active && b.count >= 3 ? (b.count >= 5 ? 4 : 3) : 0);
// [ASSUMED] Temporary balance values, in simulation seconds.
export const BASE_ATK = 500;
export const INTERVAL = 5;
export const LOCK_TIME = 0.5;
export const fleetAttack = (n) => 0.2 + 0.03 * n;
export const laserDamage = (atk, layers) => atk * (2 + 0.02 * Math.max(0, layers));
