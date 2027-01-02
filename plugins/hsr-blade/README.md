# HSR · Blade (`hsr-blade`)

Standalone character plugin for 刃. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 4**, ground tiles. Bonds: `bond_x_currency_protocol_high_cloud_quintet`, `bond_x_currency_protocol_stellaron_hunters`.
- **Basic attack and talent**: Deals Physical damage equal to 100% ATK. Talent: Survives lethal effects, sets HP to 50%, casts his skill once for free and loses 1 Block. Stops working once Block reaches 0.
- **Skill, Death by a Thousand Cuts (`大辟万死`)**: Deals Physical damage equal to 100% of his Max HP to all ground enemies in range and restores 200 HP to himself. Costs 25 SP, starts with 15, with a 5s cooldown after it ends.
- **Trait** Normal: <In battle> For every 3 High-Cloud Quintet layers, this character gains +1% ATK. (`<战斗中>【云上五骁】每叠加3层，该角色攻击力+1%。`)
- **Trait** Elite: <In battle> For every 2 High-Cloud Quintet layers, this character gains +1% ATK. (`<战斗中>【云上五骁】每叠加2层，该角色攻击力+1%。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Revival stops once Block reaches 0, so five times per battle. HP loss counts as a lethal effect. The Block loss persists through the battle.
- [ASSUMED] The free cast happens 0.1s after the lethal hit and ignores the cooldown.

## Media

Art, Spine and effects stay out of Git. `local-art/hsr-party-spine-4.2/` holds the scripts that build the models and effects. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hsr-party-characters.test.js`.
