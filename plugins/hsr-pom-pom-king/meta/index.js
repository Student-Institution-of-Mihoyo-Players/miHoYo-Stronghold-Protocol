const rail = 'bond_x_currency_protocol_express_rail';
const king = 'chess_x_hsr_pom_pom_king_one_a';
const unlocked = 'silverRail:king';

function unlock(ctx) {
  if (ctx.counter(unlocked) || ctx.layers(rail) + ctx.tempLayers(rail) < 100) return;
  ctx.setCounter(unlocked, 1);
  ctx.grantChess(king, { requirePool: false });
}
export default function setup(sp) {
  sp.meta.register('global:hsr_pom_pom_king', {
    onLayers: unlock,
    onActiveBonds: unlock,
    onPrepStart(ctx) {
      unlock(ctx);
      for (const p of ctx.board()) {
        if (p.kind === 'chess' && ctx.chessRecord(p.id)?.charId === 'char_x_hsr_pom_pom_king_one')
          ctx.incCounter('silverRail:components', p.golden ? 2 : 1);
      }
    },
  });
}
