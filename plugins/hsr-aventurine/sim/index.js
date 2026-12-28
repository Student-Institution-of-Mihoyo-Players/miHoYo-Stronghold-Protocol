import { kit } from 'sp:sdk@1';

const SHIELD = 'plugin:hsr-aventurine:shield';

/** Damage from a basic attack or a skill hit. Damage over time and true damage do not count. */
const attackDamage = (dmg) =>
  !!dmg &&
  (dmg.isAttack || dmg.isSkill) &&
  dmg.type !== 'true' &&
  dmg.attackType !== 'BUFF' &&
  !dmg.tags?.some((tag) => tag === 'dot' || tag === 'periodic');

export default function setup(sp) {
  sp.kits.register('char_x_hsr_aventurine_one', (bb) => {
    const ratio = kit.num(bb?.shield_def_ratio, 0.02);
    const gap = kit.num(bb?.shield_interval, 0.1);

    const put = (battle, unit, shield) =>
      battle.addBuff(unit, { key: SHIELD, source: unit, refresh: 'replace', visible: true, shield });

    return {
      skill: {
        kind: 'duration',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 7),
        mods: { defPct: kit.num(bb?.def, 1), blockCnt: kit.num(bb?.block_cnt, 3) },
      },
      install(battle, unit) {
        unit.mem.aventurineReady = 0;
        battle.on(
          'damageApplied',
          ({ source, target, dmg }) => {
            if (battle.time + 1e-9 < unit.mem.aventurineReady || !unit.alive || !unit.deployed) return;
            if (target?.side !== 'enemy' || source?.side !== 'ally' || !attackDamage(dmg)) return;
            if (!battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).includes(target)) return;
            unit.mem.aventurineReady = battle.time + gap;
            put(battle, unit, (unit.findBuff(SHIELD)?.shield ?? 0) + unit.s.def * ratio);
          },
          { owner: unit },
        );
        // Shield rule of the design archive: lose a quarter each second, gone below 50.
        battle.every(
          1,
          () => {
            const buff = unit.findBuff(SHIELD);
            if (!buff) return;
            const left = buff.shield * 0.75;
            if (left < 50) battle.removeBuff(unit, buff);
            else put(battle, unit, left);
          },
          { owner: unit },
        );
      },
    };
  });
}
