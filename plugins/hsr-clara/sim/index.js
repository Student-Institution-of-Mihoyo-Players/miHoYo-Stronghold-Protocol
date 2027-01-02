// Forward fan from the skill card. The caster is the leftmost cell.
const missiles = [];
for (let r = -2; r <= 2; r++) for (let c = Math.abs(r); c <= 3; c++) missiles.push([r, c]);

export default function setup(sp) {
  sp.kits.register('char_x_hsr_clara_one', () => ({
    install(battle, unit) {
      unit.mem.claraCharge = 0;
      battle.addBuff(unit, { key: 'clara:taunt', source: unit, mods: { taunt: 1 }, persist: true, allowDead: true });
      battle.on(
        'damageApplied',
        ({ target, dmg, amount }) => {
          if (
            unit.deployed &&
            unit.alive &&
            target.side === 'ally' &&
            target.ownerId === unit.ownerId &&
            amount > 0 &&
            dmg.type !== 'true'
          )
            unit.mem.claraCharge = Math.min(100, unit.mem.claraCharge + 1);
        },
        { owner: unit },
      );
    },
    skill: {
      kind: 'ammo',
      ammo: 4,
      trigger: 'SEARCH',
      allyTargets: false,
      endCooldown: 5,
      targeting: { rangeGrid: missiles, maxTargets: 3 },
      onStart({ battle, unit }) {
        const scale = 2 + unit.mem.claraCharge / 100;
        unit.mem.claraCharge = 0;
        battle.addBuff(unit, { key: 'clara:missiles', source: unit, mods: { atkScaleMul: scale }, refresh: 'replace' });
      },
      onEnd({ battle, unit }) {
        battle.removeBuff(unit, 'clara:missiles');
      },
    },
  }));
}
