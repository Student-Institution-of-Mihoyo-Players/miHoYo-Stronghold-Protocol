import { kit } from 'sp:sdk@1';

const COUNTER = 'hsr_jiaoqiu_layers:';

export default function setup(sp) {
  const handler = {
    onPrepStart(ctx) {
      const { bb, piece } = ctx.source;
      const holders = ctx.board().filter((p) => p.kind === 'chess' && p.items?.length > 0).length;
      const want = holders * kit.num(bb.layer, 2);
      if (!(want > 0)) return false;
      // Fix the list first: a layer reward must not add a bond to this trigger.
      const active = ctx.pieceBonds(piece.uid).filter((id) => ctx.bondActive(id));
      let added = 0;
      for (const id of active) {
        const gain = Math.min(want, kit.num(bb.max, 6) - ctx.pieceCounter(piece.uid, COUNTER + id));
        if (!(gain > 0)) continue;
        ctx.incPieceCounter(piece.uid, COUNTER + id, gain);
        added += ctx.addLayers(id, gain, { requireActive: true });
      }
      return added > 0;
    },
  };
  sp.meta.register('garrison:garrison_x_hsr_jiaoqiu_equipment', handler);
  sp.meta.register('garrison:garrison_x_hsr_jiaoqiu_equipment_elite', handler);
}
