import { kit } from 'sp:sdk@1';

const ID = 'plugin:hsr-huohuo';
const ATK_KEY = `${ID}:atk`;
const present = (u) => u.alive && u.deployed && !u.hidden;

export default function setup(sp) {
  sp.kits.register('char_x_hsr_huohuo_one', (bb, chess) => {
    const healScale = kit.num(bb?.heal_scale, 1);
    const spRatio = kit.num(bb?.sp_ratio, 0.2);
    const atkUp = kit.num(bb?.atk_up, 0.4);
    const buffDuration = kit.num(bb?.buff_duration, 10);
    const talentScale = kit.num(bb?.talent_heal_scale, 0.5);
    // The same numbers as `bond_add_count` in data/trait.json, which bounds the reported gains.
    const layerGain = chess?.isGolden ? 2 : 1;

    const others = (battle, unit) =>
      kit.alliesInGridOf(battle, unit).filter((ally) => ally !== unit && ally.kind === 'op');

    function healFor(battle, unit, target, scale) {
      battle.heal(unit, target, unit.s.atk * scale);
      battle.fx('heal', { x: target.x, y: target.y, id: target.id });
    }

    /** The injured friendly unit in range with the lowest HP percentage that can be healed. */
    const weakest = (battle, unit) =>
      battle
        .injuredAlliesInKeys(unit.rangeKeys, unit)
        .find((ally) => battle.allySelectable(ally, unit) && !ally.s.flags.healFree);

    return {
      skill: {
        kind: 'instant',
        // [ASSUMED] Waits for another operator in range. Nobody has to be injured: Energy and ATK matter as well.
        trigger: 'SEARCH',
        searchTrigger: ({ battle, unit }) => others(battle, unit).length > 0,
        heal: true,
        endCooldown: kit.num(bb?.end_cooldown, 10),
        onStart({ battle, unit }) {
          for (const ally of others(battle, unit)) {
            healFor(battle, unit, ally, healScale);
            kit.giveSp(ally, (ally.skill?.spCost ?? 0) * spRatio, 'skill');
            // [ASSUMED] One shared key: several copies refresh the bonus instead of stacking it.
            battle.addBuff(ally, {
              key: ATK_KEY,
              source: unit,
              duration: buffDuration,
              visible: true,
              mods: { atkPct: atkUp },
            });
          }
        },
      },
      install(battle, unit) {
        battle.on(
          'skillStart',
          ({ unit: caster }) => {
            if (caster?.kind !== 'op' || !present(unit)) return;
            if (!kit.alliesInGridOf(battle, unit).includes(caster)) return;
            healFor(battle, unit, caster, talentScale);
            const target = weakest(battle, unit);
            if (target) healFor(battle, unit, target, talentScale);
          },
          { owner: unit },
        );
        // Gains made here still reach the battle result (docs/SIM.md, `battleEnd`).
        battle.on(
          'battleEnd',
          () => {
            // [ASSUMED] A defeated Huohuo still triggers it, but a reserve that never took the field does not.
            if (!unit.deploySeq) return;
            for (const ally of battle.allyUnits) {
              if (ally.kind !== 'op' || ally.ownerId !== unit.ownerId || !ally.alive || !ally.deployed) continue;
              battle.traitLayers(ally, { id: ID, gain: layerGain, source: unit });
            }
          },
          { owner: unit },
        );
      },
    };
  });
}
