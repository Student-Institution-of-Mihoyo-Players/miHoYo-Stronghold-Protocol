// 代替承受: a unit takes part of the damage an ally was about to lose, as True DMG credited to the same source.
import { reserveTransfer } from '../../attack.js';

const TAG = 'hsr:takeOver';

/**
 * Call it from an `hpDamage` handler, so the victim's own mitigation and shields have already acted. Several takers act
 * in call order, each on what the previous ones left. True DMG is never shared, so a share cannot be passed on again.
 * Returns the amount taken over (0 when nothing was).
 */
export function takeOver(battle, ctx, unit, ratio) {
  const victim = ctx?.target;
  if (!victim || victim === unit || !unit?.alive || !unit.deployed || !(ctx.amount > 0) || !(ratio > 0)) return 0;
  if (ctx.dmg.type === 'true' || ctx.dmg.type === 'element') return 0;
  // Reservations are stated against the amount before the first one. Convert so that the ratios multiply.
  const base = ctx.transfers?.base ?? ctx.amount;
  const share = (ctx.amount * Math.min(1, ratio)) / base;
  return reserveTransfer(ctx, share, `${TAG}:${unit.id}`, (amount) => {
    if (!unit.alive || !unit.deployed) return;
    battle.dealDamage({
      source: null,
      credit: ctx.credit ?? ctx.source,
      target: unit,
      amount,
      type: 'true',
      fixedTrue: true, // the taker's own shields and modifiers do not act; lethal prevention does
      tags: [TAG],
    });
  });
}

export function installTakeOver(battle) {
  // Plugin kits cannot import this module.
  battle.takeOver = (ctx, unit, ratio) => takeOver(battle, ctx, unit, ratio);
}
