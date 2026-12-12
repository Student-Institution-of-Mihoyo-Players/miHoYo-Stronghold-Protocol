const TOKEN = 'token_x_hsr_aglaea_garmentmaker';
const SPEED = 'plugin:hsr-aglaea:weave-speed';
const THREAD = 'plugin:hsr-aglaea:thread';

function resetPair(state) {
  state.pair = 0;
  state.ready = false;
}

function markedInReach(battle, sprite, target) {
  return target && battle.enemiesInKeys(sprite.rangeKeys, sprite, sprite.profile).includes(target);
}

function weave(battle, unit, target, hit) {
  const state = unit.mem.aglaea;
  if (!unit.alive || hit.kind !== 'main' || state.lastAttack === hit.attackId) return;
  state.lastAttack = hit.attackId;
  if (hit.dealt <= 0 || !target.alive || target.side !== 'enemy') return;
  const continuing = state.target === target;
  if (!continuing) {
    resetPair(state);
    battle.fx('sandChainsCharged', { x: target.x, y: target.y, from: unit.id, to: target.id });
  }
  state.target = target;
  battle.addBuff(unit, {
    key: THREAD,
    duration: 3,
    onExpire() {
      state.target = null;
      resetPair(state);
    },
  });
  if (!continuing || !unit.skill.active || !state.sprite?.alive || state.ready) return;
  if (++state.pair === 2) {
    state.ready = !!markedInReach(battle, state.sprite, target);
    state.pair = 0;
  }
}

function spriteKit(owner, state) {
  let markedAtStart = null;
  return {
    trait: {
      beforeAttack(battle, sprite, ctx) {
        const marked = markedInReach(battle, sprite, state.target);
        markedAtStart = state.target?.id;
        if (marked) ctx.targets = [state.target];
        const joint = marked && state.ready && owner.skill.active;
        ctx.profile.dmgType = joint ? 'arts' : 'phys';
        ctx.profile.atk = owner.s.atk;
        ctx.profile.atkScale = joint ? 0.6 : 0.35;
        if (joint) {
          ctx.strikeSlot = 0;
          resetPair(state);
          battle.fx('plugin', {
            x: state.target.x,
            y: state.target.y,
            id: state.target.id,
            skill: 'plugin:hsr-aglaea:garmentmaker',
          });
        }
      },
      onEachHit(battle, sprite, victim, hit) {
        const stacks = state.speedStacks;
        if (
          hit.kind !== 'main' ||
          hit.dealt <= 0 ||
          !sprite.alive ||
          markedAtStart !== victim.id ||
          stacks.count >= stacks.max
        )
          return;
        stacks.count++;
        const boost = { key: SPEED, mods: { aspd: stacks.count * 6 } };
        battle.addBuff(sprite, boost);
        if (owner.skill.active) battle.addBuff(owner, boost);
      },
    },
  };
}

function spriteStats(owner) {
  return { maxHp: owner.s.maxHp * 0.45, def: owner.s.def * 0.6, atk: owner.s.atk * 0.35 };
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
    stats: spriteStats(owner),
    kit: spriteKit(owner, state),
  });
  if (!sprite) return;
  state.sprite = sprite;
  linkSprite(battle, owner, sprite);
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_aglaea_one', () => ({
    trait: { onEachHit: weave },
    skill: {
      kind: 'duration',
      allyTargets: false,
      onStart({ battle, unit }) {
        resummon(battle, unit);
        battle.addBuff(unit, { key: SPEED, mods: { aspd: 6 * unit.mem.aglaea.speedStacks.count } });
      },
      onEnd({ battle, unit }) {
        resetPair(unit.mem.aglaea);
        battle.removeBuff(unit, SPEED);
      },
    },
    install(battle, unit) {
      const speedStacks = { id: 'garmentmaker-speed', count: 0, max: 4 };
      const prepared = battle.allyUnits.find((u) => u.kind === 'token' && u.defId === TOKEN && u.ownerUnit === unit);
      const state = (unit.mem.aglaea = { prepared, sprite: null, target: null, speedStacks, lastAttack: 0 });
      unit.mem.traitStacks = [speedStacks];
      resetPair(state);
      battle.on(
        'death',
        ({ unit: departed }) => {
          if (departed === state.target || departed === unit) {
            state.target = null;
            resetPair(state);
          }
          if (departed === unit && state.sprite?.alive) battle.retreat(state.sprite, { permanent: true });
          if (departed === state.sprite) {
            state.sprite = null;
            speedStacks.count = 0;
            resetPair(state);
            battle.removeBuff(unit, SPEED);
          }
        },
        { owner: unit },
      );
      if (!prepared) return;
      battle._setupUnit(prepared, spriteKit(unit, state));
      unit.skill.addTriggerRange(() => {
        if (state.sprite?.alive) return [state.sprite];
        // The prepared piece retains the cross, facing and range keys of its last deployment.
        return returnTile(battle, state) ? [{ keys: prepared.rangeKeys, profile: prepared.profile }] : [];
      });
      battle.on(
        'deploy',
        ({ unit: arrived, initial, move }) => {
          if (move) return;
          if (arrived === unit) {
            if (initial) {
              Object.assign(prepared.base, spriteStats(unit));
              prepared.markDirty();
            } else {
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
