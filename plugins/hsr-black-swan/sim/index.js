import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_black_swan_one';
const VULN_BUFF_KEY = 'plugin:hsr-black-swan:vuln';
const ARCANA_BUFF_KEY = 'plugin:hsr-black-swan:arcana';
const ARCANA_FX = 'plugin:hsr-black-swan:arcana_circle';

function applyArcanaCircle(battle, source, enemy, { ratio, ticks }) {
  if (!enemy?.alive || !enemy.deployed || enemy.side !== 'enemy') return;
  battle.applyDot(enemy, {
    key: ARCANA_BUFF_KEY,
    source,
    type: 'arts',
    atkRatio: ratio,
    ticks,
    tags: ['arcana'],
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
            battle.dealDamage({
              source: unit,
              target: enemy,
              type: 'arts',
              amount: unit.s.atk,
              isSkill: true,
              tags: ['arcanaImpact'],
            });
            applyArcanaCircle(battle, unit, enemy, { ratio: dotRatio, ticks: dotTicks });
          }
        },
      },
    };
  });
}
