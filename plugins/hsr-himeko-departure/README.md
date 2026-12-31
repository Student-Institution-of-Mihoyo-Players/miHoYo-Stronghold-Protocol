# HSR · Himeko • Nova (`hsr-himeko-departure`)

Standalone character plugin for 姬子•启行. It requires `currency-protocol` 0.1.21 or later. She is a different character from the original Himeko.

## Kit

- **Tier 4**, high ground tiles. Bonds: `bond_x_currency_protocol_energy`, `bond_x_currency_protocol_express_rail`.
- **Basic attack**: Fires a laser that deals Physical damage equal to 100% ATK to one enemy every 1.6s.
- **Talent**: After the Astral Express charges, or another character in range casts a skill, her next attack gains +100% to its multiplier (200%, or 225% while transformed) and restores 4 Energy afterwards. The bonus does not stack.
- **Skill, We, Too, Stride the Stars (`我们，亦是逐星的巨人`)**: Transforms into Starblazer for 10s with a larger range. Her attacks hit every enemy in range for 125% ATK. While it runs, each point of Energy she would restore extends it by 0.25s instead, so a strengthened attack adds 1s. Costs 60 SP, starts with 40, with a 10s cooldown after it ends.
- **Trait** Normal: <In battle> ATK SPD +1 for every 4 layers of her own active bonds. (`<战斗中>自身羁绊每叠加4层，攻击速度+1。`)
- **Trait** Elite: The same for every 2 layers. (`<战斗中>自身羁绊每叠加2层，攻击速度+1。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive's cost of 4 is the tier.
- [ASSUMED] The archive names no damage type. Both attacks deal Physical damage, as in the roster test set.
- [ASSUMED] The skill starts when an enemy is in her normal range. Both attacks also hit flying enemies.
- [ASSUMED] The talent reacts when the other character's skill starts, extra casts included. "Characters" are operators, including those of a partner on a shared field. Summons and her own casts do not count. Her range is the current one, so it is larger while she is transformed.
- [ASSUMED] A charge counts once the engine has crossed the field, and only for a train of her own player.
- [ASSUMED] A strengthened attack needs a target. An unused bonus is lost when she leaves the field.
- [ASSUMED] The added skill time has no limit. Every Energy gift counts with its stated amount, before Energy recovery bonuses. Natural recovery stops during the skill and adds nothing.
- [ASSUMED] The trait counts the current total layers of her own active bonds, including those from before the battle, added together and rounded down. It follows changes within 0.25s and has no cap.
- The Energy bond's refund comes when her skill ends, so it refills her bar and never extends the skill.
- Effects that skip units with a running skill before giving Energy (the SDK helper `kit.giveSp`) do not extend her skill.
- The Japanese and Korean names come from public guides, not from an official page.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). She has no separate model for the transformation. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/himeko-departure.test.js`.
