export default function setup(sp) {
  sp.kits.register('char_x_hsr_aha_one', () => ({
    install(battle, unit) {
      let until = 0,
        total = 0;
      function settle() {
        const pool = total * 0.1;
        total = until = 0;
        if (!pool || !unit.alive || !unit.deployed) return;
        const enemies = battle.enemies.filter((e) => e.alive && e.deployed && !e.hidden);
        const bosses = enemies.filter((e) => e.isBoss).length;
        const reserve = bosses > 0 && bosses * 2 < enemies.length;
        for (const target of enemies) {
          const share = reserve ? 0.5 / (target.isBoss ? bosses : enemies.length - bosses) : 1 / enemies.length;
          battle.dealDamage({ source: unit, target, type: 'true', amount: pool * share, tags: ['aha:finale'] });
        }
      }
      battle.on(
        'hsr:ahaMoment',
        ({ ownerId, duration }) => {
          if (ownerId !== unit.ownerId) return;
          if (until) settle();
          until =
            battle.time +
            (duration ??
              Math.min(
                30,
                14 + 0.01 * (battle.getPlayer(ownerId).bonds.bond_x_currency_protocol_elation?.layers ?? 0),
              ));
        },
        { owner: unit },
      );
      battle.on(
        'damageApplied',
        ({ source, dmg, amount, target }) => {
          if (
            unit.alive &&
            unit.deployed &&
            battle.time < until &&
            target.side === 'enemy' &&
            source?.ownerId === unit.ownerId &&
            dmg.tags.includes('elation')
          )
            total += amount;
        },
        { owner: unit },
      );
      battle.on(
        'tick',
        () => {
          if (until && battle.time + 1e-9 >= until) settle();
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'instant',
      trigger: 'SP_FULL',
      endCooldown: 20,
      onStart({ battle, unit }) {
        battle.emit('hsr:ahaMoment', { ownerId: unit.ownerId });
        battle.elation?.gain(unit, 67);
      },
    },
  }));
}
