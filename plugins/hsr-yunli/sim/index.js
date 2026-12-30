import { kit, targeting } from 'sp:sdk@1';

const ID = 'plugin:hsr-yunli';
const INVINCIBLE = `${ID}:invincible`;
const BLOCK = `${ID}:equipment-block`;
// The shared 庇护 effect: the strongest value on a unit counts, whoever grants it.
const PROTECT = 'protect';
const protectMods = (v) => ({ physTakenMul: 1 - v, artsTakenMul: 1 - v });
const PROTECT_HOLD = 0.3;
const PROTECT_REFRESH = 0.25;
// The sword leaves her own tile and crosses the 3 tiles in front of her.
// [ASSUMED] Her own tile counts as the start of the path.
const PATH = [
  [0, 0],
  [0, 1],
  [0, 2],
  [0, 3],
];

export default function setup(sp) {
  sp.kits.register('char_x_hsr_yunli_one', (bb) => {
    const protect = kit.num(bb?.protect, 0.3);
    const recordRatio = kit.num(bb?.record_ratio, 0.5);

    /** Short and refreshed: the shared effect may belong to someone else, so it is never removed by hand. */
    function holdProtect(battle, unit) {
      const duration = Math.min(PROTECT_HOLD, unit.skill.timeLeft);
      if (!(duration > 0)) return;
      battle.applyStrongest(unit, PROTECT, { source: unit, value: protect, mods: protectMods, duration });
      unit.mem.yunliProtectAt = battle.time + PROTECT_REFRESH;
    }

    function sweep(battle, unit, record) {
      const keys = targeting.absoluteRangeKeys(PATH, unit.tileR, unit.tileC, unit.dir);
      for (const target of battle.enemiesInKeys(keys, unit, { canHitFly: false })) {
        battle.dealDamage({
          source: unit,
          target,
          type: 'phys',
          amount: unit.s.atk * kit.num(bb?.atk_scale, 1),
          isSkill: true,
          tags: ['skill', ID],
        });
        const amount = record * kit.num(bb?.true_scale, 1);
        // True DMG is no attack damage and ignores every modifier and shield.
        if (target.alive && amount > 0)
          battle.dealDamage({ source: unit, target, type: 'true', amount, fixedTrue: true, tags: [ID] });
        if (target.alive) battle.applyStatus(target, 'stun', { source: unit, duration: kit.num(bb?.stun, 1) });
      }
    }

    return {
      skill: {
        kind: 'duration',
        // [ASSUMED] The parry starts with a hit: blocking an enemy is not needed, so ranged attackers count.
        trigger: 'TAKE_DAMAGE',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 5),
        attack: { noAttack: true },
        onStart({ battle, unit }) {
          unit.mem.yunliRecord = 0;
          holdProtect(battle, unit);
        },
        onTick({ battle, unit }) {
          if (battle.time + 1e-9 >= unit.mem.yunliProtectAt) holdProtect(battle, unit);
        },
        onEnd({ battle, unit, reason }) {
          const record = unit.mem.yunliRecord;
          unit.mem.yunliRecord = 0;
          // Knocked out or withdrawn: nobody is left to swing the sword.
          if (reason !== 'death' && unit.alive && unit.deployed) sweep(battle, unit, record);
        },
      },
      install(battle, unit) {
        unit.mem.yunliRecord = 0;
        unit.mem.yunliProtectAt = 0;
        battle.on(
          'damageApplied',
          ({ target, dmg, hpRemoved }) => {
            if (target === unit && unit.skill.active && dmg.type !== 'true')
              unit.mem.yunliRecord += hpRemoved * recordRatio;
          },
          { owner: unit },
        );
        // Ahead of one-time rescues of other characters.
        battle.on(
          'fatal',
          (ctx) => {
            if (ctx.unit !== unit || ctx.prevented || !unit.skill.active) return;
            ctx.prevented = true;
            // [ASSUMED] The prevented hit takes nothing: she keeps the HP she had before it.
            unit.hp = Math.max(1, ctx.before);
            battle.addBuff(unit, {
              key: INVINCIBLE,
              source: unit,
              duration: kit.num(bb?.invincible, 1),
              refresh: 'replace',
              visible: true,
              flags: { invulnerable: true },
            });
            unit.skill.stop();
          },
          { owner: unit, priority: 10 },
        );
        battle.on(
          'deploy',
          (ctx) => {
            if (ctx.unit !== unit) return;
            unit.mem.yunliRecord = 0;
            const held = unit.items?.length ?? 0;
            if (held > 0)
              battle.addBuff(unit, { key: BLOCK, source: unit, refresh: 'replace', mods: { blockCnt: held } });
          },
          { owner: unit },
        );
      },
    };
  });
}
