export default function setup(sp) {
  for (const [suffix, funds] of [
    ['', 1],
    ['_elite', 2],
  ]) {
    sp.meta.register('garrison:garrison_x_hsr_fugue_trait' + suffix, {
      onSold(ctx) {
        ctx.addPendingFunds(funds);
      },
    });
  }
}
