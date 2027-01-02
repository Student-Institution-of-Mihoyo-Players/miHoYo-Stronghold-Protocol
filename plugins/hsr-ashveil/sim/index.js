export default function setup(sp) {
  sp.kits.register('char_x_hsr_ashveil_one', (_, chess) => ({
    install(battle, unit) {
      const step = chess.isGolden ? 4 : 2;
      const counts = new Map();
      let kills = 0,
        extra = false;
      const live = () => unit.alive && unit.deployed;
      const allies = () =>
        battle.unitsInGrid(unit, unit.rangeGrid, { side: 'ally' }).filter((a) => a.ownerId === unit.ownerId && a.alive);
      battle.every(
        0.2,
        () => {
          if (live())
            for (const ally of allies())
              battle.addBuff(ally, {
                key: 'ashveil:atk',
                duration: 0.25,
                source: unit,
                refresh: 'replace',
                mods: { atkPct: 0.2 },
              });
        },
        { owner: unit },
      );
      battle.on(
        'attack',
        ({ attacker }) => {
          if (extra || !live() || attacker.side !== 'ally' || !allies().includes(attacker)) return;
          const count = (counts.get(attacker) ?? 0) + 1;
          counts.set(attacker, count % 5);
          if (count === 5) {
            extra = true;
            try {
              battle.forceAttack(unit);
            } finally {
              extra = false;
            }
          }
        },
        { owner: unit },
      );
      battle.on(
        'death',
        ({ unit: victim, killer }) => {
          if (
            !live() ||
            kills >= 16 ||
            victim.side !== 'enemy' ||
            killer?.kind !== 'op' ||
            killer.ownerId !== unit.ownerId ||
            !battle.unitsInGrid(unit, [[0, 1]], { side: 'ally' }).includes(killer)
          )
            return;
          kills++;
          for (const id of killer.def.bonds ?? [])
            if (battle.getPlayer(unit.ownerId).bonds[id]?.active)
              battle.addLayers(unit.ownerId, id, step, 'ashveil', { source: unit });
        },
        { owner: unit },
      );
    },
    trait: {
      onEachHit(battle, unit, target, hit) {
        if (!unit.skill.active || !target.alive || hit.kind !== 'main' || !(hit.dealt > 0)) return;
        battle.applyStatus(target, 'fear', { source: unit, duration: 3 });
        battle.addBuff(target, {
          key: 'ashveil:feast',
          source: unit,
          refresh: 'replace',
          duration: 3,
          mods: { defMul: 0.7, dmgTakenMul: 1.3 },
        });
      },
    },
    skill: { kind: 'duration', trigger: 'SEARCH', allyTargets: false, endCooldown: 10 },
  }));
}
