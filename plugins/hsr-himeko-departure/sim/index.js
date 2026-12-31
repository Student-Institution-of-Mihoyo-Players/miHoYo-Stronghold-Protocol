import { constants, kit } from 'sp:sdk@1';

const HASTE = 'plugin:hsr-himeko-departure:aspd';
// Starblazer's range, facing right. The own tile is always included.
const SKILL_GRID = [
  [0, 0],
  [0, 1],
  [0, 2],
  [-1, 0],
  [-1, 1],
  [-1, 2],
  [-2, 0],
  [-2, 1],
  [1, 0],
  [1, 1],
  [1, 2],
  [2, 0],
  [2, 1],
];

const fielded = (unit) => !!unit?.alive && unit.deployed;

/** [ASSUMED] The current total layers of her own active bonds, however they were gained. */
function ownLayers(battle, unit) {
  const bonds = battle.getPlayer(unit.ownerId)?.bonds;
  let sum = 0;
  for (const id of battle.bondsOf(unit)) if (bonds?.[id]?.active) sum += Math.max(0, kit.num(bonds[id].layers, 0));
  return sum;
}

export default function setup(sp) {
  sp.kits.register('char_x_hsr_himeko_departure_one', (bb, chess) => {
    const layersPerPoint = chess?.isGolden ? 2 : 4;
    const atkScale = kit.num(bb?.atk_scale, 1.25);
    const bonusScale = kit.num(bb?.bonus_scale, 1);
    const spAfterAttack = kit.num(bb?.sp_after_attack, 4);
    const extendPerSp = kit.num(bb?.extend_per_sp, 0.25);

    // The bonus adds to the multiplier of the attack it strengthens: 100% -> 200%, 125% -> 225%.
    const strengthen = (base) => (_battle, unit) => (unit.mem.himekoDeparture?.striking ? 1 + bonusScale / base : 1);

    function holdHaste(battle, unit) {
      if (!fielded(unit)) return;
      const aspd = Math.floor(ownLayers(battle, unit) / layersPerPoint);
      if ((unit.findBuff(HASTE)?.data.aspd ?? 0) === aspd) return;
      if (aspd > 0)
        battle.addBuff(unit, { key: HASTE, source: unit, refresh: 'replace', mods: { aspd }, data: { aspd } });
      else battle.removeBuff(unit, HASTE);
    }

    return {
      trait: { dmgMul: strengthen(1) },
      skill: {
        kind: 'duration',
        trigger: 'SEARCH',
        endCooldown: kit.num(bb?.end_cooldown, 10),
        targeting: { rangeGrid: SKILL_GRID, allInRange: true, canHitFly: true },
        // A slash: it lands at once, on every enemy in range.
        attack: { atkScale, projectile: 'none', dmgMul: strengthen(atkScale) },
      },
      install(battle, unit) {
        const state = { ready: false, striking: false };
        unit.mem.himekoDeparture = state;
        const arm = () => {
          if (fielded(unit)) state.ready = true;
        };

        battle.on('hsr:trainPassed', ({ ownerId }) => ownerId === unit.ownerId && arm(), { owner: unit });
        // [ASSUMED] "After a character releases a skill" is the moment the skill starts. Her own skill counts.
        battle.on(
          'skillStart',
          ({ unit: caster }) => {
            if (caster?.kind !== 'op' || !fielded(caster)) return;
            if (unit.rangeKeySet?.has(caster.tileR * constants.COLS + caster.tileC)) arm();
          },
          { owner: unit },
        );

        // Last, so that an attack another effect cancels does not use the bonus up.
        battle.on(
          'beforeAttack',
          ({ attacker, targets }) => {
            if (attacker !== unit) return;
            state.striking = state.ready && !!targets?.some((t) => t?.alive);
            if (state.striking) state.ready = false;
          },
          { owner: unit, priority: -1000 },
        );
        battle.on(
          'attack',
          ({ attacker }) => {
            if (attacker !== unit || !state.striking) return;
            state.striking = false;
            if (fielded(unit)) kit.giveSp(unit, spAfterAttack, 'talent');
          },
          { owner: unit },
        );

        // [ASSUMED] No limit on the added time.
        battle.on(
          'spBlocked',
          ({ unit: receiver, amount, skill }) => {
            if (receiver === unit && skill.active) skill.extend(amount * extendPerSp);
          },
          { owner: unit },
        );

        battle.on(
          'deploy',
          ({ unit: arrived, move }) => {
            if (arrived !== unit) return;
            // [ASSUMED] A bonus she has not used is lost when she leaves the field.
            if (!move) state.ready = state.striking = false;
            holdHaste(battle, unit);
          },
          { owner: unit },
        );
        battle.every(0.25, () => holdHaste(battle, unit), { owner: unit });
      },
    };
  });
}
