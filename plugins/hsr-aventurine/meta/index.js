import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_aventurine_one';

export default function setup(sp) {
  // Each deployed Aventurine: the active bond with the most layers gains one per `count` funds spent, up to `max`.
  // Data plugins cannot add garrison effect keys, so the garrison record carries the numbers and this hook runs them.
  sp.meta.register('global:hsr_aventurine_funds', {
    onPrepEnd(ctx) {
      const spent = ctx.roundStats().spent ?? 0;
      for (const piece of ctx.board()) {
        const rec = ctx.chessRecord(piece.id);
        if (rec?.charId !== CHAR_ID) continue;
        const bb = ctx.gd.garrison(rec.garrisonIds[0])?.bb ?? {};
        const gain = Math.min(kit.num(bb.max, 16), Math.floor(spent / Math.max(1, kit.num(bb.count, 2))));
        if (!(gain > 0)) continue;
        let best = null;
        for (const id of ctx.gd.bondIds)
          if (ctx.bondActive(id) && (best == null || ctx.layers(id) > ctx.layers(best))) best = id;
        if (best) ctx.addLayers(best, gain, { requireActive: true });
      }
    },
  });
}
