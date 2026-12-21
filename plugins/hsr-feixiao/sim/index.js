import { constants, kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_feixiao_one';
const EQUIP_BAT_KEY = 'plugin:hsr-feixiao:equip-bat';
const SKILL_AMP_KEY = 'plugin:hsr-feixiao:terrasplit-amp';
const WIND_SLASH_FX = 'plugin:hsr-feixiao:wind_slash';
const COLS = constants.COLS;

function syncEquipInterval(battle, unit, perItemBatPct) {
  const count = Array.isArray(unit.items) ? unit.items.length : 0;
  const existing = unit.findBuff(EQUIP_BAT_KEY);
  if (count <= 0) {
    if (existing) battle.removeBuff(unit, existing);
    return;
  }
  battle.addBuff(unit, {
    key: EQUIP_BAT_KEY,
    source: unit,
    refresh: 'replace',
    visible: false,
    tags: ['plugin:hsr-feixiao', 'trait'],
    mods: { batPct: perItemBatPct * count },
  });
}

function enemyInFeixiaoRange(battle, unit, enemy) {
  if (!enemy || enemy.side !== 'enemy' || !unit.rangeKeys) return false;
  if (unit.rangeKeySet?.has(Math.round(enemy.y) * COLS + Math.round(enemy.x))) return true;
  return battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).includes(enemy);
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const ammoCount = Math.max(1, Math.round(kit.num(bb?.ammo, 6)));
    const baseBonus = kit.num(bb?.base_bonus, 1);
    const stackBonus = kit.num(bb?.stack_bonus, 0.02);
    const spOnHit = kit.num(bb?.sp_on_hit, 0.5);
    const equipBatPct = kit.num(bb?.equip_bat_pct, -0.2);
    const endCooldown = kit.num(bb?.end_cooldown, 6);

    return {
      skill: {
        kind: 'ammo',
        trigger: 'DEFAULT',
        ammo: ammoCount,
        allyTargets: false,
        endCooldown,
        onStart({ battle, unit }) {
          const state = unit.mem.feixiao;
          if (!state) return;
          const consumed = state.stacks.count;
          state.stacks.count = 0;
          battle.addBuff(unit, {
            key: SKILL_AMP_KEY,
            source: unit,
            refresh: 'replace',
            visible: true,
            tags: ['plugin:hsr-feixiao', 'skill'],
            mods: { dmgDealtMul: 1 + baseBonus + stackBonus * consumed },
            data: { consumed },
          });
        },
        onAttack({ battle, unit, target }) {
          if (target) {
            battle.fx('plugin', { x: target.x, y: target.y, id: target.id, skill: WIND_SLASH_FX });
          } else {
            battle.fx('plugin', { x: unit.x, y: unit.y, id: unit.id, skill: WIND_SLASH_FX });
          }
        },
        onEnd({ battle, unit }) {
          battle.removeBuff(unit, SKILL_AMP_KEY);
        },
      },
      install(battle, unit) {
        const stacks = { id: 'feihuang', count: 0, max: 999 };
        unit.mem.traitStacks = [stacks];
        unit.mem.feixiao = { stacks };
        syncEquipInterval(battle, unit, equipBatPct);

        battle.on(
          'deploy',
          ({ unit: arrived }) => {
            if (arrived === unit) syncEquipInterval(battle, unit, equipBatPct);
          },
          { owner: unit },
        );

        battle.on(
          'damageApplied',
          (ctx) => {
            if (!unit.alive || !unit.deployed) return;
            const enemy = ctx?.target;
            if (!enemy || enemy.side !== 'enemy' || !(ctx.amount > 0)) return;
            const dmgType = ctx.dmg?.type ?? 'phys';
            if (dmgType === 'true') return;
            if (!enemyInFeixiaoRange(battle, unit, enemy)) return;
            if (stacks.count < stacks.max) stacks.count += 1;
            kit.giveSp(unit, spOnHit, 'talent');
          },
          { owner: unit },
        );

        battle.on(
          'death',
          ({ unit: departed }) => {
            if (departed === unit) battle.removeBuff(unit, SKILL_AMP_KEY);
          },
          { owner: unit },
        );
      },
    };
  });
}
