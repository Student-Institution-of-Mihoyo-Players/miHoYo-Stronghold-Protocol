# HSR · Lingsha (`hsr-lingsha`)

Standalone character plugin for 灵砂 and her summon 浮元 (Fuyuan). It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2**, high tiles, block 1. Bonds: `bond_x_currency_protocol_break`, `bond_x_currency_protocol_healing`, `bond_x_currency_protocol_xianzhou_fleet`.
- **Basic attack**: Heals one ally in range for 50% ATK every 2.5s.
- **Talent**: Each Toughness Reduction an enemy in range suffers, from any source, gives 1 stack of Mellow Drunk (`醇醉`). The tenth stack removes them all and heals every ally in range for 50% ATK. The detail panel shows the stacks.
- **Skill, Dripping Mistscape (`幔亭缭霞`)**: Redeploys a defeated Fuyuan on its prep tile, deals Arts damage equal to 100% ATK and 50 Toughness Reduction to all enemies in range, then heals every ally in range for 50% ATK once. Costs 22 SP, starts with 12, with a 4s cooldown. Only an enemy in range triggers it. Its reductions feed the Talent. Its heal neither needs nor removes stacks.
- **Fuyuan**: Placed by the player during prep on a ground tile in her Attack Range. HP 810 / ATK 204 / DEF 72 (elite 1032 / 255 / 90), block 2, one attack every 1.5s on its own tile. Each hit that deals damage also deals 10 Toughness Reduction. Enemies can attack and defeat it. It leaves with Lingsha.
- **Trait** Normal: `<整备期结束时>若此回合获得过装备，则使自身已激活的羁绊层数+2。`
- **Trait** Elite: `<整备期结束时>若此回合获得过装备，则使所有已激活的羁绊层数+2。`

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The skill and Fuyuan deal Arts damage. The archive only says damage. The skill also hits aerial enemies. Fuyuan hits ground enemies only.
- [ASSUMED] An enemy in the Weakness Broken state prevents Toughness Reduction, so it gives no stack.
- [ASSUMED] Healing all allies includes Lingsha herself, summons and joint-defence allies in range, but no devices.
- [ASSUMED] Stacks reset when Lingsha leaves the field.
- [ASSUMED] Her skill only brings back a Fuyuan that was placed in prep and then defeated. It returns to its prep tile, or not at all while another unit stands there. A Fuyuan that left together with Lingsha stays away, even if she is redeployed.
- [ASSUMED] The trait works on the board only and triggers once per round, however many pieces of equipment were gained. Galactic Voyager repeats it at three members.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). Fuyuan has no Spine model, so the battlefield shows its picture (`assets/art/lingsha/fuyuan.png`) instead. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/lingsha.test.js`.
