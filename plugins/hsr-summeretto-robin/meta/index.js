import { kit } from 'sp:sdk@1';

const REFRESHES = 'hsr_summeretto_robin_refreshes';

export default function setup(sp) {
  // The rule of the official 拉普兰德 trait: each copy counts the manual refreshes it saw this round, on the board or the
  // bench. A trait set off by another effect (`trigger`) is no refresh.
  const handler = {
    onRefresh(ctx, ev) {
      if (ev?.trigger) return;
      const { bb, piece } = ctx.source;
      if (!piece || !Number.isInteger(piece.uid) || piece.uid <= 0) return;
      if (ctx.incPieceCounter(piece.uid, REFRESHES) !== kit.num(bb.refresh_cnt, 1)) return;
      let best = null;
      for (const id of ctx.gd.bondIds)
        if (ctx.bondActive(id) && (best == null || ctx.layers(id) > ctx.layers(best))) best = id;
      if (best) ctx.addLayers(best, kit.num(bb.layer, 2), { requireActive: true });
    },
  };
  sp.meta.register('garrison:garrison_x_hsr_summeretto_robin_refresh', handler);
  sp.meta.register('garrison:garrison_x_hsr_summeretto_robin_refresh_elite', handler);
}
