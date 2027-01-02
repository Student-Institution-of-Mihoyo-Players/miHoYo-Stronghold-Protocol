// Currency Protocol: Trailblaze Silver Rail. All timing uses battle game seconds.
import {
  spaceAnchorLane,
  TRAILBLAZE_SILVER_RAIL_BOND as BOND,
  TRAIN_CAR_STEP,
  TRAIN_TILES_PER_SECOND,
  trainInterval,
  trainLength,
} from '../../../shared/trailblazeSilverRail.js';
import { baseChessId, bondMembers, bondState, directMods } from './support/index.js';
import { bodyOnTile } from '../body.js';
import { COLS } from '../constants.js';

const APPROACH_SECONDS = 2.5;
const ATTACK_BUFF = 'bond:trailblazeSilverRail:attack';
const RAIL_BUFF = 'bond:trailblazeSilverRail:ground';
// Board row 0 is the bottom row: UP increases row, DOWN decreases it (sim/dir.js).
const vectors = { UP: [0, 1], RIGHT: [1, 0], DOWN: [0, -1], LEFT: [-1, 0] };

export { trainInterval };
export const trainDamage = (layers) => 4000 + 10 * Math.max(0, layers);
// [ASSUMED] The design's 0.5 and 0.1 per layer mean percentage points.
export const silverRailTaken = (layers) => 0.1 + 0.005 * Math.max(0, layers);
export const silverRailSlow = (layers) => Math.min(1, 0.1 + 0.001 * Math.max(0, layers));
// [ASSUMED] The new brief omits a value; retain the design document's provisional 10% + 0.1% per layer.
export const trainAttack = (layers) => 0.1 + 0.001 * Math.max(0, layers);

function laneFor(battle, player, anchor) {
  const lane = spaceAnchorLane(anchor);
  if (!lane) return null;
  const [row, col] = battle._boardTile(player, anchor.row, anchor.col);
  const dir = battle.mapDir(player, anchor.dir);
  const index = lane.axis === 'row' ? row : col;
  if (lane.axis === 'row' && (index < battle.rect.r0 || index > battle.rect.r1)) return null;
  if (lane.axis === 'col' && (index < battle.rect.c0 || index > battle.rect.c1)) return null;
  const first = lane.axis === 'row' ? battle.rect.c0 : battle.rect.r0;
  const last = lane.axis === 'row' ? battle.rect.c1 : battle.rect.r1;
  const positive = dir === 'RIGHT' || dir === 'UP';
  const from = positive ? first - 0.5 : last + 0.5;
  const to = positive ? last + 0.5 : first - 0.5;
  return { axis: lane.axis, index, dir, from, to, anchorKey: row * COLS + col };
}

function routeFx(battle, kind, lane, at, carCount) {
  const { axis, index, dir, from, to } = lane;
  battle.fx(kind, {
    x: lane.axis === 'row' ? lane.from : lane.index,
    y: lane.axis === 'row' ? lane.index : lane.from,
    axis,
    index,
    dir,
    from,
    to,
    dur: Math.abs(lane.to - lane.from) / TRAIN_TILES_PER_SECOND,
    carCount,
    at,
  });
}

// [ASSUMED] The anchor represents the train for Sunday's Benison. Check at impact,
// using the strongest bonus still running independently of damage credit.
function benisonMultiplier(battle, train) {
  let best = 0;
  for (const unit of battle.allyUnits) {
    if (unit.ownerId !== train.playerId || !unit.alive || !unit.deployed) continue;
    if (!(unit.mem.sunday?.benisonUntil > battle.time)) continue;
    if (!unit.rangeKeySet?.has(train.anchorKey)) continue;
    best = Math.max(best, unit.mem.sunday.dmgBonus ?? 0);
  }
  return 1 + best;
}

function hitCoveredTiles(battle, train, distance) {
  const sign = train.to > train.from ? 1 : -1;
  // Recheck the whole body after enemy movement. Walk from the exit towards the entry
  // so a multi-tile enemy encounters the leading vehicle first in either direction.
  for (let along = train.span - 0.5; along > 0; along--) {
    const behind = distance - along + 1e-8;
    if (behind < 0 || behind >= train.length) continue;
    // [ASSUMED] The arriving car owns the overlapping coupler. Only the final car
    // extends for the full sprite width, through its rear edge.
    const car = Math.min(train.hits.length - 1, Math.floor(behind / TRAIN_CAR_STEP));
    const hit = train.hits[car];
    const tile = train.from + sign * along;
    const row = train.axis === 'row' ? train.index : tile;
    const col = train.axis === 'row' ? tile : train.index;
    for (const enemy of battle.enemies) {
      if (!enemy.alive || hit.has(enemy.id) || !bodyOnTile(enemy, row, col)) continue;
      hit.add(enemy.id);
      if (!train.hasHit) {
        train.hasHit = true;
        battle.fx('silverRailImpact', { x: col, y: row });
      }
      battle.dealDamage({
        source: null,
        credit: train.credit ?? train.schedule?.credit,
        target: enemy,
        amount: trainDamage(train.layers) * (car === 0 ? 1 : 0.2) * benisonMultiplier(battle, train),
        type: 'phys',
        tags: ['bond:trailblazeSilverRail'],
      });
      if (car !== 0 || !enemy.alive) continue;
      // Only the engine triggers Thorns. Record the position before knockback.
      battle.emit('hsr:trainImpact', { enemy, ownerId: train.playerId });
      battle.applyStatus(enemy, 'stun', { duration: 1 });
      // [ASSUMED] The requested two-tile displacement is an exact distance where terrain and displacement immunity allow it.
      const [x, y] = vectors[train.dir];
      battle.displace(enemy, { x, y }, 2, { dur: 0.25, keepFacing: true });
    }
  }
}

function finishEngine(battle, train, rails) {
  if (train.bondActive === false) return;
  for (const member of bondMembers(battle, train.playerId, BOND))
    battle.addBuff(member, {
      key: ATTACK_BUFF,
      duration: 10,
      persist: true,
      allowDead: true,
      mods: directMods({ atk: trainAttack(train.layers) }),
    });
  battle.emit('hsr:trainPassed', { ownerId: train.playerId });
  if (!train.five) return;
  const first = train.axis === 'row' ? battle.rect.c0 : battle.rect.r0;
  const last = train.axis === 'row' ? battle.rect.c1 : battle.rect.r1;
  for (let tile = first; tile <= last; tile++) {
    const row = train.axis === 'row' ? train.index : tile;
    const col = train.axis === 'row' ? tile : train.index;
    const key = row * 100 + col;
    const old = rails.get(key);
    // [ASSUMED] Repeated tracks share a tile; the strongest existing values win and never stack.
    rails.set(key, {
      row,
      col,
      directions: [...new Set([...(old?.directions ?? []), train.dir])],
      taken: Math.max(old?.taken ?? 0, silverRailTaken(train.layers)),
      slow: Math.max(old?.slow ?? 0, silverRailSlow(train.layers)),
    });
  }
}

function syncRail(battle, rails) {
  if (!rails.size) return;
  for (const enemy of battle.enemies) {
    if (!enemy.alive) continue;
    let taken = 0,
      slow = 0;
    for (const rail of rails.values()) {
      if (!bodyOnTile(enemy, rail.row, rail.col)) continue;
      taken = Math.max(taken, rail.taken);
      slow = Math.max(slow, rail.slow);
    }
    if (taken || slow)
      battle.addBuff(enemy, { key: RAIL_BUFF, duration: 0.2, mods: { dmgTakenMul: 1 + taken, moveMul: 1 - slow } });
    else if (enemy.findBuff(RAIL_BUFF)) battle.removeBuff(enemy, RAIL_BUFF);
  }
}

export function install(battle) {
  const states = [];
  for (const player of battle.players) {
    const bond = bondState(battle, player.playerId, BOND);
    if (!bond?.active || bond.count < 3) continue;
    const lanes = (player.input?.spaceAnchors ?? []).map((a) => laneFor(battle, player, a)).filter(Boolean);
    if (!lanes.length) continue;
    // Snapshot the deployed lineup, excluding reserves, virtual bond bonuses and duplicate forms.
    const members = bondMembers(battle, player.playerId, BOND).filter((u) => u.commandReserveFor == null);
    const carCount = new Set(members.map(baseChessId)).size;
    // As with Siracusa, the first eligible member carries the bond's credit for
    // this player, even if that member later leaves the field.
    if (carCount >= 3)
      states.push({
        playerId: player.playerId,
        credit: members[0],
        lanes,
        carCount,
        next: trainInterval(bond.layers ?? 0),
      });
  }
  const trains = [];
  const rails = new Map();
  let tickInstalled = false;
  const ensureTick = () => {
    battle.silverRailTracks = rails;
    if (tickInstalled) return;
    tickInstalled = true;
    battle.on('tick', ({ dt }) => {
      const endTime = battle.time + dt;
      for (const state of states) {
        if (state.next == null) continue; // This player's previous trains are still crossing.
        // At 2× speed the one-second headlight needs two game seconds plus a delivery margin.
        if (!state.announced && state.next - endTime <= APPROACH_SECONDS) {
          for (const lane of state.lanes) routeFx(battle, 'silverRailApproach', lane, state.next, state.carCount);
          state.announced = true;
        }
        if (endTime + 1e-8 < state.next) continue;
        const bond = bondState(battle, state.playerId, BOND);
        if (!bond?.active || bond.count < 3) continue;
        const layers = Math.max(0, Number(bond.layers) || 0);
        state.next = null;
        state.announced = false;
        state.remaining = state.lanes.length;
        battle.emit('hsr:trainDeparture', { ownerId: state.playerId, source: state.credit });
        for (const lane of state.lanes) {
          const train = {
            ...lane,
            schedule: state,
            credit: state.credit,
            playerId: state.playerId,
            layers,
            bondActive: true,
            five: bond.count >= 5,
            start: endTime,
            hasHit: false,
            hits: Array.from({ length: state.carCount }, () => new Set()),
            span: Math.abs(lane.to - lane.from),
            length: trainLength(state.carCount),
            engineExited: false,
          };
          trains.push(train);
          routeFx(battle, 'silverRailTrain', lane, endTime, state.carCount);
        }
      }
      for (let i = trains.length - 1; i >= 0; i--) {
        const train = trains[i];
        const elapsed = endTime - train.start;
        if (elapsed < 0) continue;
        const distance = elapsed * TRAIN_TILES_PER_SECOND;
        hitCoveredTiles(battle, train, distance);
        if (!train.engineExited && distance + 1e-8 >= train.span) {
          train.engineExited = true;
          finishEngine(battle, train, rails);
        }
        if (distance + 1e-8 < train.span + train.length) continue;
        trains.splice(i, 1);
        // [ASSUMED] Synchronized anchors share one cooldown. Sample layers as the last tail clears.
        const state = train.schedule;
        if (!state) continue;
        state.remaining--;
        if (!state.remaining) {
          const bond = bondState(battle, state.playerId, BOND);
          state.next = endTime + trainInterval(bond?.layers ?? 0);
        }
      }
      syncRail(battle, rails);
    });
  };
  battle.silverRail = {
    depart(unit) {
      if (!unit?.alive || !unit.deployed || unit.ownerId == null) return false;
      const dir = unit.dir;
      const axis = dir === 'RIGHT' || dir === 'LEFT' ? 'row' : 'col';
      const index = axis === 'row' ? unit.tileR : unit.tileC;
      if (axis === 'row' && (index < battle.rect.r0 || index > battle.rect.r1)) return false;
      if (axis === 'col' && (index < battle.rect.c0 || index > battle.rect.c1)) return false;
      const first = axis === 'row' ? battle.rect.c0 : battle.rect.r0;
      const last = axis === 'row' ? battle.rect.c1 : battle.rect.r1;
      const positive = dir === 'RIGHT' || dir === 'UP';
      const from = positive ? first - 0.5 : last + 0.5;
      const to = positive ? last + 0.5 : first - 0.5;
      const lane = { axis, index, dir, from, to, anchorKey: unit.tileR * COLS + unit.tileC };
      const bond = bondState(battle, unit.ownerId, BOND);
      const state = states.find((s) => s.playerId === unit.ownerId) ?? null;
      const members = bondMembers(battle, unit.ownerId, BOND).filter((u) => u.commandReserveFor == null);
      const carCount = state?.carCount ?? Math.max(1, new Set(members.map(baseChessId)).size);
      const layers = Math.max(0, Number(bond?.layers) || 0);
      ensureTick();
      battle.emit('hsr:trainDeparture', { ownerId: unit.ownerId, source: unit });
      const train = {
        ...lane,
        schedule: null,
        credit: unit,
        playerId: unit.ownerId,
        layers,
        bondActive: !!bond?.active,
        five: !!(bond?.active && bond.count >= 5),
        start: battle.time,
        hasHit: false,
        hits: Array.from({ length: carCount }, () => new Set()),
        span: Math.abs(lane.to - lane.from),
        length: trainLength(carCount),
        engineExited: false,
      };
      trains.push(train);
      routeFx(battle, 'silverRailTrain', lane, battle.time, carCount);
      return true;
    },
  };
  if (!states.length) return;
  battle.silverRailSchedule = states;
  ensureTick();
}
