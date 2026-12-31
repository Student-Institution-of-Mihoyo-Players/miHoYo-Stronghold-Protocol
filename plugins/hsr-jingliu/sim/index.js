import { kit } from 'sp:sdk@1';

const ID = 'plugin:hsr-jingliu';
const QUINTET = 'bond_x_currency_protocol_high_cloud_quintet';
const HP_KEY = `${ID}:quintet-hp`;
const NEIGHBOURS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
];
// [ASSUMED] Ground enemies only, like her basic attack and Blade's skill.
const GROUND = { groundOnly: true, canHitFly: false };

export default function setup(sp) {
  sp.kits.register('char_x_hsr_jingliu_one', (bb, chess) => {
    const layersPerStep = chess?.isGolden ? 2 : 3;
    const drainRatio = kit.num(bb?.drain_ratio, 0.01);
    const coldDuration = kit.num(bb?.cold_duration, 3);

    /** The bond need not be active: its layers alone count. */
    function syncHp(battle, unit) {
      if (!unit.alive || !unit.deployed) return;
      const layers = battle.getPlayer(unit.ownerId)?.bonds?.[QUINTET]?.layers ?? 0;
      const value = 0.01 * Math.floor(layers / layersPerStep);
      if ((unit.findBuff(HP_KEY)?.data?.value ?? 0) === value) return;
      if (value > 0)
        battle.addBuff(unit, {
          key: HP_KEY,
          source: unit,
          refresh: 'replace',
          mods: { hpPct: value },
          data: { value },
        });
      else battle.removeBuff(unit, HP_KEY);
    }

    function drain(battle, unit) {
      // The margin absorbs rounding when a Max HP change rescales full HP.
      if (!unit.alive || !unit.deployed || unit.hp >= unit.s.maxHp - 1e-6) return;
      let total = 0;
      for (const ally of kit.alliesInGridOf(battle, unit, NEIGHBOURS)) {
        // Characters only, no summons. 1% of the current HP can never be lethal.
        if (ally === unit || ally.kind !== 'op') continue;
        total += battle.dealHPLose({ source: unit, target: ally, amount: ally.hp * drainRatio, tags: [ID] });
      }
      if (total > 0) battle.heal(unit, unit, total, { self: true });
    }

    return {
      skill: {
        kind: 'instant',
        // An extra cast (Combo, High-Cloud Quintet) needs an enemy in range as well.
        trigger: { rule: 'SEARCH', rangeOnly: true, canHitFly: false },
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 6),
        onStart({ battle, unit }) {
          unit.skillAnimUntil = Math.max(unit.skillAnimUntil ?? 0, battle.time + 0.9);
          const amount = unit.s.maxHp * kit.num(bb?.hp_scale, 0.5);
          for (const target of kit.enemiesInGrid(battle, unit, null, GROUND)) {
            if (!target.alive) continue;
            battle.dealDamage({ source: unit, target, type: 'phys', amount, isSkill: true, tags: ['skill', ID] });
            // The shared status turns a second Cold into Freeze.
            if (target.alive) battle.applyStatus(target, 'cold', { source: unit, duration: coldDuration });
          }
        },
      },
      install(battle, unit) {
        const sync = () => syncHp(battle, unit);
        battle.on('battleStart', sync, { owner: unit });
        battle.on('deploy', (ctx) => ctx.unit === unit && sync(), { owner: unit });
        // A quarter second, not every tick: each callback spends the plugin's action budget.
        battle.every(0.25, sync, { owner: unit });
        battle.every(1, () => drain(battle, unit), { owner: unit });
      },
    };
  });
}
