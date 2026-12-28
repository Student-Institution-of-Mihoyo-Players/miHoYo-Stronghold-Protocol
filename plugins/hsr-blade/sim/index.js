import { kit } from 'sp:sdk@1';

const QUINTET = 'bond_x_currency_protocol_high_cloud_quintet';
const ATK_KEY = 'plugin:hsr-blade:quintet-atk';
const REVIVE_KEY = 'plugin:hsr-blade:revive';

export default function setup(sp) {
  sp.kits.register('char_x_hsr_blade_one', (bb, chess) => {
    const layersPerStep = chess?.isGolden ? 2 : 3;

    function syncAtk(battle, unit) {
      if (!unit.alive || !unit.deployed) return;
      const layers = battle.getPlayer(unit.ownerId)?.bonds?.[QUINTET]?.layers ?? 0;
      const value = 0.01 * Math.floor(layers / layersPerStep);
      const current = unit.findBuff(ATK_KEY);
      if ((current?.data?.value ?? 0) === value) return;
      if (value > 0) battle.addBuff(unit, { key: ATK_KEY, source: unit, mods: { atkPct: value }, data: { value } });
      else battle.removeBuff(unit, ATK_KEY);
    }

    return {
      skill: {
        kind: 'instant',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 5),
        onStart({ battle, unit }) {
          unit.skillAnimUntil = Math.max(unit.skillAnimUntil ?? 0, battle.time + 0.9);
          const amount = unit.s.maxHp * kit.num(bb?.hp_scale, 1);
          for (const target of kit.enemiesInGrid(battle, unit, null, { groundOnly: true, canHitFly: false }))
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys',
              amount,
              isSkill: true,
              tags: ['skill', 'plugin:hsr-blade'],
            });
          battle.heal(unit, unit, kit.num(bb?.heal, 200), { self: true });
        },
      },
      install(battle, unit) {
        // The limit is the block count above one: five block gives four revivals per battle.
        const limit = Math.max(0, unit.base.blockCnt - 1);
        unit.mem.bladeRevives = 0;
        battle.on(
          'fatal',
          (ctx) => {
            if (ctx.unit !== unit || ctx.prevented || unit.mem.bladeRevives >= limit) return;
            unit.mem.bladeRevives += 1;
            ctx.prevented = true;
            unit.hp = Math.max(1, unit.s.maxHp * kit.num(bb?.revive_hp, 0.5));
            battle.addBuff(unit, {
              key: REVIVE_KEY,
              source: unit,
              refresh: 'stack',
              maxStacks: limit,
              persist: true,
              visible: true,
              mods: { blockCnt: -1 },
            });
            // Cast after the lethal hit has settled.
            battle.after(0.1, () => unit.alive && unit.deployed && unit.skill.activate('talent', { extra: true }), {
              owner: unit,
            });
          },
          { owner: unit, priority: -50 },
        );
        battle.on('battleStart', () => syncAtk(battle, unit), { owner: unit });
        battle.on('deploy', (ctx) => ctx.unit === unit && syncAtk(battle, unit), { owner: unit });
        battle.every(1, () => syncAtk(battle, unit), { owner: unit });
      },
    };
  });
}
