const TOKEN = 'token_x_hsr_jing_yuan_lightning_lord';
const BOND = 'bond_x_currency_protocol_high_cloud_quintet';
const lordOf = (battle, unit) =>
  battle.allyUnits.find((a) => a.ownerUnit === unit && a.defId === TOKEN && a.alive && a.deployed);
export default function setup(sp) {
  sp.kits.register('char_x_hsr_jing_yuan_one', (_bb, chess) => {
    const divisor = chess?.isGolden ? 2 : 3;
    return {
      install(battle, unit) {
        const hits = { id: 'lightningLord', count: 0, max: Number.MAX_SAFE_INTEGER };
        unit.mem.traitStacks = [hits];
        let attacks = 0;
        let speed = null;
        function refreshSpeed() {
          const n = Math.floor((battle.getPlayer(unit.ownerId)?.bonds?.[BOND]?.layers ?? 0) / divisor);
          if (speed === n) return;
          speed = n;
          battle.addBuff(unit, { key: 'plugin:hsr-jing-yuan:speed', refresh: 'replace', mods: { aspd: n } });
        }
        battle.on(
          'deploy',
          ({ unit: deployed, move }) => {
            if (deployed !== unit || move) return;
            // Removal clears non-persistent buffs even if the bond layers have not changed.
            speed = null;
            refreshSpeed();
          },
          { owner: unit },
        );
        battle.on(
          'death',
          ({ unit: lord, reason }) => {
            if (lord.ownerUnit !== unit || lord.defId !== TOKEN || reason !== 'killed') return;
            unit.mem.fallenLord = { row: lord.tileR, col: lord.tileC, dir: lord.dir };
            if (unit.skill.active) unit.skill.end('summonLost');
          },
          { owner: unit },
        );
        battle.on(
          'tick',
          () => {
            if (!unit.alive || !unit.deployed) return;
            if (unit.skill.active && !lordOf(battle, unit)) unit.skill.end('summonLost');
            refreshSpeed();
          },
          { owner: unit },
        );
        battle.on(
          'beforeAttack',
          (ctx) => {
            const lord = ctx.attacker;
            if (lord.ownerUnit !== unit || lord.defId !== TOKEN) return;
            const pool =
              unit.skill.active && hits.count > 0
                ? battle.enemiesInKeys(lord.rangeKeys, lord, { canHitFly: false })
                : [];
            ctx.targets = pool.length ? [battle.rng.pick(pool)] : [];
          },
          { owner: unit },
        );
        battle.on(
          'attack',
          ({ attacker }) => {
            if (attacker === unit && ++attacks % 2 === 0) {
              hits.count++;
              if (hits.count >= 10 && !unit.skill.active) unit.skill.gainSp(1, 'talent');
            }
            if (attacker.ownerUnit === unit && attacker.defId === TOKEN && hits.count > 0 && --hits.count === 0)
              unit.skill.end('spent');
          },
          { owner: unit },
        );
      },
      skill: {
        kind: 'toggle',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: 6,
        searchTrigger({ battle, unit }) {
          const lord = lordOf(battle, unit);
          if (lord) return battle.enemiesInKeys(lord.rangeKeys, lord, { canHitFly: false }).length > 0;
          const site = unit.mem.fallenLord;
          // Lightning-Lord is a stationary melee summon: a legal deployment tile need not be walkable.
          return !!site && !battle.isReservedTile(site.row, site.col) && battle.grid.canStand(site.row, site.col);
        },
        onStart({ battle, unit }) {
          const site = unit.mem.fallenLord;
          if (!lordOf(battle, unit)) {
            if (!site || !battle.spawnToken(unit, TOKEN, site.row, site.col, { dir: site.dir })) {
              unit.skill.end('summonLost');
              return;
            }
          }
          unit.mem.fallenLord = null;
          const hits = unit.mem.traitStacks[0];
          hits.count += 3;
        },
      },
    };
  });
}
