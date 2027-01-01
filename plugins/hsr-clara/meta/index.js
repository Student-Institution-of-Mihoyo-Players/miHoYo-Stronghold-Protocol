export default function setup(sp) {
  sp.meta.register('global:hsr_clara_gift', {
    onPrepStart(ctx) {
      const team = ctx.board().filter((p) => p.kind === 'chess');
      const line = team.some((p) => team.filter((q) => q.row === p.row).length >= 3);
      const bonds = Object.keys(ctx.bonds())
        .filter((id) => ctx.bondCount(id) > 0)
        .sort((a, b) => ctx.bondCount(b) - ctx.bondCount(a));
      if (!bonds.length) return;
      for (const p of team) {
        if (ctx.chessRecord(p.id)?.charId !== 'char_x_hsr_clara_one' || (!line && !p.golden)) continue;
        for (const bond of bonds) {
          if (ctx.bondCount(bond) !== ctx.bondCount(bonds[0])) break;
          const id = ctx.rollChess({ bond });
          if (id) {
            ctx.grantChess(id);
            break;
          }
        }
      }
    },
  });
}
