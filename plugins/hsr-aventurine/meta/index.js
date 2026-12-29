import { kit } from 'sp:sdk@1';

const COUNTER = 'hsr_aventurine_funds';

export default function setup(sp) {
  // The active bond with the most layers gains one per `count` funds spent. All triggers of one copy share `max`
  // for the round, so a repeat by Galactic Voyager stays inside the cap. False tells the caller nothing happened.
  const handler = {
    onPrepEnd(ctx) {
      const { bb, piece } = ctx.source;
      const count = Math.max(1, kit.num(bb.count, 2));
      const room = kit.num(bb.max, 16) - ctx.pieceCounter(piece.uid, COUNTER);
      const gain = Math.min(room, Math.floor((ctx.roundStats().spent ?? 0) / count));
      if (!(gain > 0)) return false;
      let best = null;
      for (const id of ctx.gd.bondIds)
        if (ctx.bondActive(id) && (best == null || ctx.layers(id) > ctx.layers(best))) best = id;
      if (!best) return false;
      ctx.addLayers(best, gain, { requireActive: true });
      ctx.incPieceCounter(piece.uid, COUNTER, gain);
      return true;
    },
  };
  sp.meta.register('garrison:garrison_x_hsr_aventurine_funds', handler);
  sp.meta.register('garrison:garrison_x_hsr_aventurine_funds_elite', handler);
}
