import { kit } from 'sp:sdk@1';

// The shared 庇护 effect: the strongest value on a unit counts, whoever grants it.
const PROTECT = 'protect';
const protectMods = (v) => ({ physTakenMul: 1 - v, artsTakenMul: 1 - v });
// Checked often, applied rarely: every application on every unit spends the plugin's action budget.
const PROTECT_CHECK = 0.25;
const PROTECT_HOLD = 4;
const PROTECT_RENEW = 3.5;

// One state per battle: every Fu Xuan, whoever owns her, shares the aura and the damage listener.
const states = new WeakMap();

const present = (u) => !!u?.alive && u.deployed && !u.hidden;
const taking = (fuXuan) => present(fuXuan) && !!fuXuan.skill?.active;
// Operators and summons of every squad. [ASSUMED] Stage devices such as crates are no friendly units.
const friendly = (u) => u?.side === 'ally' && u.kind !== 'device';

export default function setup(sp) {
  sp.kits.register('char_x_hsr_fu_xuan_one', (bb) => {
    const protect = kit.num(bb?.protect, 0.2);
    const maxSaves = kit.num(bb?.saves, 2);
    const saveHp = kit.num(bb?.save_hp, 0.5);
    const restore = kit.num(bb?.restore, 1);
    const ratio = kit.num(bb?.take_over, 0.4);

    function stateOf(battle) {
      let state = states.get(battle);
      if (state) return state;
      state = { fuXuans: new Set(), listening: false, sheltered: new Map() };
      states.set(battle, state);

      const shelter = () => {
        const source = [...state.fuXuans].find(present);
        for (const unit of battle.allyUnits) {
          const buff = unit.findBuff(PROTECT);
          if (!source) {
            // The shared effect may belong to someone else: only hers ends with her.
            if (state.sheltered.delete(unit) && state.fuXuans.has(buff?.source)) battle.removeBuff(unit, buff);
            continue;
          }
          if (!friendly(unit) || !present(unit)) continue;
          if (buff && battle.time - (state.sheltered.get(unit) ?? -Infinity) < PROTECT_RENEW) continue;
          battle.applyStrongest(unit, PROTECT, { source, value: protect, mods: protectMods, duration: PROTECT_HOLD });
          state.sheltered.set(unit, battle.time);
        }
      };
      // The unit that just arrived may still carry a mark from its last deployment.
      battle.on('deploy', ({ unit }) => {
        state.sheltered.delete(unit);
        shelter();
      });
      battle.every(PROTECT_CHECK, shelter);

      // Several takers act in deployment order, each on what the previous ones left. A share is True DMG, which is
      // never taken over, so two Fu Xuans cannot pass one hit back and forth.
      const onHpDamage = (ctx) => {
        if (!friendly(ctx.target)) return;
        const takers = [...state.fuXuans].filter((u) => u !== ctx.target && taking(u));
        takers.sort((a, b) => a.deploySeq - b.deploySeq);
        for (const taker of takers) battle.takeOver(ctx, taker, ratio);
      };
      // Every callback spends the plugin's action budget, so the damage listener exists only during a skill.
      state.listen = () => {
        const want = [...state.fuXuans].some(taking);
        if (want === state.listening) return;
        state.listening = want;
        if (want) battle.on('hpDamage', onHpDamage);
        else battle.off('hpDamage', onHpDamage);
      };
      return state;
    }

    return {
      skill: {
        kind: 'duration',
        // [ASSUMED] Starts with a hit she takes, so ranged attackers count although her range is her own tile.
        trigger: 'TAKE_DAMAGE',
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 12),
        // Far above any wave: no block limit. The engine releases the excess when the skill ends.
        mods: { blockCnt: 999 },
        attack: { noAttack: true },
        onStart({ battle, unit }) {
          unit.mem.fuXuanSaves = Math.min(maxSaves, unit.mem.fuXuanSaves + restore);
          stateOf(battle).listen();
        },
        onEnd: ({ battle }) => stateOf(battle).listen(),
      },
      install(battle, unit) {
        stateOf(battle).fuXuans.add(unit);
        // Counted per battle: a redeployment does not refill it.
        unit.mem.fuXuanSaves = maxSaves;
        // Ahead of one-time rescues of other effects.
        battle.on(
          'fatal',
          (ctx) => {
            if (ctx.unit !== unit || ctx.prevented || unit.mem.fuXuanSaves <= 0) return;
            unit.mem.fuXuanSaves -= 1;
            ctx.prevented = true;
            unit.hp = unit.s.maxHp * saveHp;
          },
          { owner: unit, priority: 10 },
        );
      },
    };
  });
}
