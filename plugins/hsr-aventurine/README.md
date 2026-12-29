# HSR · Aventurine (`hsr-aventurine`)

Standalone character plugin for 砂金. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 4**, ground tiles. Bonds: `bond_x_currency_protocol_stellar_travelers`, `bond_x_currency_protocol_follow_up`, `bond_x_currency_protocol_guard`.
- **Basic attack and talent**: Deals Physical damage equal to 100% ATK. Talent: When an enemy in range takes attack damage, gains a Shield equal to 2% DEF, at most once every 0.1s. The Shield loses 25% each second and disappears below 50.
- **Skill, Cornerstone of Prosperity (`繁荣基石`)**: DEF +100% and Block +3. Costs 27 SP, starts with 7, with a 7s cooldown after it ends.
- **Trait** Normal: <When prep ends> For every 2 funds spent this round, the active bond with the most layers gains +1 layer (up to 16 per round). (`<整备期结束时>此回合每花费2资金，使当前已激活且层数最高的羁绊层数+1（每回合至多叠加16层）。`)
- **Trait** Elite: <When prep ends> For every 1 funds spent this round, the active bond with the most layers gains +1 layer (up to 16 per round). (`<整备期结束时>此回合每花费1资金，使当前已激活且层数最高的羁绊层数+1（每回合至多叠加16层）。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The Shield decay follows the archive's shield rule: -25% per second, gone below 50. There is no upper limit.
- [ASSUMED] At 500 DEF one trigger gives 10 Shield, so slow teams rarely pass the 50 threshold at the first decay.
- [ASSUMED] The trait works on the board only and counts funds spent in the round, including refreshes. Galactic Voyager repeats it at three members. All triggers of one copy share the 16 layers per round.

## Media

Art, Spine and effects stay out of Git. `local-art/hsr-party-spine-4.2/` holds the scripts that build the models and effects. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hsr-party-characters.test.js`.
