import { directMods, passiveBuff } from '../support/index.js';

const ID = 'bond_x_currency_protocol_summon';
const BONUS = 'bond:hsr:summon:stats';
const WEAKEN = 'bond:hsr:summon:weaken';

// The runtime token category also includes equipment, markers and other devices.
const summon = (u) => u.side === 'ally' && u.kind === 'token' && u.def?.raw?.kind === 'summon';

export function installSummon(battle) {
  const bb = (battle.data.rawBond ? battle.data.rawBond(ID) : battle.data.raw?.bonds?.[ID])?.bb;
  if (!bb) return;
  const owners = battle.players.filter((p) => p.bonds?.[ID]?.active);
  if (!owners.length) return;
  const bonuses = new Map();
  const targets = new Map();
  let cap = 0;
  function apply(unit) {
    const ratio = bonuses.get(unit.ownerId);
    if (ratio && summon(unit)) passiveBuff(battle, unit, BONUS, directMods({ atk: ratio, hp: ratio }));
  }
  // AoE ATK transfers the attacker identities too, so later direct hits still deduplicate.
  function spreadWeaken({ unit, target }) {
    if (!unit.alive || !target.alive) return false;
    const sources = targets.get(unit);
    if (!sources?.size) return false;
    const seen = targets.get(target) ?? new Set();
    for (const id of sources) seen.add(id);
    targets.set(target, seen);
    weaken(target, Math.min(cap, seen.size), cap, true);
    return true;
  }
  function weaken(target, count, limit = cap, spread = false) {
    if (!target.alive) return;
    target.mem.summonCount = [count, limit];
    battle.addBuff(target, {
      key: WEAKEN,
      tags: ['debuff'],
      onSpread: spreadWeaken,
      spread,
      refresh: 'replace',
      mods: {
        dmgDealtMul: Math.max(0, 1 - bb.damage_down * count),
        defPct: -bb.def_down * count,
      },
    });
  }
  function refresh() {
    let limit = 0;
    for (const player of owners) {
      const bond = player.bonds[ID];
      const layers = Math.max(0, bond.layers ?? 0);
      const ratio = bb.base_bonus + bb.bonus_per_stack * layers;
      if (bonuses.get(player.playerId) !== ratio) {
        bonuses.set(player.playerId, ratio);
        for (const u of battle.allyUnits) if (u.ownerId === player.playerId && u.alive && u.deployed) apply(u);
      }
      // [ASSUMED] A shared field uses one attacker list per enemy and the largest active cap.
      if (bond.tier >= 2) limit = Math.max(limit, bb.base_attackers + Math.floor(layers / bb.stacks_per_attacker));
    }
    if (limit !== cap) {
      cap = limit;
      for (const [target, seen] of targets) {
        if (!target.alive) {
          targets.delete(target);
          continue;
        }
        const count = Math.min(limit, seen.size);
        // Merely updating the displayed cap is not a new debuff application.
        if (count === target.mem.summonCount?.[0]) target.mem.summonCount = [count, limit];
        else weaken(target, count, limit);
      }
    }
  }
  refresh();
  battle.on('deploy', ({ unit, move }) => {
    if (!move && summon(unit) && bonuses.has(unit.ownerId)) {
      apply(unit);
      battle.fx('summonEntry', { id: unit.id, x: unit.x, y: unit.y });
    }
  });
  battle.on('tick', refresh);
  if (!cap) return;
  battle.on('damageApplied', ({ source, target, dmg }) => {
    if (
      !target.alive ||
      target.side !== 'enemy' ||
      source?.side !== 'ally' ||
      (source.kind !== 'op' && !summon(source))
    )
      return;
    if (
      source.def?.excludedBonds?.includes(ID) ||
      (!dmg.isAttack && !dmg.isSkill) ||
      // BUFF can be direct skill damage (e.g. Pollux's Nether Breath); periodic effects carry dot/periodic tags.
      (dmg.attackType === 'BUFF' && !dmg.isSkill) ||
      dmg.tags?.some((t) => t === 'dot' || t === 'periodic')
    )
      return;
    let seen = targets.get(target);
    if (!seen) targets.set(target, (seen = new Set()));
    if (seen.has(source.id)) return;
    seen.add(source.id);
    if (seen.size <= cap) weaken(target, seen.size);
  });
  battle.on('death', ({ unit }) => targets.delete(unit));
}
