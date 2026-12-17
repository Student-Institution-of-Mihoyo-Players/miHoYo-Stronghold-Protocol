import { GEO } from './constants.js';

export const TRAILBLAZE_SILVER_RAIL_BOND = 'bond_x_currency_protocol_express_rail';
export const SPACE_ANCHOR_DEFAULT = Object.freeze({ row: 10, col: 6, dir: 'RIGHT' });
export const TRAIN_TILES_PER_SECOND = 5.5;
export const trainInterval = (layers) => 25 / (1 + 0.002 * Math.max(0, layers));
// Each vehicle's leading edge is one step behind the previous one. The couplers overlap slightly.
export const TRAIN_CAR_WIDTH = 10;
export const TRAIN_CAR_STEP = TRAIN_CAR_WIDTH * 0.97;
export const trainLength = (count) => TRAIN_CAR_WIDTH + TRAIN_CAR_STEP * (count - 1);

/** The marker chooses a whole row or column; its position along that lane does not affect the train's entry point. */
export function spaceAnchorLane(anchor) {
  if (!anchor) return null;
  const { row, col, dir } = anchor;
  if (
    !Number.isInteger(row) ||
    row < GEO.FIELD.r0 ||
    row > GEO.FIELD.r1 ||
    !Number.isInteger(col) ||
    col < GEO.FIELD.c0 ||
    col > GEO.FIELD.c1 ||
    !['UP', 'RIGHT', 'DOWN', 'LEFT'].includes(dir)
  )
    return null;
  return dir === 'LEFT' || dir === 'RIGHT' ? { axis: 'row', index: row, dir } : { axis: 'col', index: col, dir };
}
