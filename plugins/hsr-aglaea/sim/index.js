const TOKEN = 'token_x_hsr_aglaea_garmentmaker';
const SPEED = 'plugin:hsr-aglaea:weave-speed';

function echo(battle, source, target, partner, dealt) {
  if (!(dealt > 0) || !partner?.alive || !target.alive || target.side !== 'enemy' || target.s.flags.invulnerable)
    return;
  // True damage bypasses DEF/RES, but still runs injury effects such as shields.
  battle.dealDamage({ source, target, type: 'true', amount: partner.s.atk * 0.5 });
}

function spriteKit(owner) {
  return {
    trait: {
      onEachHit(battle, sprite, target, hit) {
        echo(battle, sprite, target, owner, hit.dealt);
      },
    },
  };
}

function cast({ battle, unit, target }) {
  const state = unit.mem.aglaea;
  if (!state.sprite?.alive) return resummon(battle, unit);
  const sprite = state.sprite;
  state.speedStacks.count++;
  battle.addBuff(sprite, { key: SPEED, refresh: 'replace', mods: { aspd: 40 * state.speedStacks.count } });
  sprite.skillAnimUntil = battle.time + 0.55;
  battle.fx('plugin', { x: target.x, y: target.y, id: target.id, skill: 'plugin:hsr-aglaea:garmentmaker' });
  const dealt = battle.dealDamage({
    source: unit,
    target,
    type: 'phys',
    amount: unit.s.atk + sprite.s.atk,
    isSkill: true,
    tags: ['skill', 'plugin:hsr-aglaea'],
  });
  echo(battle, unit, target, sprite, dealt);
}

function linkSprite(battle, owner, sprite) {
  battle.fx('sandChainsCharged', { x: owner.x, y: owner.y, from: owner.id, to: sprite.id });
}

function returnTile(battle, state) {
  const { prepared } = state;
  if (!prepared?.deploySeq || state.sprite?.alive) return null;
  // [ASSUMED] A defeated sprite only returns to the tile and facing its player chose in prep.
  const { homeR: row, homeC: col } = prepared;
  return !battle.isReservedTile(row, col) && battle.grid.canStand(row, col, { ranged: false }) ? [row, col] : null;
}

function resummon(battle, owner) {
  const state = owner.mem.aglaea;
  const tile = returnTile(battle, state);
  if (!owner.alive || !tile) return;
  const sprite = battle.spawnToken(owner, TOKEN, ...tile, {
    dir: state.prepared.dir,
    stats: state.prepared.base,
    kit: spriteKit(owner),
  });
  if (!sprite) return;
  state.sprite = sprite;
  linkSprite(battle, owner, sprite);
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_aglaea_one', () => ({
    trait: {
      onEachHit(battle, unit, target, hit) {
        if (hit.kind === 'main' && !hit.isSkill)
          battle.fx('plugin', { x: target.x, y: target.y, id: target.id, skill: 'plugin:hsr-aglaea:thrust' });
        echo(battle, unit, target, unit.mem.aglaea.sprite, hit.dealt);
      },
    },
    skill: { kind: 'instant', trigger: 'SINGLE_ENEMY', allyTargets: false, endCooldown: 2, onStart: cast },
    install(battle, unit) {
      const speedStacks = { id: 'garmentmaker-speed', count: 0, max: Number.MAX_SAFE_INTEGER };
      const prepared = battle.allyUnits.find((u) => u.kind === 'token' && u.defId === TOKEN && u.ownerUnit === unit);
      const state = (unit.mem.aglaea = { prepared, sprite: null, speedStacks });
      unit.mem.traitStacks = [speedStacks];
      // Attack recovery has no base regeneration. Keep the bonus from her own active bonds.
      battle.on(
        'deploy',
        ({ unit: arrived, move }) => {
          if (arrived !== unit || move) return;
          battle.addBuff(unit, {
            key: 'plugin:hsr-aglaea:recovery',
            refresh: 'replace',
            // Remove the default baseline before the engine applies recovery multipliers.
            mods: { spRecoveryFlat: -unit.base.spRecovery },
            interval: 1,
            onTick() {
              if (unit.alive && unit.deployed && !unit.hidden && unit.s.spRecovery > 0)
                unit.skill.gainSp(unit.s.spRecovery, 'time');
            },
          });
        },
        { owner: unit },
      );
      battle.on(
        'death',
        ({ unit: departed }) => {
          if (departed === unit && state.sprite?.alive) battle.retreat(state.sprite, { permanent: true });
          if (departed === state.sprite) {
            state.sprite = null;
            speedStacks.count = 0;
          }
        },
        { owner: unit },
      );
      if (!prepared) return;
      battle._setupUnit(prepared, spriteKit(unit));
      battle.on(
        'deploy',
        ({ unit: arrived, initial, move }) => {
          if (move) return;
          if (arrived === unit) {
            if (!initial) {
              resummon(battle, unit);
            }
          } else if (arrived === prepared && initial) {
            if (!unit.alive) {
              battle.retreat(prepared, { permanent: true });
              return;
            }
            state.sprite = prepared;
            linkSprite(battle, unit, prepared);
          }
        },
        { owner: unit },
      );
    },
  }));
}
