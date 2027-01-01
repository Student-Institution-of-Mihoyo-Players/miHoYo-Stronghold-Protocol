export default function setup(sp) {
  function reward(ctx, ev) {
    if (ev.kind !== 'chess') return;
    const piece = ctx.chessRecord(ev.piece.id);
    if (piece?.charId !== 'char_x_hsr_topaz_one') return;
    ctx.addFunds(2);
    for (const bond of piece.bonds) ctx.addLayers(bond, 4, { requireActive: false });
  }
  sp.meta.register('global:hsr_topaz_promotion', { onMerge: reward, onPromote: reward });
}
