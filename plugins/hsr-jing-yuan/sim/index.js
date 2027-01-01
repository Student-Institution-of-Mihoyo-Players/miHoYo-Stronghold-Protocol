const TOKEN = 'token_x_hsr_jing_yuan_lightning_lord';
const BOND = 'bond_x_currency_protocol_high_cloud_quintet';
const battles = new WeakMap();
const lordOf = (battle, unit) =>
  battle.allyUnits.find((a) => a.ownerUnit === unit && a.defId === TOKEN && a.alive && a.deployed);

// One set of battle listeners for all copies, including both players on a shared Boss field.
function statesOf(battle) {
  let states = battles.get(battle);
  if (states) return states;
  states = new Map();
  battles.set(battle, states);
  battle.on('deploy', ({ unit, move }) => {
    const state = states.get(unit);
    if (!state || move) return;
    // Removal clears non-persistent buffs even if the bond layers have not changed.
    state.speed = null;
    refreshSpeed(battle, unit, state);
  });
  battle.on('death', ({ unit: lord, reason }) => {
    if (lord.removed) states.delete(lord);
    const unit = lord.ownerUnit;
    if (!states.has(unit) || lord.defId !== TOKEN || reason !== 'killed') return;
    unit.mem.fallenLord = { row: lord.tileR, col: lord.tileC, dir: lord.dir };
    if (unit.skill.active) unit.skill.end('summonLost');
  });
  battle.on('tick', () => {
    for (const [unit, state] of states) {
      if (!unit.alive || !unit.deployed) continue;
      refreshSpeed(battle, unit, state);
      if (unit.skill.active) {
        const lord = lordOf(battle, unit);
        if (!lord) unit.skill.end('summonLost');
        else attackLord(battle, unit, lord, state.hits);
      }
    }
  });
  battle.on('attack', ({ attacker }) => {
    const state = states.get(attacker);
    if (!state || ++state.attacks % 2 !== 0) return;
    state.hits.count++;
    if (state.hits.count >= 10 && !attacker.skill.active) attacker.skill.gainSp(1, 'talent');
  });
  return states;
}

function refreshSpeed(battle, unit, state) {
  const n = Math.floor((battle.getPlayer(unit.ownerId)?.bonds?.[BOND]?.layers ?? 0) / state.divisor);
  if (state.speed === n) return;
  state.speed = n;
  battle.addBuff(unit, { key: 'plugin:hsr-jing-yuan:speed', refresh: 'replace', mods: { aspd: n } });
}

function attackLord(battle, unit, lord, hits) {
  // The token has attackKind:none. Its default AI cannot attack; only this explicit cast authorizes a strike.
  // Thus even a disabled plugin leaves it idle. The engine still updates atkCd and enforces control effects.
  if (hits.count <= 0 || !lord.canAct || lord.s.flags.disarm || lord.atkCd > 0) return;
  const pool = battle.enemiesInKeys(lord.rangeKeys, lord, { canHitFly: false });
  if (pool.length && battle.forceAttack(lord, [battle.rng.pick(pool)])) {
    lord.atkCd = Math.max(lord.atkCd, lord.s.interval);
    if (--hits.count === 0) unit.skill.end('spent');
  }
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_jing_yuan_one', (_bb, chess) => {
    const divisor = chess?.isGolden ? 2 : 3;
    return {
      install(battle, unit) {
        const hits = { id: 'lightningLord', count: 0, max: Number.MAX_SAFE_INTEGER };
        unit.mem.traitStacks = [hits];
        statesOf(battle).set(unit, { hits, divisor, attacks: 0, speed: null });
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
