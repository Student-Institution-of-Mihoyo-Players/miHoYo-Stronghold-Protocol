import { kit, math } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_sunday_one';
const DMG_BUFF_KEY = 'plugin:hsr-sunday:benison-dmg';
const THORNS_BUFF_KEY = 'plugin:hsr-sunday:thorns';
const PAPER_DOLL_FX = 'plugin:hsr-sunday:paper_doll';
const TRAIN_IMPACT_EVENT = 'hsr:trainImpact';
const TRAIN_IMPACT_TAGS = new Set(['express_rail_train', 'train_impact', 'hsr_train']);

const battleStates = new WeakMap();

function stateOf(battle) {
  let st = battleStates.get(battle);
  if (!st) {
    st = {
      thorns: new Map(), // enemyUnit -> { lastX, lastY, dist, secAcc, source, snapshotAtk, ratio, seq, expiring }
      thornsTickInstalled: false,
      buffSeq: 0,
    };
    battleStates.set(battle, st);
  }
  return st;
}

function ensureThornsTick(battle) {
  const bState = stateOf(battle);
  if (bState.thornsTickInstalled) return;
  bState.thornsTickInstalled = true;
  battle.on('tick', ({ dt }) => {
    if (!bState.thorns.size) return;
    for (const [enemy, entry] of [...bState.thorns]) {
      if (!enemy.alive || !enemy.deployed) {
        bState.thorns.delete(enemy);
        continue;
      }
      const movedStep = math.hypot(enemy.x - entry.lastX, enemy.y - entry.lastY);
      entry.lastX = enemy.x;
      entry.lastY = enemy.y;
      if (movedStep > 0) entry.dist += movedStep;
      if (entry.source.alive) entry.snapshotAtk = entry.source.s.atk;
      entry.secAcc += dt;
      while (entry.secAcc + 1e-9 >= 1) {
        entry.secAcc -= 1;
        const moved = entry.dist;
        entry.dist = 0;
        if (moved > 0 && enemy.alive) {
          const atk = entry.source.alive ? entry.source.s.atk : entry.snapshotAtk;
          // True damage ignores every damage modifier and shield.
          const amount = atk * entry.ratio * moved;
          if (amount > 0) {
            battle.dealDamage({
              source: entry.source,
              target: enemy,
              amount,
              type: 'true',
              fixedTrue: true,
              attackType: 'BUFF',
              canDodge: false,
              ignoreSelect: true,
              tags: ['plugin:hsr-sunday', 'thorns', 'dot'],
            });
          }
        }
      }
      if (entry.expiring || !enemy.findBuff(THORNS_BUFF_KEY)) {
        bState.thorns.delete(enemy);
      }
    }
  });
}

function applyThorns(battle, sunday, enemy) {
  const state = sunday.mem.sunday;
  if (!state || !sunday.alive || !sunday.deployed) return;
  if (!enemy || !enemy.alive || !enemy.deployed || enemy.side !== 'enemy') return;
  return putThorns(battle, enemy, {
    source: sunday,
    snapshotAtk: sunday.s.atk,
    ratio: state.thornsRatio,
    duration: state.thornsDur,
  });
}

function putThorns(battle, enemy, { source, snapshotAtk, ratio, duration, spread = false }) {
  if (!enemy?.alive || !enemy.deployed || enemy.side !== 'enemy') return false;
  ensureThornsTick(battle);
  const bState = stateOf(battle);
  let entry = bState.thorns.get(enemy);
  if (entry) {
    // Preserve accumulated movement in the current 1-second window and keep the strongest Sunday source.
    entry.expiring = false;
    if (!entry.source.alive || snapshotAtk >= entry.snapshotAtk) {
      entry.source = source;
      entry.snapshotAtk = snapshotAtk;
    }
    if (ratio > entry.ratio) entry.ratio = ratio;
    // Spreading an already-applied copy must not shorten a longer recipient effect.
    if (spread) duration = Math.max(duration, enemy.findBuff(THORNS_BUFF_KEY)?.timeLeft ?? 0);
  } else {
    entry = {
      lastX: enemy.x,
      lastY: enemy.y,
      dist: 0,
      secAcc: 0,
      source,
      snapshotAtk,
      ratio,
      seq: 0,
      expiring: false,
    };
    bState.thorns.set(enemy, entry);
  }
  const mySeq = ++bState.buffSeq;
  entry.seq = mySeq;
  const added = battle.addBuff(enemy, {
    key: THORNS_BUFF_KEY,
    source: entry.source,
    duration,
    durationResolved: spread,
    spread,
    refresh: 'replace',
    visible: true,
    tags: ['plugin:hsr-sunday', 'thorns'],
    onSpread({ battle, target, buff }) {
      return putThorns(battle, target, {
        source: entry.source,
        snapshotAtk: entry.source.alive ? entry.source.s.atk : entry.snapshotAtk,
        ratio: entry.ratio,
        duration: buff.timeLeft,
        spread: true,
      });
    },
    onExpire() {
      // Allow the final tick's post-movement handler to settle the 5th second cleanly before cleanup.
      if (entry.seq === mySeq) entry.expiring = true;
    },
    onRemove() {
      if (entry.seq === mySeq) bState.thorns.delete(enemy);
    },
  });
  return !!added;
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const dmgBonus = kit.num(bb?.dmg_bonus, 0.2);
    const dmgDuration = kit.num(bb?.dmg_duration, 4);
    const energyRatio = kit.num(bb?.energy_ratio, 0.1);
    const endCooldown = kit.num(bb?.end_cooldown, 4);
    const thornsRatio = kit.num(bb?.thorns_ratio, 0.5);
    const thornsDur = kit.num(bb?.thorns_duration, 5);

    return {
      skill: {
        kind: 'instant',
        trigger: 'SP_FULL',
        allyTargets: false,
        endCooldown,
        onStart({ battle, unit }) {
          battle.fx('plugin', { x: unit.x, y: unit.y, id: unit.id, skill: PAPER_DOLL_FX });
          // The Silver Rail train is no unit, so it reads this window itself.
          unit.mem.sunday.benisonUntil = battle.time + dmgDuration;
          // [ASSUMED] Sunday stands in his own range and counts as an allied unit.
          for (const ally of battle.alliesInGrid(unit)) {
            if (!ally.alive || !ally.deployed) continue;
            // Casts share one key, so several Sundays refresh the bonus instead of stacking it.
            battle.addBuff(ally, {
              key: DMG_BUFF_KEY,
              source: unit,
              duration: dmgDuration,
              refresh: 'replace',
              visible: true,
              tags: ['plugin:hsr-sunday'],
              mods: { dmgDealtMul: 1 + dmgBonus },
            });
            const energy = (ally.skill?.spCost ?? 0) * (ally.skill?.maxCharges ?? 1);
            if (energy > 0) kit.giveSp(ally, energy * energyRatio, 'skill');
          }
        },
      },
      install(battle, unit) {
        unit.mem.sunday = { dmgBonus, benisonUntil: 0, thornsRatio, thornsDur };

        // Talent: apply 5s Thorns when an Astral Express train impacts an enemy.
        battle.on(
          'damageApplied',
          (ctx) => {
            if (!unit.alive || !unit.deployed) return;
            const enemy = ctx?.target;
            if (!enemy || enemy.side !== 'enemy' || !enemy.alive) return;
            if (ctx.source?.ownerId && ctx.source.ownerId !== unit.ownerId) return;
            const tags = ctx.dmg?.tags;
            if (!Array.isArray(tags) || !tags.some((t) => TRAIN_IMPACT_TAGS.has(t))) return;
            applyThorns(battle, unit, enemy);
          },
          { owner: unit },
        );

        battle.on(
          TRAIN_IMPACT_EVENT,
          (ev) => {
            if (!unit.alive || !unit.deployed) return;
            const enemy = ev?.enemy ?? ev?.target;
            if (!enemy || enemy.side !== 'enemy' || !enemy.alive) return;
            const ownerId = ev?.ownerId ?? ev?.source?.ownerId ?? null;
            if (ownerId && ownerId !== unit.ownerId) return;
            applyThorns(battle, unit, enemy);
          },
          { owner: unit },
        );
      },
    };
  });
}
