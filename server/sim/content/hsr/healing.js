// Healing is a Currency Protocol style. The shared plugin's blackboard also drives
// the localized tooltip: percentages here are fractions, not percentage points.
import { directMods, passiveBuff, unitBonds } from '../support/index.js';

const ID = 'bond_x_currency_protocol_healing';
const HP_BUFF = 'bond:hsr:healing:maxHp';

export function installHealing(battle) {
  const record = battle.data.rawBond ? battle.data.rawBond(ID) : battle.data.raw?.bonds?.[ID];
  const bb = record?.bb;
  if (!bb) return;
  for (const player of battle.players) {
    if (!player.bonds?.[ID]) continue;
    const operators = player.units.filter((unit) => unit.kind === 'op');
    const clocks = new Map();
    let hpRatio = 0;
    const applyHp = (unit) => {
      if (hpRatio > 0) passiveBuff(battle, unit, HP_BUFF, directMods({ hp: hpRatio }));
      else battle.removeBuff(unit, HP_BUFF);
    };
    const refresh = () => {
      const bond = player.bonds[ID];
      const tier = bond?.active ? bond.tier : 0;
      const layers = Math.max(0, bond?.layers ?? 0);
      const next = tier >= 1 ? bb.base_max_hp + bb.max_hp_per_stack * layers : 0;
      if (next !== hpRatio) {
        hpRatio = next;
        // A refresh preserves HP percentage, and cannot be a heal or stack on itself.
        for (const unit of operators) if (unit.alive && unit.deployed) applyHp(unit);
      }
      return { tier, layers };
    };

    refresh();
    battle.on('deploy', ({ unit, move }) => {
      if (move || unit.ownerId !== player.playerId || unit.kind !== 'op') return;
      refresh();
      if (hpRatio > 0) applyHp(unit);
      else if (unit.findBuff(HP_BUFF)) battle.removeBuff(unit, HP_BUFF);
    });
    battle.on('tick', ({ dt }) => {
      const { tier, layers } = refresh();
      if (tier < 2) {
        clocks.clear();
        return;
      }
      for (const source of operators) {
        if (!source.alive || !source.deployed || source.hidden || !unitBonds(source).includes(ID)) {
          clocks.delete(source);
          continue;
        }
        let clock = clocks.get(source);
        if (!clock || clock.seq !== source.deploySeq) {
          clock = { seq: source.deploySeq, elapsed: 0 };
          clocks.set(source, clock);
        }
        clock.elapsed += dt;
        if (clock.elapsed < 1 - 1e-9) continue;
        clock.elapsed -= 1;
        const amount = source.s.atk * (bb.base_heal_atk + bb.heal_atk_per_stack * layers);
        // Each member heals independently in its own actual range; the field may
        // contain another player's characters and targetable summons. Use normal
        // healing modifiers, prohibitions, attribution and existing heal FX.
        for (const target of battle.alliesInGrid(source)) {
          if (target.hpRatio < 1) battle.heal({ source, target, amount });
        }
      }
    });
  }
}
