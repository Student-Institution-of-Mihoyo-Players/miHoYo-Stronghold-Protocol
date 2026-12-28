import { kit } from 'sp:sdk@1';

const ID = 'plugin:hsr-firefly';
// The shared 庇护 effect: the strongest value on a unit counts, whoever grants it.
const PROTECT = 'protect';
const protectMods = (v) => ({ physTakenMul: 1 - v, artsTakenMul: 1 - v });
const bondsOf = (u) => u.def?.bonds ?? u.def?.raw?.bonds ?? [];

export default function setup(sp) {
  sp.kits.register('char_x_hsr_firefly_one', (bb, chess) => {
    const elite = !!chess?.isGolden;
    const healRatio = elite ? 0.3 : 0.2;
    const layerGain = elite ? 2 : 1;
    const layerCap = elite ? 8 : 4;
    const protectBase = kit.num(bb?.protect_base, 0.1);
    const protectStep = kit.num(bb?.protect_step, 0.03);
    const protectMax = kit.num(bb?.protect_max, 0.4);

    function holdProtect(battle, unit) {
      if (!unit.alive || !unit.deployed) return;
      const lost = Math.floor((1 - unit.hp / unit.s.maxHp) * 10 + 1e-9);
      const value = unit.skill.active ? protectMax : Math.min(protectMax, protectBase + protectStep * lost);
      battle.applyStrongest(unit, PROTECT, { source: unit, value, mods: protectMods, duration: 0.3 });
    }

    function onBreak(battle, unit) {
      battle.heal(unit, unit, unit.s.atk * healRatio, { self: true });
      const bonds = battle.getPlayer(unit.ownerId)?.bonds ?? {};
      for (const id of bondsOf(unit)) {
        const room = layerCap - (unit.mem.fireflyLayers.get(id) ?? 0);
        if (!bonds[id]?.active || room <= 0) continue;
        const added = battle.addLayers(unit.ownerId, id, Math.min(layerGain, room), ID, { source: unit });
        if (added > 0) unit.mem.fireflyLayers.set(id, (unit.mem.fireflyLayers.get(id) ?? 0) + added);
      }
    }

    return {
      trait: {
        onEachHit(battle, unit, victim, hit) {
          if (!victim?.alive || victim.side !== 'enemy' || hit?.kind !== 'main') return;
          const active = unit.skill.active;
          const broken = victim.toughnessRecovering;
          const strong = victim.isBoss || (victim.def?.rank && victim.def.rank !== 'NORMAL');
          battle.reduceToughness(unit, victim, active ? kit.num(bb?.skill_toughness, 25) : 10, {
            efficiency: strong ? kit.num(bb?.elite_efficiency, 0.5) : 0,
            superBreak: active ? kit.num(bb?.super_break, 0.5) : 0,
          });
          if (!broken && victim.toughnessRecovering) onBreak(battle, unit);
        },
      },
      skill: {
        kind: 'duration',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 6),
        mods: { batPct: kit.num(bb?.base_attack_time, -0.3), blockCnt: kit.num(bb?.block_cnt, 1) },
        targeting: { maxTargets: 2, canHitFly: true },
        attack: { atkScale: kit.num(bb?.atk_scale, 0.5) },
        onStart({ battle, unit }) {
          battle.dealHPLose({ source: unit, target: unit, amount: unit.hp * kit.num(bb?.hp_cost, 0.3) });
          holdProtect(battle, unit);
        },
      },
      install(battle, unit) {
        unit.mem.fireflyLayers = new Map();
        battle.on(
          'beforeStatus',
          (ctx) => {
            if (ctx.target === unit && ctx.status === 'stun' && unit.skill.active) ctx.cancel = true;
          },
          { owner: unit },
        );
        battle.on('deploy', (ctx) => ctx.unit === unit && holdProtect(battle, unit), { owner: unit });
        battle.every(0.25, () => holdProtect(battle, unit), { owner: unit });
      },
    };
  });
}
