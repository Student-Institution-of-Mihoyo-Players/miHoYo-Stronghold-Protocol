import { kit } from 'sp:sdk@1';

export default function setup(sp) {
  const handler = {
    onPrepStart(ctx) {
      let granted = false;
      // [ASSUMED] The game data has no Simple Equipment Crate: each one is a random tier 1 item.
      for (let i = kit.num(ctx.source.bb.count, 1); i > 0; i--) {
        const id = ctx.rollItem({ tier: 1 });
        if (id && ctx.grantItem(id)) granted = true;
      }
      return granted;
    },
  };
  sp.meta.register('garrison:garrison_x_hsr_mortenax_blade_crate', handler);
  sp.meta.register('garrison:garrison_x_hsr_mortenax_blade_crate_elite', handler);
}
