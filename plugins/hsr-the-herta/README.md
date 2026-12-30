# HSR · The Herta (`hsr-the-herta`)

Standalone character plugin for 大黑塔. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2**, high tiles. Bonds: `bond_x_currency_protocol_area_attack`, `bond_x_currency_protocol_stellar_travelers`.
- **Basic attack**: Arts damage equal to 100% ATK every 2.2s, plus 50% splash within 1 tile of the target. It can hit aerial units.
- **Talent**: After an enemy in range takes attack damage (a basic attack or skill hit of any ally), it gains 1 stack of Interpretation (`解读`) and she restores 0.5 SP. If she dealt the damage it is 2 stacks and 1 SP. DoT and True DMG do not count. Stacks have no cap. Interpretation is not a debuff, but the AoE ATK bond can spread it.
- **Skill, Told Ya! Magic Happens (`早说了是魔法吧`)**: Enhances 4 basic attacks. Each hits up to 5 enemies in range for 100% ATK, +2% to the multiplier per stack on the target, then applies Cold for 4s. When the skill ends, the stacks on all enemies are reset. Costs 42 SP, starts with 24, with a 12s cooldown after it ends.
- **Trait** Normal: <In battle> Each time she activates her skill, her own active bonds gain +2 layers (up to 4 per round). (`<战斗中>每开启一次技能，使自身已激活的羁绊层数+2（每回合至多4层）。`)
- **Trait** Elite: <In battle> Each time she activates her skill, her own active bonds gain +4 layers (up to 8 per round). (`<战斗中>每开启一次技能，使自身已激活的羁绊层数+4（每回合至多8层）。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither. Block count is 1, as for the other ranged characters, because the archive leaves it empty.
- [ASSUMED] Damage is Arts damage. The archive names no type.
- [ASSUMED] The talent counts every damage instance, so a splash on three enemies counts three times. She gains no SP while her own skill runs (engine rule), but still applies stacks.
- [ASSUMED] Damage fully absorbed or prevented does not count.
- [ASSUMED] Each copy of The Herta owns its stacks. She reads and resets only hers, and hits of another copy count as an ally's.
- [ASSUMED] A spread by the AoE ATK bond gives the recipient the higher of its own and the copied stacks.
- [ASSUMED] The enhanced attacks have no splash and hit instantly. Each strike reads the stacks before it adds its own.
- [ASSUMED] The skill also resets the stacks when it ends early because she leaves the field. Leaving without a running skill keeps them.
- [ASSUMED] Every activation counts for the trait, extra casts included. The cap is counted for each bond separately. A round is one battle.
- Cold uses the shared catalogue status: a second Cold on a Cold enemy turns into Freeze. With an attack every 2.2s the 2nd and 4th strikes freeze.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/the-herta.test.js`.
