import { kit } from 'sp:sdk@1';

export default function setup(sp) {
  // A normal acquisition trait, so everything that repeats 获得时 traits repeats it too.
  const handler = {
    onGain(ctx) {
      const count = kit.num(ctx.source.bb.count, 1);
      for (let i = 0; i < count; i++) {
        // Basic equipment is tier 1, as for the Xianzhou Fleet milestone.
        const id = ctx.rollItem({ tier: 1 });
        if (id) ctx.grantItem(id);
      }
    },
  };
  sp.meta.register('garrison:garrison_x_hsr_yunli_equipment', handler);
  sp.meta.register('garrison:garrison_x_hsr_yunli_equipment_elite', handler);
}
