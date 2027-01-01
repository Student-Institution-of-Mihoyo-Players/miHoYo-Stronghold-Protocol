export default function setup(sp) {
  for (const [suffix, count] of [
    ['', 1],
    ['_elite', 2],
  ])
    sp.meta.register('garrison:garrison_x_hsr_pearl_trait' + suffix, {
      onGain(ctx) {
        ctx.grantFreeRefresh(count);
      },
    });
}
