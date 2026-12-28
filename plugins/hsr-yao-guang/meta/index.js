const CHAR_ID = 'char_x_hsr_yao_guang_one';

export default function setup(sp) {
  // Not every season's data has a free-refresh garrison key, so the garrison record carries the count
  // and this hook grants it: on the board, and for the elite form on the bench too.
  sp.meta.register('global:hsr_yao_guang_refresh', {
    onPrepStart(ctx) {
      const grant = (piece, bench) => {
        const rec = piece?.kind === 'chess' ? ctx.chessRecord(piece.id) : null;
        if (rec?.charId === CHAR_ID && (!bench || rec.isGolden))
          ctx.grantFreeRefresh(ctx.gd.garrison(rec.garrisonIds[0])?.bb?.count ?? 2);
      };
      for (const piece of ctx.board()) grant(piece, false);
      for (const piece of ctx.hand()) grant(piece, true);
    },
  });
}
