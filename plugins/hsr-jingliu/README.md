# HSR · Jingliu (`hsr-jingliu`)

Standalone character plugin for 镜流. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 3**, ground tiles, Block 3. Bonds: `bond_x_currency_protocol_combo`, `bond_x_currency_protocol_high_cloud_quintet`.
- **Range**: her own tile, plus the 2 columns in front of her across 3 rows.
- **Basic attack**: Physical damage equal to 100% ATK every 1.4s.
- **Talent**: While her HP is below its maximum, every second each character on the 4 adjacent tiles loses 1% of its current HP, and she is healed by the total. This is an HP loss, so shields and DEF do not reduce it, and it is never lethal. Summons are not drained.
- **Skill, Shine of Truth (`古镜照神`)**: Deals Physical damage equal to 50% of her Max HP to all ground enemies in range and applies Cold for 3s. Costs 24 SP (one per hit taken), starts with 4, with a 6s cooldown.
- **Trait** Normal: <In battle> For every 3 High-Cloud Quintet layers, this character gains +1% Max HP. (`<战斗中>【云上五骁】每叠加3层，该角色生命值+1%。`)
- **Trait** Elite: <In battle> For every 2 High-Cloud Quintet layers, this character gains +1% Max HP. (`<战斗中>【云上五骁】每叠加2层，该角色生命值+1%。`)

The trait follows the layers live, also those gained in battle, and works while the bond is inactive. A change of Max HP keeps her HP ratio.
Extra casts of Combo and High-Cloud Quintet use the same skill. They need a ground enemy in range, so High-Cloud Quintet keeps its cast until one arrives and Combo loses its repeat.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Damage without a type is Physical.
- [ASSUMED] The skill hits ground enemies only, like her basic attack and Blade's skill. The archive only says enemies in range.
- [ASSUMED] The drain also takes HP from adjacent characters of another player on a shared field.
- [ASSUMED] The neighbours lose the full 1% even when she needs less. The excess healing is lost.
- [ASSUMED] The drain checks once per second on a fixed timer, not one second after she is hurt.
- Cold uses the shared status: -30 ASPD, and a second Cold on a Cold enemy turns into Freeze for the longer of the two durations. On an already Frozen enemy it applies a new Cold and does not refresh the Freeze, unlike the archive's glossary.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines and no custom effects are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/jingliu.test.js`.
