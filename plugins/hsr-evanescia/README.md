# HSR · Evanescia (`hsr-evanescia`)

Standalone character plugin for 绯英. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2**, ground tiles, block 2, attack interval 1.3s. Bonds: `bond_x_currency_protocol_energy`, `bond_x_currency_protocol_phantasmoon_games`.
- **Stats** (HP / ATK / DEF): normal 1600 / 430 / 220, elite 2015 / 530 / 275. Range: her own tile and the three tiles of the column in front.
- **Basic attack**: Physical damage equal to 100% ATK to one enemy.
- **Talent**: Max Energy counts as 60, which is three stored casts of 20 SP. When her squad loses Punchline or an allied character loses Energy, she recovers 10% of the amount. Energy spent on ordinary casts counts, her own included: an ally's 30 SP cast gives her 3 and her own cast gives 2. Free and extra casts spend nothing and give nothing.
- **Skill, Sword Song • No Mercy for Gods or Demons (`剑歌•神鬼无赦`)**: Physical damage equal to 300% ATK to up to 3 enemies in range. Costs 20 SP, starts with 2, holds 3 charges, at least 6s between casts. It activates only while a ground enemy is within her range, and the targets can be ground or flying enemies in that range.
- **Trait** (both forms): Purchase price is 1. (`购买价格为1。`)

The trait uses the base game's `SERVER_CHESS_PRICE` effect, whose `price` value is a discount: 3 funds for tier 2, minus 2. It runs before other price effects, so a further discount can lower the price to 0. She sells for the regular 1 fund in both forms.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive gives a cost of 2 but the project does not use it.
- [ASSUMED] The skill deals Physical damage, like her basic attack.
- [ASSUMED] "Friendly squad" and "allied characters" both mean her own player's side, also in joint defense. Summons do not count as characters.
- [ASSUMED] She only recovers Energy while deployed. The recovery follows the normal rules for Energy, so it stops at 60 and while her Energy recovery is blocked.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/evanescia.test.js`.
