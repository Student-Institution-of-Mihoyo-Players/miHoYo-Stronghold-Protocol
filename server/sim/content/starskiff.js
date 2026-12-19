import { morphSlotPolicy } from '../../../shared/plugins/rules.js';
import { FLEET, capacity, BASE_ATK, INTERVAL, LOCK_TIME, fleetAttack, laserDamage } from '../../../shared/starskiff.js';
import { canTargetEnemy } from '../targeting.js';
import { Unit } from '../units.js';
import { roundHalfEven } from '../detmath.js';
import { bodyOnTile } from '../body.js';
import { itemRecord, bondState, bondMembers, directMods } from './support/index.js';
import { installItem, PRIO_UNDYING_HELD } from './items/battle.js';

export function install(battle) {
  for (const player of battle.players) {
    const pid = player.playerId;
    const bond = bondState(battle, pid, FLEET);
    const cap = capacity(bond);
    if (!cap) continue;
    // A detached equipment source never blocks, takes a deployment slot, or enters enemy target lists.
    const ship = new Unit({
      id: ++battle._idSeq,
      ownerId: pid,
      side: 'ally',
      kind: 'op',
      // The ship is a fleet weapon, not a summon, even under bond-granting gear.
      def: { id: 'starskiff', name: '星槎', bonds: [FLEET], excludedBonds: ['bond_x_currency_protocol_summon'] },
      x: -100,
      y: -100,
      base: { atk: BASE_ATK, bat: INTERVAL, maxHp: 1000 },
    });
    ship.player = player;
    const policy = morphSlotPolicy(player.morphPairing, (id) => !!itemRecord(id)?.canGiveBond);
    ship.items = [];
    for (const id of player.input?.starskiff?.items ?? []) {
      if (!policy.accepts(ship.items, id)) continue;
      if (policy.occupies(id) && policy.slotsUsed(ship.items) >= policy.slotCap(cap)) continue;
      ship.items.push(id);
    }
    ship.deployed = true;
    ship.deployedAt = 0;
    (battle.starskiffs ??= []).push(ship);
    // Let equipment drain HP normally, but keep the weapon firing at 1 HP.
    battle.on(
      'fatal',
      (event) => {
        if (event.unit === ship) event.prevented = true;
      },
      { priority: PRIO_UNDYING_HELD },
    );
    for (const id of ship.items) installItem(battle, ship, id);
    const members = bondMembers(battle, pid, FLEET).filter((u) => u.commandReserveFor == null);
    // Equipment procs retain the detached ship as source but share the laser’s statistics owner.
    ship.damageCredit = members[0] ?? ship;
    if (cap === 4) {
      const count = player.units
        .filter((u) => u.kind === 'op' && u.commandReserveFor == null)
        .reduce((n, u) => n + (u.items?.length ?? 0), ship.items.length);
      for (const unit of [ship, ...members.filter((u) => u.items?.length)]) {
        battle.addBuff(unit, {
          key: 'bond:starskiff',
          duration: Infinity,
          persist: true,
          allowDead: true,
          mods: directMods({ atk: fleetAttack(count) }),
        });
      }
    }
    let timer = 0,
      locked = null,
      delay = 0;
    battle.on('tick', ({ dt }) => {
      if (!ship.alive) return;
      timer += dt;
      if (locked) {
        delay -= dt;
        if (delay > 1e-8) return;
        const { x, y } = locked;
        locked = null;
        battle.fx('skiffLaser', { x, y });
        const amount = laserDamage(ship.atk, bondState(battle, pid, FLEET)?.layers ?? 0);
        const targets = battle.enemies.filter(
          (target) => target.alive && target.deployed && !target.removed && !target.hidden && bodyOnTile(target, y, x),
        );
        battle.emit('attack', { attacker: ship, targets, isSkill: false });
        for (const target of targets) {
          if (target.alive)
            battle.dealDamage({
              source: ship,
              credit: ship.damageCredit,
              target,
              amount,
              type: 'arts',
              tags: ['bond:starskiff'],
            });
        }
        return;
      }
      if (timer + 1e-8 < ship.s.interval) return;
      // Compare live max HP at lock time. Equal maxima retain battle order.
      let enemy = null;
      for (const candidate of battle.enemies) {
        if (!canTargetEnemy(ship, candidate, { canHitFly: true })) continue;
        if (!enemy || candidate.maxHp > enemy.maxHp) enemy = candidate;
      }
      if (!enemy) return;
      timer = 0;
      delay = LOCK_TIME;
      locked = { x: roundHalfEven(enemy.x), y: roundHalfEven(enemy.y) };
      battle.fx('skiffLock', { ...locked, dur: delay });
    });
  }
}
