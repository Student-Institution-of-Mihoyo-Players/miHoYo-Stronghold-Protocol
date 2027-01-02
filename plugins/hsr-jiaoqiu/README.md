# HSR · Jiaoqiu (`hsr-jiaoqiu`)

Standalone character plugin for 椒丘. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 3**, high tiles, block 1. Bonds: `bond_x_currency_protocol_area_attack`, `bond_x_currency_protocol_damage_over_time`, `bond_x_currency_protocol_xianzhou_fleet`.
- **Stats**: HP 1400 / ATK 280 / DEF 130 (elite 1780 / 350 / 160), one attack every 1.8s.
- **Basic attack**: Arts damage equal to 100% ATK to one enemy, air or ground.
- **Talent**: Enemies in range that carry a DoT have ATK SPD -20. The debuff ends when the enemy leaves the range, the last DoT ends or Jiaoqiu leaves the field. Copies do not stack.
- **Skill, Pyrograph Arcanum (`鼎阵妙法，奇正相生`)**: Applies a DoT of 50% ATK per second and Ashen Roast (`烬煨`) to all enemies in range for 10s. Costs 22 SP, starts with 2, with a 10s cooldown. While an enemy has Ashen Roast, every debuff a friendly unit applies to it heals that unit for 20% of Jiaoqiu's ATK.
- **Trait** Normal: `<整备期开始时>场上每有1名携带装备的角色，使自身已激活的羁绊层数+2（每回合至多叠加6层）。`
- **Trait** Elite: `<整备期开始时>场上每有1名携带装备的角色，使自身已激活的羁绊层数+4（每回合至多叠加12层）。`

## Bond interplay

- **Damage over Time**: his cast is followed by the bond's trigger, which already includes the DoT he just applied. At five members the DoT lasts 2s longer, Ashen Roast does not.
- **AoE ATK**: his DoT and Ashen Roast can spread. A spread debuff on an enemy with Ashen Roast heals the original applier. At five members both last 25% longer.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The basic attack and the DoT deal Arts damage. The archive only says damage.
- [ASSUMED] -20% ATK SPD is -20 on the attack speed scale (base 100).
- [ASSUMED] The cast applies the DoT before Ashen Roast, and his own cast never heals him, repeat casts included.
- [ASSUMED] Ashen Roast is a debuff itself. Applying it does not trigger that same instance. A second Jiaoqiu casting on an enemy that already has it is healed for his DoT and his Ashen Roast.
- [ASSUMED] Copies do not stack: with Ashen Roast from several Jiaoqiu, only the one on the field with the highest ATK heals.
- [ASSUMED] Nobody is healed while Jiaoqiu is off the field. The applier must be an operator or summon on the field.
- [ASSUMED] The talent's ATK SPD reduction is a standing effect: it gives no heal and does not spread.
- [ASSUMED] The trait works on the board only and counts operators on the board with at least one piece of equipment, himself included. The cap counts per bond and per copy.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/jiaoqiu.test.js`.
