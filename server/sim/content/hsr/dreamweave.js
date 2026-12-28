import { bodyTouchesSegment } from '../../body.js';
import { bondLayers, bondMembers, bondTier, onField } from '../support/index.js';

const ID = 'bond_x_currency_protocol_dreamweave';
const SHARE = 'bond:dreamweave:share';
const SLOW = 'bond:dreamweave:slow';

// [ASSUMED] Apply shared ATK after the recipient's atkPct but before their ATK multipliers.
function share(battle, unit, atkFinal, aspd) {
  const old = unit.findBuff(SHARE);
  if (!atkFinal && !aspd) {
    if (old) battle.removeBuff(unit, SHARE);
  } else if (old?.mods.atkFinal !== atkFinal || old.mods.aspd !== aspd) {
    battle.addBuff(unit, { key: SHARE, mods: { atkFinal, aspd }, refresh: 'replace' });
  }
}

export function installDreamweave(battle) {
  const bb = (battle.data.rawBond?.(ID) ?? battle.data.raw?.bonds?.[ID])?.bb;
  if (!bb) return;
  const owners = battle.players.filter((p) => p.bonds?.[ID]);
  if (!owners.some((p) => p.bonds[ID].active)) return;

  const links = new Map();
  battle.dreamweaveLinks = links;
  const donors = new WeakMap();
  const active = new Set();
  function refresh() {
    active.clear();
    for (const { playerId } of owners) {
      const tier = bondTier(battle, playerId, ID);
      // [ASSUMED] The provisional layer growth and damage scale are in the bond blackboard.
      const ratio = bb.base_atk + bb.atk_per_stack * bondLayers(battle, playerId, ID);
      const members = [];
      let totalAtk = 0,
        totalSpeed = 0;
      for (const unit of bondMembers(battle, playerId, ID, { fieldOnly: true })) {
        if (!tier || unit.commandReserveFor != null) {
          share(battle, unit, 0, 0);
          continue;
        }
        // [ASSUMED] Include other buffs but exclude Dreamweave to prevent feedback.
        // Unit.s is replaced whenever any modifier changes.
        if (donors.get(unit)?.stats !== unit.s)
          donors.set(unit, { stats: unit.s, value: unit.attackStatsWithout(SHARE) });
        const { atk, aspd } = donors.get(unit).value;
        totalAtk += atk;
        totalSpeed += aspd;
        members.push(unit);
      }
      for (let i = 0; i < members.length; i++) {
        const a = members[i];
        const { atk, aspd } = donors.get(a).value;
        share(battle, a, (totalAtk - atk) * ratio, tier >= 2 ? (totalSpeed - aspd) * bb.aspd_ratio : 0);
        const token = a.mem.longNight;
        if (token) {
          const key = a.id + ':' + token.id;
          active.add(key);
          if (!links.has(key)) links.set(key, { a, b: token, next: new WeakMap() });
        }
        for (let j = i + 1; j < members.length; j++) {
          const b = members[j];
          const key = `${a.id}:${b.id}`;
          active.add(key);
          // [ASSUMED] Redeployment rebuilds only the broken links, resetting their per-enemy cooldowns.
          if (!links.has(key)) links.set(key, { a, b, next: new WeakMap() });
        }
      }
    }
    for (const key of links.keys()) if (!active.has(key)) links.delete(key);
  }

  function contact(now, dt) {
    for (const target of battle.enemies) {
      if (!target.alive) continue;
      let touching = false;
      if (!target.hidden) {
        for (const { a, b, next } of links.values()) {
          if (!target.alive) break;
          if (!bodyTouchesSegment(target, a, b)) continue;
          touching = true;
          const caster = a.mem.longNight ? a : b.mem.longNight ? b : null;
          if (caster && now != null)
            battle.applyStatus(target, 'fragile', { duration: dt, value: 0.2, source: caster });
          // [ASSUMED] Hit on contact. A brief exit cannot bypass this pair's one-second cooldown.
          if (now == null || now + 1e-9 < (next.get(target) ?? 0)) continue;
          next.set(target, now + 1);
          for (const source of [a, b]) {
            if (!target.alive || !onField(source)) break;
            // [ASSUMED] Each endpoint deals Arts damage, independently credited and mitigated.
            battle.dealDamage({
              source,
              target,
              type: 'arts',
              amount: source.s.atk * bb.damage_scale,
              attackType: 'BUFF',
              tags: ['bond:dreamweave'],
            });
          }
        }
      }
      if (!target.alive) continue;
      const slow = target.findBuff(SLOW);
      if (touching && !slow) battle.addBuff(target, { key: SLOW, spreadable: false, mods: { moveMul: 1 - bb.slow } });
      else if (!touching && slow) battle.removeBuff(target, SLOW);
    }
  }

  const reconnect = ({ unit }) => {
    if (unit.kind !== 'op') return;
    refresh();
    contact(null);
  };
  battle.on('deploy', reconnect);
  battle.on('death', reconnect);
  battle.on('battleReady', refresh);
  battle.on('tick', ({ dt }) => {
    refresh();
    contact(battle.time + dt, dt * 2);
  });
}
