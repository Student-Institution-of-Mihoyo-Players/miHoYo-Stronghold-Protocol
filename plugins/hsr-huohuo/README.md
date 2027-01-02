# HSR · Huohuo (`hsr-huohuo`)

Standalone character plugin for 藿藿. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 4** healer, ranged placement, Block 1. Bonds: `bond_x_currency_protocol_energy`, `bond_x_currency_protocol_healing`, `bond_x_currency_protocol_little_giants`.
- **Stats** Normal / Elite: HP 1380 / 1740, ATK 290 / 355, DEF 120 / 150.
- **Basic attack**: Heals one injured ally in range for 50% ATK every 1.8s, lowest HP percentage first. Injured allies within 1 tile of it are healed for half of that amount.
- **Talent**: When an operator in range (herself included) starts a skill, she heals that operator for 50% ATK, then the friendly unit in range with the lowest HP percentage for 50% ATK.
- **Skill, Tail: Spiritual Domination (`尾巴•遣神役鬼`)**: Heals every other operator in range for 100% ATK, restores 20% of the SP that operator's own skill costs, and gives it ATK +40% for 10s. Costs 46 SP, starts with 26, recovers over time, with a 10s cooldown.
- **Trait** Normal: <At the end of battle> For each surviving allied character, that character's own active bonds gain +1 layer. (`<战斗结束时>每有1名存活的友方角色，使其已激活的羁绊层数+1。`)
- **Trait** Elite: the same with +2 layers.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The archive's splash (1 tile, 50%) applies to her basic heal. It reaches her own player's units only, as the shared healing splash does.
- [ASSUMED] The skill starts as soon as it is ready and another operator is in range, injured or not. The basic attack needs an injured ally, like every healer here.
- [ASSUMED] Another player's operators in range get the heals, SP and ATK bonus. Summons do not start the talent and get nothing from the skill, but they can be the unit with the lowest HP percentage.
- [ASSUMED] Extra casts start the talent. Her own cast does too: its heals, SP and ATK bonus come first, then the two talent heals. The second heal is chosen after the first one and is skipped when nobody in range is injured. The same operator can get both.
- [ASSUMED] SP recovery bonuses apply to the 20%. It is lost while the receiver's timed skill runs (engine rule).
- [ASSUMED] Several copies refresh the ATK bonus instead of stacking it. Heals and SP come from each copy.
- [ASSUMED] The trait counts the operators of her own player on the field when the battle ends, herself included. It has no cap, and each copy triggers it. It also triggers when she was defeated or withdrawn before the end, but not when she never took the field. Joint defence and boss battles give no layers.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/huohuo.test.js`.
