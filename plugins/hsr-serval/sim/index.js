import { dir, kit } from 'sp:sdk@1';

const ID = 'plugin:hsr-serval';
const BASIC_DOT = `${ID}:shock`;
const SKILL_DOT = `${ID}:fever`;

const fielded = (unit) => !!unit?.alive && unit.deployed && !unit.hidden;

export default function setup(sp) {
  sp.kits.register('char_x_hsr_serval_one', (bb, chess) => {
    // `extra_cnt` in data/trait.json tells the server the same numbers.
    const extraLayers = chess?.isGolden ? 2 : 1;

    // Every application is a new instance with its own clock.
    const shock = (battle, unit, target, key, ratio, seconds) =>
      battle.applyDot(target, {
        key,
        source: unit,
        type: 'arts',
        atkRatio: ratio,
        ticks: Math.max(1, Math.round(seconds)),
      });

    return {
      trait: {
        onEachHit(battle, unit, target, hit) {
          // [ASSUMED] Enemies hit by the splash get the full DoT as well.
          if (!target?.alive || target.side !== 'enemy' || hit?.isSkill || !['main', 'splash'].includes(hit?.kind))
            return;
          shock(battle, unit, target, BASIC_DOT, kit.num(bb?.basic_dot_ratio, 0.2), kit.num(bb?.basic_dot_duration, 2));
        },
      },
      skill: {
        kind: 'instant',
        trigger: { rule: 'SEARCH', rangeOnly: true, canHitFly: true },
        allyTargets: false,
        endCooldown: kit.num(bb?.end_cooldown, 12),
        onStart({ battle, unit }) {
          // [ASSUMED] Order per enemy: damage, Palsy, longer DoTs, then her own new DoT, which is not lengthened.
          for (const target of kit.enemiesInGrid(battle, unit, null)) {
            battle.dealDamage({
              source: unit,
              target,
              type: 'arts',
              amount: unit.s.atk * kit.num(bb?.atk_scale, 0.5),
              isSkill: true,
              tags: ['skill', ID],
            });
            if (!target.alive) continue;
            battle.applyStatus(target, 'palsy', { value: kit.num(bb?.palsy, 1), source: unit });
            battle.extendDots(target, kit.num(bb?.extend_sec, 1), kit.num(bb?.extend_max, 10));
            shock(battle, unit, target, SKILL_DOT, kit.num(bb?.dot_ratio, 1), kit.num(bb?.dot_duration, 3));
          }
        },
      },
      install(battle, unit) {
        // Raising the gain itself keeps the extra out of the receiver's cap and cannot trigger another gain.
        battle.on(
          'layerGain',
          (gain) => {
            const { source, tile } = gain;
            if (!fielded(unit) || source === unit || source?.kind !== 'op' || !tile) return;
            // [ASSUMED] Only her own team's gains.
            if (source.ownerId !== unit.ownerId || gain.playerId !== unit.ownerId) return;
            const [row, col] = dir.offsetTile(unit.tileR, unit.tileC, 0, 1, unit.dir);
            if (tile[0] === row && tile[1] === col) gain.n += extraLayers;
          },
          { owner: unit },
        );
      },
    };
  });
}
