const mark = 'jade:blind';
export default function setup(sp) {
  sp.kits.register('char_x_hsr_jade_one', () => ({
    install(battle, unit) {
      battle.every(
        1,
        () => {
          if (!unit.alive || !unit.deployed) return;
          const ally = battle
            .unitsInGrid(unit, [[0, 1]], { side: 'ally' })
            .find((a) => a.kind === 'op' && a.ownerId === unit.ownerId && a.alive);
          if (!ally || ally.hp <= ally.s.maxHp * 0.01) return;
          const before = ally.hp;
          battle.dealHPLose({ source: unit, target: ally, amount: ally.s.maxHp * 0.01 });
          const speed = before - ally.hp;
          if (speed > 0)
            for (const target of [unit, ally])
              battle.addBuff(target, {
                key: 'jade:speed',
                source: unit,
                mods: { aspd: speed },
                duration: 1,
                refresh: 'replace',
              });
        },
        { owner: unit },
      );
      battle.on(
        'damageApplied',
        ({ target, dmg, amount }) => {
          if (
            !unit.alive ||
            !unit.deployed ||
            target.side !== 'enemy' ||
            dmg.type === 'true' ||
            amount <= 0 ||
            target.findBuff(mark)?.source !== unit
          )
            return;
          let highest = null;
          for (const e of battle.enemies)
            if (e.alive && e.findBuff(mark)?.source === unit && (!highest || e.hp > highest.hp)) highest = e;
          if (highest)
            battle.dealDamage({ source: unit, target: highest, type: 'true', amount: amount * 0.2, tags: [mark] });
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'instant',
      trigger: { rule: 'SEARCH', rangeOnly: true, canHitFly: true },
      allyTargets: false,
      endCooldown: 10,
      onStart({ battle, unit }) {
        for (const target of battle.enemiesInKeys(unit.rangeKeys, unit, { canHitFly: true })) {
          battle.dealDamage({ source: unit, target, type: 'arts', amount: 4 * unit.s.atk, isSkill: true });
          if (!target.alive) continue;
          battle.addBuff(target, { source: unit, key: mark, duration: 10, refresh: 'replace', visible: true });
          battle.addBuff(target, {
            source: unit,
            key: 'jade:slow',
            duration: 3,
            mods: { moveMul: 0.7 },
            refresh: 'replace',
          });
        }
      },
    },
  }));
}
