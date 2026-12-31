# HSR · The Dahlia (`hsr-the-dahlia`)

Standalone character plugin for 大丽花. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 3**, high tiles. Bonds: `bond_x_currency_protocol_break`, `bond_x_currency_protocol_dreamweave`.
- **Basic attack**: Physical damage equal to 100% ATK every 1.7s and 10 Toughness Reduction, once per attack. It can hit aerial units.
- **Talent**: Enemies in her range that are Weakness Broken take 10% more damage, from any source. The state and the range are read at each hit. DoT, Break DMG and Super Break DMG count. True DMG does not, nor does Elation DMG (engine rule for damage-taken bonuses).
- **Skill, Lick... Enkindled Betrayal (`舔舐…背叛伸出火舌`)**: For 16s allied units in range, herself and summons included, gain +50 Break Effect and +50% Weakness Break Efficiency. Every 5s she also deals 50% ATK Physical damage and 20 Toughness Reduction to one enemy in range, so 3 times per cast. Costs 15 SP, starts with 0, with a 5s cooldown after it ends. Basic attacks go on.
- **Trait** Normal: <In battle> Each time an enemy in range is Weakness Broken, her own active bonds gain +1 layers (up to 8 per round). (`<战斗中>范围内每有一名敌方单位被击破，使自身已激活的羁绊层数+1（每回合至多叠加8层）。`)
- **Trait** Elite: <In battle> Each time an enemy in range is Weakness Broken, her own active bonds gain +2 layers (up to 16 per round). (`<战斗中>范围内每有一名敌方单位被击破，使自身已激活的羁绊层数+2（每回合至多叠加16层）。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Damage is Physical, as in the shared roster combat table. The archive names no type.
- [ASSUMED] The skill starts when an enemy is in her range.
- [ASSUMED] The extra hit is skill damage, so it counts as attack damage. It takes the target of her last basic attack while that enemy is in range, else the basic attack priorities. If no enemy is in range at that moment, that hit is lost.
- [ASSUMED] The Break DMG of the Break itself already gets the 10%, because the enemy enters the state first.
- [ASSUMED] Same-name effects of several copies do not stack, neither the 10% nor the skill bonus.
- [ASSUMED] A Break by anyone counts for the trait, a joint-defence ally included. An enemy that recovers and is broken again counts again.
- [ASSUMED] The layer cap is counted for each bond separately and is kept through a redeployment. A round is one battle.
- The skill bonus is refreshed every 0.25s and at every deployment or exit.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/the-dahlia.test.js`.
