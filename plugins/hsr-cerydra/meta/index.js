export default function setup(sp) {
  for (const [suffix, count] of [
    ['', 1],
    ['_elite', 2],
  ])
    sp.meta.register('garrison:garrison_x_hsr_cerydra_trait' + suffix, {
      onPrepEnd(ctx) {
        const piece = ctx.chessRecord(ctx.source.piece.id);
        for (const id of piece.bonds) ctx.addLayers(id, count, { requireActive: true });
      },
    });
}
