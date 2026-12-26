import { CONTROL_STATUSES } from '../../buffs.js';
import { bondLayers, bondTier, directMods, fxOn, passiveBuff } from '../support/index.js';

const ID = 'bond_x_currency_protocol_guard';
const DEF = 'bond:defender:def';
const PROTECTION = 'bond:defender:protection';

export function installDefender(battle) {
  const record = battle.data.rawBond ? battle.data.rawBond(ID) : battle.data.raw?.bonds?.[ID];
  const bb = record?.bb;
  if (!bb) return;
  const owners = battle.players.filter((p) => p.bonds?.[ID]);
  if (!owners.length) return;

  // [ASSUMED] Each active squad contributes its DEF bonus across the allied field.
  const apply = (unit, ratio) => {
    if (ratio) passiveBuff(battle, unit, DEF, directMods({ def: ratio }));
    else battle.removeBuff(unit, DEF);
  };
  let ratio = 0;
  const refresh = () => {
    let next = 0;
    for (const { playerId } of owners) {
      if (bondTier(battle, playerId, ID)) next += bb.base_def + bb.def_per_stack * bondLayers(battle, playerId, ID);
    }
    if (next === ratio) return;
    ratio = next;
    for (const player of battle.players)
      for (const unit of player.units) if (unit.kind === 'op' && unit.alive && unit.deployed) apply(unit, ratio);
  };
  refresh();
  battle.on('tick', refresh);
  battle.on('deploy', ({ unit, move }) => {
    if (move || unit.side !== 'ally' || unit.kind !== 'op') return;
    refresh();
    if (ratio || unit.findBuff(DEF)) apply(unit, ratio);
  });

  const used = new Set();
  battle.on(
    'death',
    (event) => {
      const { unit, reason } = event;
      if (reason !== 'killed' || unit.kind !== 'op' || unit.side !== 'ally' || used.has(unit)) return;
      if (bondTier(battle, unit.ownerId, ID) < 2) return;
      used.add(unit);
      if (!unit.removed) event.revivePending = 'defender';
    },
    // Reserve before the priority-0 bench swaps, but after existing immediate revival handlers.
    { priority: 9 },
  );
  battle.on(
    'death',
    (event) => {
      if (event.revivePending !== 'defender') return;
      delete event.revivePending;
      const { unit } = event;
      if (unit.removed) return;
      if (!unit.alive) {
        if (!battle.redeploy(unit, { free: true })) return;
        event.revivedBy = 'defender';
      }
      const duration = bb.base_duration + bb.duration_per_stack * bondLayers(battle, unit.ownerId, ID);
      battle.addBuff(unit, { key: PROTECTION, duration, flags: { invulnerable: true } });
      fxOn(battle, 'revive', unit, 'bond:defender', 'redeploy');
    },
    // Finish the previous deployment's death cleanup (including companion retirement) before redeploying.
    { priority: -10 },
  );
  battle.on('beforeStatus', (event) => {
    if (CONTROL_STATUSES.has(event.status) && event.target.findBuff(PROTECTION)) event.cancel = true;
  });
}
