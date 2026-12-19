import { constants, kit } from 'sp:sdk@1';

const CHAR_ID = 'char_x_hsr_castorice_one';
const TOKEN = 'token_x_hsr_castorice_pollux';
const BREATH_FX = 'plugin:hsr-castorice:nether_breath';
const COLS = constants.COLS;
const ROWS = constants.ROWS;

function spawnPolluxTile(battle, owner) {
  const candidates = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!battle.grid.inRect(r, c) || !battle.grid.groundPassable(r, c)) continue;
      if (!battle.grid.canStand(r, c, { ranged: false }) || battle.isReservedTile(r, c)) continue;
      const key = r * COLS + c;
      const inRange = owner.rangeKeySet?.has(key) ? 0 : 1;
      const dist = Math.abs(r - owner.tileR) + Math.abs(c - owner.tileC);
      candidates.push({ r, c, inRange, dist, key });
    }
  }
  candidates.sort((a, b) => a.inRange - b.inRange || a.dist - b.dist || a.key - b.key);
  for (const cand of candidates) {
    const unit = battle.spawnToken(owner, TOKEN, cand.r, cand.c, { dir: owner.dir });
    if (unit) return unit;
  }
  return null;
}

export default function setup(sp) {
  sp.kits.register(CHAR_ID, (bb) => {
    const drainPct = kit.num(bb?.drain_pct, 0.15);
    const breathRatio = kit.num(bb?.breath_ratio, 1.8);
    const deathburstRatio = kit.num(bb?.deathburst_ratio, 1.4);
    const deathHealPct = kit.num(bb?.death_heal_pct, 0.15);
    const endCooldown = kit.num(bb?.end_cooldown, 6);

    return {
      skill: {
        kind: 'instant',
        trigger: 'SP_FULL',
        allyTargets: false,
        endCooldown,
        onStart({ battle, unit }) {
          const state = unit.mem.castorice;
          if (!state) return;
          unit.skillAnimUntil = Math.max(unit.skillAnimUntil ?? 0, battle.time + 0.8);
          state.casting = true;
          try {
            // Drain 15% current HP from living friendly deployed operators, keeping at least 1 HP.
            for (const ally of [...battle.allyUnits]) {
              if (!ally.alive || !ally.deployed || ally.hidden || ally.kind !== 'op') continue;
              if (ally.ownerId !== unit.ownerId) continue;
              const drain = Math.min(Math.floor(ally.hp * drainPct), Math.max(0, ally.hp - 1));
              if (drain > 0) {
                battle.dealHPLose({
                  source: unit,
                  credit: null,
                  target: ally,
                  amount: drain,
                  type: 'true',
                  tags: ['plugin:hsr-castorice', 'drain'],
                });
              }
            }
          } finally {
            state.casting = false;
          }

          if (state.pollux && state.pollux.alive) {
            battle.heal({ source: unit, target: state.pollux, amount: state.pollux.s.maxHp });
          } else {
            state.pollux = spawnPolluxTile(battle, unit);
          }

          const dragon = state.pollux;
          if (dragon && dragon.alive) {
            battle.fx('plugin', { x: dragon.x, y: dragon.y, id: dragon.id, skill: BREATH_FX });
            const amount = dragon.s.atk * breathRatio;
            if (amount > 0) {
              for (const enemy of kit.enemiesInGrid(battle, dragon, null)) {
                battle.dealDamage({
                  source: dragon,
                  credit: unit,
                  target: enemy,
                  amount,
                  type: 'arts',
                  attackType: 'BUFF',
                  calculation: 'precomputed',
                  isSkill: true,
                  canDodge: false,
                  ignoreSelect: true,
                  tags: ['plugin:hsr-castorice', 'pollux', 'breath'],
                });
              }
            }
          }
        },
      },
      install(battle, unit) {
        const stacks = { id: 'newbud', count: 0, max: 100 };
        const state = { stacks, pollux: null, casting: false, skipBurst: false };
        unit.mem.traitStacks = [stacks];
        unit.mem.castorice = state;

        battle.on(
          'hpChanged',
          (ctx) => {
            if (!unit.alive || !unit.deployed) return;
            if (!(ctx.delta < 0)) return;
            const target = ctx.target;
            if (!target || target.side !== 'ally' || target.kind === 'device' || target.ownerId !== unit.ownerId) {
              return;
            }
            const maxHp = Math.max(1, target.s?.maxHp ?? 1);
            const gain = Math.max(1, Math.round((-ctx.delta / maxHp) * 40));
            stacks.count = Math.min(stacks.max, stacks.count + gain);
            if (!state.casting) kit.giveSp(unit, 0.5, 'talent');
          },
          { owner: unit },
        );

        battle.on(
          'death',
          ({ unit: departed }) => {
            if (departed === unit) {
              if (state.pollux && state.pollux.alive) {
                state.skipBurst = true;
                battle.retreat(state.pollux, { permanent: true });
              }
              return;
            }
            if (state.pollux && departed === state.pollux) {
              const shouldBurst = !state.skipBurst;
              state.pollux = null;
              state.skipBurst = false;
              if (!shouldBurst) return;
              battle.fx('plugin', { x: departed.x, y: departed.y, id: departed.id, skill: BREATH_FX });
              const burstAmount = (departed.s?.atk ?? 0) * deathburstRatio;
              if (burstAmount > 0) {
                for (const enemy of [...battle.enemies]) {
                  if (!enemy.alive || !enemy.deployed) continue;
                  if (kit.cheb(departed, enemy) <= 2) {
                    battle.dealDamage({
                      source: unit.alive ? unit : departed,
                      credit: unit,
                      target: enemy,
                      amount: burstAmount,
                      type: 'arts',
                      attackType: 'BUFF',
                      calculation: 'precomputed',
                      isSkill: true,
                      canDodge: false,
                      ignoreSelect: true,
                      tags: ['plugin:hsr-castorice', 'pollux', 'deathburst'],
                    });
                  }
                }
              }
              for (const ally of [...battle.allyUnits]) {
                if (!ally.alive || !ally.deployed || ally.hidden || ally.kind === 'device') continue;
                if (ally.ownerId !== unit.ownerId) continue;
                if (kit.cheb(departed, ally) <= 2) {
                  battle.heal({ source: departed, target: ally, amount: ally.s.maxHp * deathHealPct });
                }
              }
            }
          },
          { owner: unit },
        );
      },
    };
  });
}
