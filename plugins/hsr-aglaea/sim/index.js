import { targeting } from 'sp:sdk@1';

const TOKEN = 'token_x_hsr_aglaea_garmentmaker';
const SPEED = 'plugin:hsr-aglaea:weave-speed';
const THREAD = 'plugin:hsr-aglaea:thread';
const PLUS = [
  [0, 0],
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
const FORWARD = { RIGHT: [0, 1], UP: [1, 0], LEFT: [0, -1], DOWN: [-1, 0] };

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

function adjacentTiles(battle, unit) {
  const [dr, dc] = FORWARD[unit.dir];
  const out = [];
  for (const [r, c] of [
    [dr, dc],
    [dc, -dr],
    [-dc, dr],
    [-dr, -dc],
  ]) {
    const row = unit.tileR + r,
      col = unit.tileC + c;
    if (
      !battle.grid.inRect(row, col) ||
      battle.isReservedTile(row, col) ||
      !battle.grid.canStand(row, col, { ranged: false })
    )
      continue;
    out.push({ row, col });
  }
  return out;
}

function summon(battle, unit) {
  const state = unit.mem.aglaea;
  if (!unit.alive || state.sprite?.alive || state.retry) return;
  const targets = battle.enemiesInKeys(unit.rangeKeys, unit, unit.profile);
  const candidates = adjacentTiles(battle, unit).map(({ row, col }) => {
    const foes = battle.unitsInGrid({ x: col, y: row, dir: unit.dir, side: 'ally' }, PLUS);
    return { row, col, shared: foes.some((e) => targets.includes(e)) };
  });
  const tile = candidates.find((t) => t.shared) || candidates[0];
  if (tile) {
    state.sprite = battle.spawnToken(unit, TOKEN, tile.row, tile.col, {
      def: {
        name: '衣匠 · Garmentmaker',
        position: 'MELEE',
        rangeGrid: PLUS,
        attackKind: 'melee',
        canHitFly: false,
        spine: 'char_x_hsr_aglaea_garmentmaker',
        avatar: 'char_x_hsr_aglaea_garmentmaker',
        stats: {
          maxHp: unit.s.maxHp * 0.45,
          def: unit.s.def * 0.6,
          atk: unit.s.atk * 0.35,
          blockCnt: 0,
          bat: 1.2,
          aspd: 100,
        },
      },
      kit: spriteKit(unit, state),
    });
  }
  if (state.sprite) {
    battle.fx('sandChainsCharged', { x: unit.x, y: unit.y, from: unit.id, to: state.sprite.id });
  } else {
    const ticket = {};
    state.retry = ticket;
    battle.after(
      1,
      () => {
        if (state.retry !== ticket) return;
        state.retry = null;
        summon(battle, unit);
      },
      { owner: unit },
    );
  }
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_aglaea_one', () => ({
    trait: { onEachHit: weave },
    skill: {
      kind: 'duration',
      allyTargets: false,
      onStart({ battle, unit }) {
        summon(battle, unit);
        battle.addBuff(unit, { key: SPEED, mods: { aspd: 6 * unit.mem.aglaea.speedStacks.count } });
      },
      onEnd({ battle, unit }) {
        resetPair(unit.mem.aglaea);
        battle.removeBuff(unit, SPEED);
      },
    },
    install(battle, unit) {
      const speedStacks = { id: 'garmentmaker-speed', count: 0, max: 4 };
      const state = (unit.mem.aglaea = { sprite: null, target: null, retry: null, speedStacks, lastAttack: 0 });
      unit.mem.traitStacks = [speedStacks];
      resetPair(state);
      unit.skill.addTriggerRange(() => {
        if (state.sprite?.alive) return [state.sprite];
        const keys = [];
        for (const { row, col } of adjacentTiles(battle, unit)) {
          for (const k of targeting.absoluteRangeKeys(PLUS, row, col, unit.dir)) {
            if (!keys.includes(k)) keys.push(k);
          }
        }
        return keys.length ? [{ keys, profile: { canHitFly: false } }] : [];
      });
      battle.on(
        'deploy',
        ({ unit: arrived, move }) => {
          if (arrived.id === unit.id && !move) summon(battle, unit);
        },
        { owner: unit },
      );
      battle.on(
        'death',
        ({ unit: departed }) => {
          if (departed === state.target || departed.id === unit.id) {
            state.target = null;
            resetPair(state);
          }
          if (departed.id === unit.id) {
            state.retry = null;
            if (state.sprite?.alive) battle.retreat(state.sprite, { permanent: true });
          }
          if (departed.id === state.sprite?.id) {
            state.sprite = null;
            speedStacks.count = 0;
            resetPair(state);
            battle.removeBuff(unit, SPEED);
          }
        },
        { owner: unit },
      );
    },
  }));
}
