import { constants, kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_castorice_one';
const TOKEN = 'token_x_hsr_castorice_pollux';
const BREATH_FX = 'plugin:hsr-castorice:nether_breath';
const GROWTH = 'plugin:hsr-castorice:decay';
const FINALE = 'plugin:hsr-castorice:finale';
const { COLS, ROWS } = constants;

const live = (unit) => !!unit && unit.alive && unit.deployed;

/** The free ground tile for a dragon the player did not place: in her range first, then the nearest one. */
function freeTile(battle, owner) {
  let best = null;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (!battle.grid.inRect(r, c) || !battle.grid.groundPassable(r, c) || battle.unitAt(r, c)) continue;
      if (!battle.grid.canStand(r, c, { ranged: false }) || battle.isReservedTile(r, c)) continue;
      const far = owner.rangeKeySet?.has(r * COLS + c) ? 0 : 100;
      const rank = far + Math.abs(r - owner.tileR) + Math.abs(c - owner.tileC);
      if (!best || rank < best.rank) best = { r, c, rank };
    }
  return best;
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const energyPerHp = kit.num(bb?.energy_per_hp, 0.001);
    const breathRatio = kit.num(bb?.breath_ratio, 0.2);
    const decayRatio = kit.num(bb?.decay_ratio, 0.25);
    const growth = kit.num(bb?.growth, 0.1);
    const finaleRatio = kit.num(bb?.finale_ratio, 0.3);
    const finaleHits = kit.num(bb?.finale_hits, 6);
    const finaleTime = kit.num(bb?.finale_time, 1);

    /** Prepare a dragon that just arrived: breath attacks and the decay of every second. */
    function wake(battle, unit, state, dragon) {
      state.dragon = dragon;
      state.pending = 0;
      state.finale = false;
      let seconds = 0;
      dragon.profile.beforeAttack = (_battle, attacker, ctx) => {
        ctx.profile.atk = attacker.s.maxHp * breathRatio;
        battle.fx('plugin', { x: attacker.x, y: attacker.y, id: attacker.id, skill: BREATH_FX });
      };
      dragon.profile.noAttack = false; // the engine's default for a summon with 0 ATK
      dragon.profile.maxTargets = 4;
      battle.every(
        1,
        () => {
          if (!live(dragon) || state.finale) return;
          feed(battle, unit, state);
          const amount = dragon.s.maxHp * decayRatio * (1 + growth * seconds);
          seconds++;
          battle.addBuff(dragon, {
            key: GROWTH,
            source: dragon,
            refresh: 'replace',
            mods: { dmgDealtMul: 1 + growth * seconds },
          });
          battle.dealHPLose({ source: null, target: dragon, amount, type: 'true', tags: ['plugin:hsr-castorice'] });
        },
        { owner: dragon },
      );
    }

    /** Pass the HP changes since the last call on to the dragon. */
    function feed(battle, unit, state) {
      if (!(state.pending > 0) || !live(state.dragon) || state.finale) return;
      const amount = state.pending;
      state.pending = 0;
      battle.heal({ source: unit, target: state.dragon, amount });
    }

    /** One second of invulnerability, six hits on random enemies in range, then it falls. */
    function finale(battle, state, dragon) {
      state.finale = true;
      dragon.profile.noAttack = true;
      battle.addBuff(dragon, {
        key: FINALE,
        source: dragon,
        duration: finaleTime + 1,
        visible: true,
        flags: { invulnerable: true, noHpLoss: true },
      });
      for (let i = 0; i < finaleHits; i++)
        battle.after(
          (finaleTime * i) / finaleHits,
          () => {
            if (!live(dragon)) return;
            const enemies = kit.enemiesInGrid(battle, dragon, null);
            if (!enemies.length) return;
            const target = battle.rng.pick(enemies);
            battle.fx('plugin', { x: target.x, y: target.y, id: target.id, skill: BREATH_FX });
            battle.dealDamage({
              source: dragon,
              target,
              amount: dragon.s.maxHp * finaleRatio,
              type: 'arts',
              isSkill: true,
              tags: ['plugin:hsr-castorice', 'pollux', 'finale'],
            });
          },
          { owner: dragon },
        );
      battle.after(finaleTime, () => live(dragon) && battle.kill(dragon), { owner: dragon });
    }

    return {
      skill: {
        kind: 'duration',
        trigger: 'SEARCH',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 9),
        targeting: { maxTargets: 2 },
        onStart({ battle, unit }) {
          const state = unit.mem.castorice;
          const old = state.dragon;
          if (live(old)) {
            state.dragon = null; // its leaving must not end this skill
            battle.retreat(old, { permanent: true, reason: 'expired' });
          }
          const { home } = state;
          if (home && battle.spawnToken(unit, TOKEN, home.r, home.c, { dir: home.dir })) return;
          const tile = freeTile(battle, unit);
          if (tile) battle.spawnToken(unit, TOKEN, tile.r, tile.c, { dir: unit.dir });
        },
      },
      install(battle, unit) {
        const state = { dragon: null, home: null, pending: 0, finale: false };
        unit.mem.castorice = state;
        const mine = (other) => other.kind === 'token' && other.defId === TOKEN && other.ownerUnit === unit;

        battle.on(
          'deploy',
          ({ unit: arrived, initial, move }) => {
            if (move || !mine(arrived)) return;
            if (!live(unit)) {
              battle.retreat(arrived, { permanent: true, reason: 'expired' });
              return;
            }
            if (initial) state.home = { r: arrived.homeR, c: arrived.homeC, dir: arrived.dir };
            wake(battle, unit, state, arrived);
          },
          { owner: unit },
        );
        battle.on(
          'hpChanged',
          ({ target, delta }) => {
            if (!live(unit) || target.side !== 'ally' || target.kind === 'device' || target.defId === TOKEN) return;
            state.pending += Math.abs(delta);
            if (live(state.dragon)) return;
            // Full hundreds only. The rest stays for the next change.
            const hundreds = Math.floor(state.pending / 100 + 1e-9);
            if (!hundreds) return;
            state.pending -= hundreds * 100;
            kit.giveSp(unit, hundreds * 100 * energyPerHp, 'talent');
          },
          { owner: unit },
        );
        battle.every(0.25, () => feed(battle, unit, state), { owner: unit });
        battle.on(
          'fatal',
          (ctx) => {
            if (ctx.unit !== state.dragon || ctx.prevented) return;
            ctx.prevented = true;
            ctx.unit.hp = 1;
            if (!state.finale) finale(battle, state, ctx.unit);
          },
          { owner: unit },
        );
        battle.on(
          'death',
          ({ unit: departed }) => {
            if (departed === unit) {
              const { dragon } = state;
              state.dragon = null;
              state.pending = 0;
              if (live(dragon)) battle.retreat(dragon, { permanent: true, reason: 'expired' });
            } else if (departed === state.dragon) {
              state.dragon = null;
              state.pending = 0;
              if (unit.skill.active) unit.skill.end('pollux');
            }
          },
          { owner: unit },
        );
      },
    };
  });
}
