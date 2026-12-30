# HSR · Bailu (`hsr-bailu`)

Standalone character plugin for 白露. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2** healer, ranged placement, Block 1. Bonds: `bond_x_currency_protocol_healing`, `bond_x_currency_protocol_combo`, `bond_x_currency_protocol_high_cloud_quintet`.
- **Basic attack**: Heals one injured ally in range for 50% ATK every 2s, lowest HP percentage first.
- **Talent, Invigoration (`生息`)**: Basic attacks and the skill put it on the healed ally. The holder takes 10% less damage. When it takes damage the mark is removed and Bailu heals it for 50% ATK. The hit that removes the mark is already reduced. True damage is never reduced, but it still removes the mark and triggers the heal.
- **Skill, Singing Among Clouds (`云吟乍涌坠珠露`)**: Heals the ally with the lowest HP percentage for 150% ATK, then bounces to 2 more allies for 127.5% and 108.375%. Costs 15 SP, starts with 5, recovers over time, with a 5s cooldown.
- **Trait** Normal: <In battle> For every 3 High-Cloud Quintet layers, this character gains +1% Max HP. (`<战斗中>【云上五骁】每叠加3层，该角色生命值+1%。`)
- **Trait** Elite: <In battle> For every 2 High-Cloud Quintet layers, this character gains +1% Max HP. (`<战斗中>【云上五骁】每叠加2层，该角色生命值+1%。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The basic attack and the automatic skill cast need an injured ally in range, like every healer here. Nobody is marked while everyone is at full HP.
- [ASSUMED] The 15% bounce reduction multiplies with each bounce.
- [ASSUMED] A bounce goes to the lowest HP percentage left in Bailu's range, never twice to the same ally. Full-HP allies are valid and receive the mark. With no ally left the remaining bounces are lost. Bailu can heal herself.
- [ASSUMED] The mark has no time limit. A unit holds one mark at most and the latest source owns it, also across two players' copies.
- [ASSUMED] Only damage that gets past shields removes the mark. HP loss does not. A lethal hit is not prevented by the heal.
- [ASSUMED] The mark's 10% multiplies with other reductions such as Sanctuary (`庇护`).
- [ASSUMED] Bailu's marks vanish when she is defeated or retreats.
- [ASSUMED] The trait reads the bond's current layers even while the bond is inactive, as Blade's does. It is refreshed every 0.25s and keeps the HP percentage.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/bailu.test.js`.
