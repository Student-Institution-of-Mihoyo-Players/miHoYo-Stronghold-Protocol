import { kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_tribbie_one';
const ID = 'plugin:hsr-tribbie';

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb, chess) => {
    const dmgBonus = kit.num(bb?.dmg_bonus, 0.3);
    const allyEnergy = kit.num(bb?.ally_attack_sp, 0.2);
    const openingScale = kit.num(bb?.atk_scale, 1);
    const ratio = kit.num(bb?.additional_atk_scale, 0.2);
    // Same numbers as `hsr_layer_cap` in data/trait.json: a kit cannot read garrison records.
    const layerCap = chess?.isGolden ? 14 : 7;

    return {
      skill: {
        kind: 'duration',
        // [ASSUMED] Starts when an enemy is in her range, like the other timed skills.
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 6),
        onStart({ battle, unit }) {
          const { coverage } = unit.mem.tribbie;
          for (const target of [...kit.enemiesInGrid(battle, unit, null)])
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys', // [ASSUMED] same type as her basic attack
              amount: unit.s.atk * openingScale,
              isSkill: true,
              tags: ['skill', ID],
            });
          // After the opening hit, so that it adds no damage of its own.
          coverage.additional(true);
        },
        onEnd({ unit }) {
          unit.mem.tribbie.coverage.additional(false);
        },
      },
      install(battle, unit) {
        // The engine watches the field: listeners and a timer here would spend the action budget in a long battle.
        unit.mem.tribbie = {
          coverage: battle.cover(unit, {
            id: ID,
            // [ASSUMED] One bonus however many copies cover a character.
            buffs: [
              { key: `${ID}:dmg`, area: 'range', mods: { dmgDealtMul: 1 + dmgBonus } },
              // Trait: each copy raises the caps on its own, so two of them add up.
              { key: `${ID}:cap:${unit.id}`, area: 'beside', data: { hsrLayerCap: layerCap } },
            ],
            // Her own attack already gives the normal 1 energy.
            attackSp: allyEnergy,
            // [ASSUMED] Same-name effects do not stack: only the covering Tribbie with the highest ATK adds damage.
            additionalRatio: ratio,
          }),
        };
      },
    };
  });
}
