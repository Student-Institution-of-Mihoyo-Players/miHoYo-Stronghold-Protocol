import { constants, kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_the_herta_one';
const ID = 'plugin:hsr-the-herta';
const MARK = `${ID}:interpretation`;
const bondsOf = (u) => u.def?.bonds ?? u.def?.raw?.bonds ?? [];

// [ASSUMED] Every copy of The Herta owns its stacks: she reads, spends and resets only her own.
const markKey = (unit) => `${MARK}:${unit.id}`;
const stacksOn = (unit, enemy) => enemy.findBuff(markKey(unit))?.data.stacks ?? 0;

/** Raise the stacks to `count`. The count lives in the mark's data, so a hit on a marked enemy needs no new buff. */
function setStacks(battle, unit, enemy, count) {
  const mark = enemy.findBuff(markKey(unit));
  if (mark) {
    mark.data.stacks = count;
    return true;
  }
  return !!battle.addBuff(enemy, {
    key: markKey(unit),
    source: unit,
    debuff: false,
    // Not a debuff, but the AoE ATK bond may spread it.
    tags: ['hsr:spreadableMark'],
    data: { stacks: count },
    // [ASSUMED] The recipient keeps the higher of its own and the copied stacks.
    onSpread: ({ battle: b, target, buff }) =>
      setStacks(b, unit, target, Math.max(stacksOn(unit, target), buff.data.stacks)),
  });
}

/** Attack damage: a basic attack or skill hit of an ally. DoT, True DMG and gauge fills are not. */
function isAttackDamage(source, dmg) {
  return (
    source?.side === 'ally' &&
    (dmg?.isAttack || dmg?.isSkill) &&
    dmg.type !== 'true' &&
    dmg.type !== 'element' &&
    dmg.attackType !== 'BUFF' &&
    !dmg.tags?.some((t) => t === 'dot' || t === 'periodic')
  );
}

function inRange(battle, unit, enemy) {
  if (unit.rangeKeySet?.has(Math.round(enemy.y) * constants.COLS + Math.round(enemy.x))) return true;
  return battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true }).includes(enemy);
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb, chess) => {
    const layerGain = chess?.isGolden ? 4 : 2;
    const layerCap = chess?.isGolden ? 8 : 4;
    const stackScale = kit.num(bb?.stack_scale, 0.02);
    const spOnHit = kit.num(bb?.sp_on_hit, 0.5);
    const coldDuration = kit.num(bb?.cold_duration, 4);

    function gainLayers(battle, unit) {
      const bonds = battle.getPlayer(unit.ownerId)?.bonds ?? {};
      const gained = unit.mem.theHertaLayers;
      for (const id of bondsOf(unit)) {
        const room = layerCap - (gained.get(id) ?? 0);
        if (!bonds[id]?.active || room <= 0) continue;
        const added = battle.addLayers(unit.ownerId, id, Math.min(layerGain, room), ID, { source: unit });
        if (added > 0) gained.set(id, (gained.get(id) ?? 0) + added);
      }
    }

    return {
      skill: {
        kind: 'ammo',
        trigger: 'DEFAULT',
        ammo: Math.max(1, Math.round(kit.num(bb?.ammo, 4))),
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 12),
        targeting: { maxTargets: kit.num(bb?.max_target, 5) },
        attack: {
          atkScale: kit.num(bb?.atk_scale, 1),
          // [ASSUMED] No splash during the skill.
          splashRadius: 0,
          // Instant, so the last strike reads the stacks before the end of the skill resets them.
          projectile: 'beam',
          // Additive to the 100% multiplier. Runs before the hit adds its own stacks.
          dmgMul: (battle, unit, target) => 1 + stackScale * stacksOn(unit, target),
          onEachHit({ battle, unit, target }) {
            if (target?.alive && target.side === 'enemy')
              battle.applyStatus(target, 'cold', { source: unit, duration: coldDuration });
          },
        },
        onStart({ battle, unit }) {
          gainLayers(battle, unit);
        },
        onEnd({ battle, unit }) {
          for (const enemy of battle.enemies)
            if (enemy.findBuff(markKey(unit))) battle.removeBuff(enemy, markKey(unit));
        },
      },
      install(battle, unit) {
        unit.mem.theHertaLayers = new Map();
        battle.on(
          'damageApplied',
          ({ source, target, dmg }) => {
            if (!unit.alive || !unit.deployed || target?.side !== 'enemy' || !isAttackDamage(source, dmg)) return;
            if (!inRange(battle, unit, target)) return;
            const times = source === unit ? 2 : 1;
            setStacks(battle, unit, target, stacksOn(unit, target) + times);
            kit.giveSp(unit, spOnHit * times, 'talent');
          },
          { owner: unit },
        );
      },
    };
  });
}
