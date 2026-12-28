# HSR · Firefly (`hsr-firefly`)

Standalone character plugin for 流萤. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2**, ground tiles. Bonds: `bond_x_currency_protocol_break`, `bond_x_currency_protocol_stellaron_hunters`.
- **Basic attack and talent**: Deals Physical damage equal to 100% ATK and 10 Toughness Reduction. Talent: Gains 10% Sanctuary, +3% per 10% HP lost, up to 40%. During the skill it counts as 40% and she is immune to Stun. Weakness Break Efficiency +50% against elites and bosses.
- **Skill, Total Combustion (`完全燃烧`)**: Loses 30% of current HP. Attack interval -30%, Block +1 and can hit aerial units. Attacks 2 enemies at once for 50% ATK Physical damage and 25 Toughness Reduction. Weakness Broken enemies also take 50% Super Break DMG. Costs 20 SP, starts with 6, with a 6s cooldown after it ends.
- **Trait** Normal: <In battle> Each time she Weakness Breaks an enemy, she heals herself for 20% ATK and her own active bonds gain +1 layers (up to 4 per round). (`<战斗中>每击破一名敌方单位，对自身造成20%攻击力的生命恢复，使自身已激活的羁绊层数+1（每回合至多叠加4层）。`)
- **Trait** Elite: <In battle> Each time she Weakness Breaks an enemy, she heals herself for 30% ATK and her own active bonds gain +2 layers (up to 8 per round). (`<战斗中>每击破一名敌方单位，对自身造成30%攻击力的生命恢复，使自身已激活的羁绊层数+2（每回合至多叠加8层）。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Super Break damage uses the existing formula in `server/sim/content/hsr/break.js`, reached through `battle.reduceToughness`.
- [ASSUMED] The layer cap is counted for each bond separately. A round is one battle.
- [ASSUMED] Sanctuary uses the shared strongest-wins `protect` effect and is refreshed every 0.25s.

## Media

Art, Spine and effects stay out of Git. `local-art/hsr-party-spine-4.2/` holds the scripts that build the models and effects. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hsr-party-characters.test.js`.
