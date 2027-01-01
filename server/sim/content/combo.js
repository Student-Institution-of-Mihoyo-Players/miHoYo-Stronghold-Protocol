import { bondLayers, bondMembers, bondTier, directMods, isMember } from './support/index.js';

export const COMBO = 'bond_x_currency_protocol_combo';
const key = 'bond:combo:attack';

export function install(battle) {
  for (const { playerId: pid } of battle.players) {
    const tier = bondTier(battle, pid, COMBO);
    if (!tier) continue;
    let stacks = 0,
      nextDecay = Infinity;
    const rates = new Map();
    const refresh = () => {
      for (const u of bondMembers(battle, pid, COMBO, { fieldOnly: true, tokens: true })) {
        if (stacks) battle.addBuff(u, { key, mods: directMods({ atk: 0.04 * stacks }) });
        else battle.removeBuff(u, key);
      }
    };
    if (tier >= 2) {
      battle.on('deploy', ({ unit }) => {
        if (stacks && unit.ownerId === pid) refresh();
      });
      battle.on('tick', () => {
        if (battle.time + 1e-9 < nextDecay) return;
        stacks--;
        nextDecay = stacks ? nextDecay + 5 : Infinity;
        refresh();
      });
    }
    battle.on('skillStart', ({ unit, skill, extra, reason }) => {
      // Cerydra's free recast explicitly triggers neither Combo effect.
      if (reason === 'plugin:hsr-cerydra') return;
      if (unit.ownerId !== pid || unit.side !== 'ally' || unit.kind !== 'op' || !unit.deployed) return;
      if (tier >= 2 && stacks < 20) {
        // [ASSUMED] Start the decay clock on the first stack. Further casts do not reset it.
        if (!stacks) nextDecay = battle.time + 5;
        stacks++;
        refresh();
      }
      if (!extra && isMember(battle, unit, COMBO)) rates.set(skill, 20 + bondLayers(battle, pid, COMBO));
    });
    battle.on('skillEnd', ({ unit, skill, reason }) => {
      const rate = rates.get(skill);
      if (rate === undefined) return;
      rates.delete(skill);
      if (!rate || reason === 'death' || !unit.alive || !unit.deployed || battle.rng() >= rate / 100) return;
      const n = skill.activations,
        deployment = unit.deploySeq;
      // Finish the previous cast's cleanup and off event before starting the repeat.
      battle.after(0, () => {
        if (unit.deploySeq !== deployment || skill.activations !== n || unit.skill !== skill) return;
        // [ASSUMED] Keep whole layers after each successful roll.
        rates.set(skill, Math.floor(rate * (tier >= 3 ? 0.6 : 0.5)));
        if (!skill.activate('combo', { extra: true })) rates.delete(skill);
      });
    });
  }
}
