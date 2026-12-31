# HSR · Aventurine • Waveflair (`hsr-waveflair-aventurine`)

Standalone character plugin for 砂金•戏浪. It requires `currency-protocol` 0.1.21 or later. `hsr-aventurine` is a different character.

## Kit

- **Tier 4**, high tiles, block 1. Bonds: `bond_x_currency_protocol_elation`, `bond_x_currency_protocol_ten_thousand_stars` (千星商会). HP 1400 / ATK 400 / DEF 115 (elite 1790 / 490 / 140), one attack every 2s. Range: his own tile and the three in front, and the same four tiles in the rows above and below.
- **Basic attack**: Physical damage equal to 100% ATK to one enemy, 50% of it to other enemies within 1 tile of the target.
- **Skill, Grand Slam, Crest That High Tide (`胜局，凌越飓浪之上`)**: 300% Elation DMG to all enemies in range, ground and flying. Each point of Punchline adds 1% to the multiplier. Costs 34 SP, starts with 15, with a 5s cooldown.
- **Talent**: When Aha Instant begins, he casts the skill once more with +100% multiplier (400% before Punchline). This cast ignores the cooldown, neither spends SP nor restarts the cooldown, and counts as an extra cast.
- **Trait** Normal: <When prep ends> For every shop refresh this round, the active Elation bond gains +1 layer. (`<整备期结束时>此回合每刷新过1次，使已激活的【欢愉】羁绊层数+1。`)
- **Trait** Elite: the same with +2 layers.

One skill hit is `(800 + layers) × (300% + 1% × Punchline) × (1 + 2 × Punchline / (Punchline + 300))` before defense and damage taken effects. ATK and ordinary DMG boosts do not count. With 100 Punchline and no layers it is 800 × 4 × 1.5 = 4800, or 6000 for the extra cast.

The trait uses the game's own `SERVER_ADD_REFRESH_CNT_MULTIPLIER_BOND_LAYER` effect, so the plugin needs no prep script and Galactic Voyager repeats it at three members.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive gives a cost of 4 but the project does not use it.
- [ASSUMED] Damage is Physical, so DEF reduces it, as for the other Elation characters.
- [ASSUMED] "+100% multiplier" adds to the 300%. Punchline raises the multiplier and also the Punchline part of the Elation formula. Fractions of a point count proportionally.
- [ASSUMED] The 50 extra points of the Shared Punchline Miracle count for both parts during Aha Instant.
- [ASSUMED] Without an active Elation bond the skill still deals Elation DMG, on the plain base of 800 with no Punchline.
- [ASSUMED] If no enemy is in range when Aha Instant begins, or he cannot act then, the extra cast is lost.
- [ASSUMED] Every refresh made by the player this round counts, free ones included, also those made before he was bought. The round's automatic new shop does not count.
- [ASSUMED] The trait works on the board only and has no cap. Two copies each add their own layers.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/waveflair-aventurine.test.js`.
