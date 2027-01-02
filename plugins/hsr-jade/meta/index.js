const key = 'jade:first';
export default function setup(sp) {
  sp.meta.register('global:hsr_jade_shop', {
    onPrepStart(ctx) {
      let layers = 0;
      for (const piece of ctx.board()) {
        if (piece.kind === 'chess' && ctx.chessRecord(piece.id)?.charId === 'char_x_hsr_jade_one')
          layers = Math.max(layers, piece.golden ? 10 : 5);
      }
      ctx.setCounter(key, layers);
    },
    onPrice(ctx, ev) {
      if (ev.kind === 'chess' && ctx.counter(key) > 0) ctx.setPrice(0);
    },
    onBuy(ctx, ev) {
      const n = ctx.counter(key);
      if (!n || ev.kind !== 'chess') return;
      ctx.setCounter(key, 0);
      for (const id of ['chess_x_hsr_jade_one_a', ev.slot.id]) {
        for (const bond of ctx.chessRecord(id)?.bonds ?? []) if (ctx.bondActive(bond)) ctx.addLayers(bond, n);
      }
    },
  });
}
