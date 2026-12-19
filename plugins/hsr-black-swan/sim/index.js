import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_black_swan_one';
const VULN_BUFF_KEY = 'plugin:hsr-black-swan:vuln';
const ARCANA_BUFF_KEY = 'plugin:hsr-black-swan:arcana';
const ARCANA_FX = 'plugin:hsr-black-swan:arcana_circle';

const battleStates = new WeakMap();

function stateOf(battle) {
  let st = battleStates.get(battle);
  if (!st) {
    st = { dots: new Map(), tickInstalled: false };
    battleStates.set(battle, st);
  }
  return st;
}

function ensureArcanaTick(battle) {
  const bState = stateOf(battle);
  if (bState.tickInstalled) return;
  bState.tickInstalled = true;
  battle.on('tick', ({ dt }) => {
    if (!bState.dots.size) return;
    for (const [enemy, entry] of [...bState.dots]) {
      if (!enemy.alive || !enemy.deployed) {
        bState.dots.delete(enemy);
        continue;
      }
      if (entry.source.alive) entry.snapshotAtk = entry.source.s.atk;
      entry.acc += dt;
      while (entry.ticksLeft > 0 && entry.acc + 1e-9 >= 1) {
        entry.acc -= 1;
        entry.ticksLeft -= 1;
        if (enemy.alive) {
          const atk = entry.source.alive ? entry.source.s.atk : entry.snapshotAtk;
          const amount = atk * entry.ratio;
          if (amount > 0) {
            battle.dealDamage({
              source: entry.source,
              credit: entry.source,
              target: enemy,
              amount,
              type: 'arts',
              attackType: 'BUFF',
              calculation: 'precomputed',
              isSkill: true,
              canDodge: false,
              ignoreSelect: true,
              tags: ['plugin:hsr-black-swan', 'arcana', 'dot'],
            });
          }
        }
      }
      if (entry.ticksLeft <= 0 || !enemy.alive) {
        bState.dots.delete(enemy);
        if (enemy.alive) battle.removeBuff(enemy, ARCANA_BUFF_KEY);
      }
    }
  });
}

function applyArcanaCircle(battle, source, enemy, { ratio, ticks }) {
  if (!enemy || !enemy.alive || !enemy.deployed || enemy.side !== 'enemy') return;
  ensureArcanaTick(battle);
  const bState = stateOf(battle);
  bState.dots.set(enemy, {
    source,
    snapshotAtk: source.s.atk,
    ratio,
    ticksLeft: ticks,
    acc: 0,
  });
  battle.addBuff(enemy, {
    key: ARCANA_BUFF_KEY,
    source,
    duration: ticks + 0.1,
    refresh: 'replace',
    visible: true,
    tags: ['plugin:hsr-black-swan', 'arcana', 'dot'],
  });
  battle.fx('plugin', { x: enemy.x, y: enemy.y, id: enemy.id, skill: ARCANA_FX });
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const dotRatio = kit.num(bb?.dot_ratio, 1);
    const dotTicks = Math.max(1, Math.round(kit.num(bb?.dot_duration, 5)));
    const vulnPct = kit.num(bb?.vuln_pct, 0.2);
    const vulnDur = kit.num(bb?.vuln_duration, 3);
    const endCooldown = kit.num(bb?.end_cooldown, 6);

    return {
      trait: {
        onEachHit(battle, unit, victim, hit) {
          if (!unit.alive || !victim?.alive || victim.side !== 'enemy') return;
          if (!hit || hit.kind !== 'main' || hit.isSkill) return;
          battle.addBuff(victim, {
            key: VULN_BUFF_KEY,
            source: unit,
            duration: vulnDur,
            refresh: 'replace',
            visible: true,
            tags: ['plugin:hsr-black-swan', 'vuln'],
            mods: { dmgTakenMul: 1 + vulnPct },
          });
        },
      },
      skill: {
        kind: 'instant',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown,
        onStart({ battle, unit }) {
          unit.skillAnimUntil = Math.max(unit.skillAnimUntil ?? 0, battle.time + 0.8);
          battle.fx('plugin', { x: unit.x, y: unit.y, id: unit.id, skill: ARCANA_FX });
          for (const enemy of kit.enemiesInGrid(battle, unit, null)) {
            applyArcanaCircle(battle, unit, enemy, { ratio: dotRatio, ticks: dotTicks });
          }
        },
      },
    };
  });
}
