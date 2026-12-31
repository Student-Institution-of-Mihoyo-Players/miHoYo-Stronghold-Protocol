import { COLS, MOVE_SCALE } from '../../constants.js';
import { hypot } from '../../detmath.js';
import { strongestSourceBuff } from './strongestAura.js';

const ICA = 'token_x_hsr_hyacine_ica';
const isSummon = (unit) => unit.kind === 'token' && unit.def?.raw?.kind === 'summon';
const onField = (unit) => !!unit && unit.alive && unit.deployed;

// Other max-HP effects preserve HP percentage. Hers preserves absolute HP
// when it enters or leaves, including when another stat modifier is active.
function changeCap(ally, change) {
  const before = ally.s.maxHp;
  const hp = ally.hp;
  change();
  const after = ally.s.maxHp;
  if (before !== after) ally.hp = Math.min(hp, after);
}

// +20% Max HP comes with +20 ATK SPD, and a summon's extra +10% with +10.
const DAWN = strongestSourceBuff('hyacine:afterRain', {
  mods: (v) => ({ hpMul: 1 + v, aspd: Math.round(v * 100) }),
  sourceActive: (src) => !!src.skill?.active,
  wrap: changeCap,
});

/** Fly `distance` tiles straight towards (x, y). Returns true on arrival. */
function flyTowards(battle, unit, x, y, distance) {
  const dx = x - unit.x;
  const dy = y - unit.y;
  const left = hypot(dx, dy);
  if (left <= 1e-6) return true;
  const share = Math.min(1, distance / left);
  unit.x += dx * share;
  unit.y += dy * share;
  unit.moving = true;
  const row = Math.round(unit.y);
  const col = Math.round(unit.x);
  if (row !== unit.tileR || col !== unit.tileC) {
    unit.tileR = row;
    unit.tileC = col;
    unit.ground = battle.grid.isLow(row, col); // over high ground it blocks no ground enemy
    battle.refreshRange(unit);
  }
  return share === 1;
}

export function hyacineKit(bb) {
  let ica = null;
  let home = null; // the prep tile: { row, col, dir }
  let stop = 0; // which of the player's characters Little Ica visits next
  let rescueReady = true;
  let nextPulse = 0;
  const affected = new Set();

  function syncAura(battle, unit, allies) {
    const eligible = new Set(allies);
    for (const ally of affected) {
      if (eligible.has(ally)) continue;
      affected.delete(ally);
      DAWN.clear(battle, ally, unit);
    }
    for (const ally of eligible) {
      affected.add(ally);
      DAWN.set(battle, ally, unit, bb.cap + (isSummon(ally) ? bb.summon_cap : 0));
    }
  }

  function prepare(token) {
    token.motion = 'FLY';
    token.profile.noAttack = true;
    token.base.moveSpeed = bb.ica_speed / MOVE_SCALE;
    token.markDirty();
  }

  /** A fresh Little Ica on its prep tile, or above Hyacine when the player did not place it. */
  function redeployIca(battle, unit) {
    if (onField(ica)) battle.retreat(ica, { permanent: true, reason: 'expired' });
    const { row, col, dir } = home ?? { row: unit.tileR, col: unit.tileC, dir: unit.dir };
    ica = battle.spawnToken(unit, ICA, row, col, {
      // The engine's option for a summon that shares tiles and is moved and blocks by its exact position.
      lethaniaPursuit: true,
      position: { x: col, y: row },
      dir,
      kit: { trait: { noAttack: true }, install: (_battle, token) => prepare(token) },
    });
  }

  // [ASSUMED] It visits the player's deployed characters one after another. While it blocks it stays.
  function roam(battle, unit) {
    ica.moving = false;
    if (!ica.canAct || ica.s.flags.noMove || ica.blocking.length) return;
    const hosts = battle.allyUnits.filter((u) => u.kind === 'op' && u.ownerId === unit.ownerId && onField(u));
    if (!hosts.length) return;
    const host = hosts[stop % hosts.length];
    if (flyTowards(battle, ica, host.x, host.y, ica.s.moveSpeed * MOVE_SCALE * battle.dt)) stop++;
  }

  function pulse(battle, unit) {
    if (battle.time + 1e-6 < nextPulse) return;
    nextPulse += 1;
    if (onField(ica)) battle.heal({ source: unit, target: ica, amount: ica.s.maxHp * bb.ica_heal });
  }

  return {
    install(battle, unit) {
      const placed = battle.allyUnits.find((u) => u.kind === 'token' && u.defId === ICA && u.ownerUnit === unit);
      if (placed) {
        ica = placed;
        home = { row: placed.homeR, col: placed.homeC, dir: placed.dir };
        battle.makeRoaming(placed);
      }
      battle.on(
        'deploy',
        ({ unit: arrived }) => {
          if (arrived !== ica) return;
          // Deployed after its Hyacine already left (joint defence).
          if (!onField(unit)) battle.retreat(arrived, { permanent: true, reason: 'expired' });
          else prepare(arrived);
        },
        { owner: unit },
      );
      battle.on(
        'death',
        ({ unit: departed }) => {
          if (departed === unit) {
            syncAura(battle, unit, []);
            if (onField(ica)) battle.retreat(ica, { permanent: true, reason: 'expired' });
          } else if (affected.delete(departed)) {
            DAWN.drop(battle, departed, unit);
          }
        },
        { owner: unit },
      );
      battle.on(
        'tick',
        () => {
          if (!onField(unit)) return;
          if (onField(ica)) roam(battle, unit);
          if (unit.skill.active) {
            pulse(battle, unit);
            syncAura(battle, unit, battle.alliesInGrid(unit));
          } else if (affected.size) syncAura(battle, unit, []);
        },
        { owner: unit },
      );
      // Any lethal effect, HP loss included.
      battle.on(
        'fatal',
        (ev) => {
          if (!rescueReady || ev.prevented || !onField(unit) || ev.unit.kind !== 'op') return;
          const allies = battle.alliesInGrid(unit).filter((a) => a.kind === 'op');
          if (!allies.includes(ev.unit)) return;
          rescueReady = false;
          ev.prevented = true;
          ev.unit.hp = ev.before;
          for (const target of allies) battle.heal({ source: unit, target, amount: target.s.maxHp * bb.rescue });
        },
        { owner: unit, priority: -5 },
      );
      battle.on(
        'damageApplied',
        ({ target, hpRemoved }) => {
          if (!onField(ica) || target === ica || target.side !== 'ally' || target.kind === 'device') return;
          if (!onField(target) || target.hp <= 0 || hpRemoved <= 0) return;
          if (!ica.rangeKeySet?.has(target.tileR * COLS + target.tileC)) return;
          if (!battle.alliesInGrid(ica).includes(target)) return;
          const healer = ica;
          const lost = battle.dealHPLose({ source: null, target: healer, amount: healer.s.maxHp * bb.ica_loss });
          if (lost > 0) battle.heal({ source: healer, target, amount: lost * bb.ica_ratio });
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'duration',
      heal: true,
      trigger: { rule: 'SEARCH' },
      endCooldown: bb.end_cooldown,
      onStart({ battle, unit }) {
        rescueReady = true;
        nextPulse = battle.time + 1;
        redeployIca(battle, unit);
        syncAura(battle, unit, battle.alliesInGrid(unit));
      },
      onEnd({ battle, unit, reason }) {
        if (reason !== 'death') pulse(battle, unit);
        syncAura(battle, unit, []);
      },
    },
  };
}
