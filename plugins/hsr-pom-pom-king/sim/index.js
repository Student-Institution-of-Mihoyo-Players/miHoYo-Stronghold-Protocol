const rail = 'bond_x_currency_protocol_express_rail';
const tracks = new WeakMap();

function finishEngine(battle, unit, row, index, bond) {
  if (!bond?.active) return;
  const layers = bond.layers ?? 0;
  for (const member of battle.allyUnits) {
    if (member.ownerId !== unit.ownerId || member.kind !== 'op' || !member.def.bonds?.includes(rail)) continue;
    battle.addBuff(member, {
      key: 'bond:trailblazeSilverRail:attack',
      duration: 15,
      persist: true,
      allowDead: true,
      refresh: 'replace',
      mods: { atkPct: 0.3 + 0.006 * layers },
    });
  }
  if (bond.count < 5) return;
  // Keep only the strongest track at intersections, even after repeated departures.
  if (!tracks.has(battle)) {
    const lanes = { rows: new Map(), cols: new Map() };
    tracks.set(battle, lanes);
    battle.every(0.1, () => {
      for (const enemy of battle.enemies) {
        if (!enemy.alive || !enemy.deployed) continue;
        const n = Math.max(lanes.rows.get(Math.round(enemy.y)) ?? -1, lanes.cols.get(Math.round(enemy.x)) ?? -1);
        if (n < 0) continue;
        battle.addBuff(enemy, {
          key: 'king:track',
          duration: 0.15,
          refresh: 'replace',
          mods: { dmgTakenMul: 1.2 + 0.002 * n, moveMul: Math.max(0, 0.9 - 0.001 * n) },
        });
      }
    });
  }
  const lanes = row ? tracks.get(battle).rows : tracks.get(battle).cols;
  lanes.set(index, Math.max(layers, lanes.get(index) ?? 0));
}

// Match the Silver Rail lane, speed, spacing and car damage without resetting its scheduled departures.
function depart(battle, unit) {
  const bond = battle.getPlayer(unit.ownerId).bonds[rail];
  const dir = unit.dir;
  const row = dir === 'RIGHT' || dir === 'LEFT';
  const sign = dir === 'RIGHT' || dir === 'UP' ? 1 : -1;
  const index = row ? unit.tileR : unit.tileC;
  const rect = battle.rect;
  const first = (row ? rect.c0 : rect.r0) - 0.5,
    last = (row ? rect.c1 : rect.r1) + 0.5;
  const from = sign > 0 ? first : last,
    to = sign > 0 ? last : first;
  const carCount = Math.max(1, bond?.count ?? 1);
  const duration = (last - first) / 5.5;
  const damage = 3000 + 10 * (bond?.layers ?? 0);
  battle.emit('hsr:trainDeparture', { ownerId: unit.ownerId, source: unit });
  battle.fx('silverRailTrain', {
    axis: row ? 'row' : 'col',
    index,
    dir,
    from,
    to,
    x: row ? from : index,
    y: row ? index : from,
    dur: duration,
    carCount,
    at: battle.time,
  });
  const start = battle.time;
  const hits = Array.from({ length: carCount }, () => new Set());
  let finished = false;
  const tick = battle.on('tick', () => {
    const distance = (battle.time - start) * 5.5;
    if (!finished && distance >= last - first) {
      finished = true;
      finishEngine(battle, unit, row, index, bond);
    }
    if (distance > last - first + 10 + (carCount - 1) * 9.7) {
      battle.off(tick);
      return;
    }
    for (let i = 0; i < carCount; i++) {
      const front = distance - i * 9.7;
      if (front < 0 || front > last - first + 10) continue;
      for (const enemy of battle.enemies) {
        if (
          !enemy.alive ||
          !enemy.deployed ||
          hits[i].has(enemy.id) ||
          Math.abs((row ? enemy.y : enemy.x) - index) > 0.5
        )
          continue;
        const along = sign * ((row ? enemy.x : enemy.y) - from);
        if (along > front || along < front - 10) continue;
        hits[i].add(enemy.id);
        battle.dealDamage({
          source: null,
          credit: unit,
          target: enemy,
          type: 'phys',
          amount: damage * (i ? 0.2 : 1),
          tags: ['bond:trailblazeSilverRail'],
        });
        if (enemy.alive)
          battle.displace(enemy, { x: row ? sign : 0, y: row ? 0 : sign }, i ? 0.2 : 1, {
            dur: 0.25,
            keepFacing: true,
          });
        if (!i) {
          battle.emit('hsr:trainImpact', { ownerId: unit.ownerId, enemy });
          if (enemy.alive) battle.applyStatus(enemy, 'stun', { duration: 1 });
        }
      }
    }
  });
}
export default function setup(sp) {
  sp.kits.register('char_x_hsr_pom_pom_king_one', () => ({
    install(battle, unit) {
      battle.on(
        'hsr:trainImpact',
        ({ ownerId }) => {
          if (!unit.alive || !unit.deployed || ownerId !== unit.ownerId) return;
          for (const ally of battle.unitsInGrid(unit, unit.rangeGrid, { side: 'ally' }))
            if (ally.ownerId === ownerId) battle.heal(unit, ally, unit.s.atk);
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'instant',
      trigger: 'SP_FULL',
      endCooldown: 15,
      onStart({ battle, unit }) {
        depart(battle, unit);
      },
    },
  }));
}
