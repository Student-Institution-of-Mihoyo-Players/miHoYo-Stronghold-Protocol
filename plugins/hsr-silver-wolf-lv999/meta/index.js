const CHAR_ID = 'char_x_hsr_silver_wolf_lv999_one';

export default function setup(sp) {
  // Promotion already queues one character choice. She adds a second one of the same kind.
  sp.meta.register('global:hsr_silver_wolf_lv999_promotion', {
    onMerge(ctx, ev) {
      if (ev?.kind === 'chess' && ctx.chessRecord(ev.piece?.id)?.charId === CHAR_ID)
        ctx.offerChess(null, { source: 'merge', label: '银狼LV.999' });
    },
  });
}
