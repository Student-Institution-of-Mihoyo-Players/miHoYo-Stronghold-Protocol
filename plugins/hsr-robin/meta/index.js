import { kit } from 'sp:sdk@1';

export default function setup(sp) {
  // Prep end, from the board or the hand: the active bond with the most layers gains `layer`. On a tie the first
  // bond id wins, as with Aventurine. False tells the caller nothing happened, so Galactic Voyager announces nothing.
  const handler = {
    onPrepEnd(ctx) {
      const gain = kit.num(ctx.source.bb.layer, 2);
      let best = null;
      for (const id of ctx.gd.bondIds)
        if (ctx.bondActive(id) && (best == null || ctx.layers(id) > ctx.layers(best))) best = id;
      if (!best) return false;
      ctx.addLayers(best, gain, { requireActive: true });
      return true;
    },
  };
  sp.meta.register('garrison:garrison_x_hsr_robin_top_bond', handler);
  sp.meta.register('garrison:garrison_x_hsr_robin_top_bond_elite', handler);
}
