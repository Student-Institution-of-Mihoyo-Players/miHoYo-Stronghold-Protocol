import { kit } from 'sp:sdk@1';

export default function setup(sp) {
  // `false` tells the caller that nothing happened, so Galactic Voyager does not announce a repeat.
  const handler = (bondsOf) => ({
    onPrepEnd(ctx) {
      if (!(ctx.roundStats().gainedEquips > 0)) return false;
      // Fix the list first: a layer reward must not add a bond to this trigger.
      const active = bondsOf(ctx).filter((id) => ctx.bondActive(id));
      let added = 0;
      for (const id of active) added += ctx.addLayers(id, kit.num(ctx.source.bb.layer, 2), { requireActive: true });
      return added > 0;
    },
  });
  sp.meta.register(
    'garrison:garrison_x_hsr_lingsha_equipment',
    handler((ctx) => ctx.pieceBonds(ctx.source.piece.uid)),
  );
  sp.meta.register(
    'garrison:garrison_x_hsr_lingsha_equipment_elite',
    handler((ctx) => ctx.gd.bondIds),
  );
}
