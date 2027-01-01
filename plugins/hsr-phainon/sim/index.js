// The skill diagram is centred two columns ahead.
const expanded = [];
for (let r = -3; r <= 3; r++)
  for (let c = -3; c <= 3; c++) if (Math.abs(r) + Math.abs(c) <= 4) expanded.push([r, c + 2]);
export default function setup(sp) {
  sp.kits.register('char_x_hsr_phainon_one', () => ({
    install(battle, unit) {
      const saved = battle.getPlayer(unit.ownerId)?.input?.units?.find((p) => p.uid === unit.uid)?.coreflame;
      if (saved)
        battle.addBuff(unit, { key: 'phainon:prep', source: unit, mods: saved, persist: true, allowDead: true });
    },
    skill: {
      kind: 'duration',
      trigger: 'SP_FULL',
      endCooldown: 33550336,
      targeting: { rangeGrid: expanded, maxTargets: 8 },
      onStart({ battle, unit }) {
        const mods = { atkFlat: 0, hpFlat: 0, defFlat: 0, blockCnt: 0 };
        const fuel = battle
          .unitsInGrid(unit, unit.rangeGrid, { side: 'ally' })
          .filter((a) => a !== unit && a.kind === 'op' && a.alive && a.ownerId === unit.ownerId);
        for (const ally of fuel) {
          mods.atkFlat += ally.s.atk;
          mods.hpFlat += ally.s.maxHp * 0.5;
          mods.defFlat += ally.s.def * 0.3;
          mods.blockCnt += ally.s.blockCnt;
          battle.retreat(ally, { permanent: true });
        }
        battle.addBuff(unit, { key: 'phainon:coreflame', source: unit, mods, visible: true });
        unit.mem.meteor = 0;
      },
      onTick({ battle, unit, dt }) {
        unit.mem.meteor += dt;
        if (unit.mem.meteor + 1e-9 < 5) return;
        unit.mem.meteor -= 5;
        for (const target of battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true })) {
          for (let i = 0; i < 5 && target.alive; i++)
            battle.dealDamage({
              source: unit,
              target,
              type: 'phys',
              amount: unit.s.atk,
              isSkill: true,
              tags: ['phainon:meteor'],
            });
        }
      },
    },
  }));
}
