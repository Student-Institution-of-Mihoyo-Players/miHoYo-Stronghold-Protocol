# HSR · Mortenax Blade (`hsr-mortenax-blade`)

Standalone character plugin for 千冶•刃. It requires `currency-protocol` 0.1.21 or later. He is a different character from `hsr-blade`.

## Kit

- **Tier 3**, ground tiles, Block 4. Bonds: `bond_x_currency_protocol_area_attack`, `bond_x_currency_protocol_phantasmoon_games`, `bond_x_currency_protocol_stellaron_hunters`.
- **Basic attack and talent**: Deals Physical damage equal to 50% ATK every 1.4s, with full damage to ground enemies within 1 tile of the target. Talent: 20% Sanctuary and +20% healing received.
- **Skill, Buried Beneath the Blade (`刃下，归葬`)**: Removes his own debuffs and expands his range for 40s. Every second he loses 200 HP, then deals Physical damage equal to 50% ATK to all enemies in range and reduces their DEF by 30% for 0.8s. A lethal effect during the skill ends it and sets his HP to 50%. Costs 24 SP (one per hit taken), starts with 10, with a 14s cooldown after it ends.
- **Trait** Normal: <At the start of the Preparation Phase> Gain 1 [Simple Equipment Crate]. (`<整备期开始时>获得1个【简易装备箱】。`)
- **Trait** Elite: <At the start of the Preparation Phase> Gain 2 [Simple Equipment Crate]. (`<整备期开始时>获得2个【简易装备箱】。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Damage without a type is Physical.
- [ASSUMED] The game data has no Simple Equipment Crate. Each crate is one random tier 1 item from the normal stock, so nothing is granted once tier 1 is sold out.
- [ASSUMED] The trait works from the board only, because the archive does not mention the bench.
- [ASSUMED] With full SP he casts once an enemy stands in the expanded range.
- [ASSUMED] "All enemy units" of the skill includes aerial enemies. His basic attack still hits ground enemies only, and continues during the skill with the expanded range.
- [ASSUMED] The first loss and hit come one second after the cast, 40 in total. The damage lands before the DEF reduction. If the HP loss itself is lethal, the skill ends without that second's hit.
- [ASSUMED] Debuffs are harmful statuses, everything an enemy put on him, and timed stat reductions without a source. Equipment drawbacks and element gauges stay. The cast cleanses once: later debuffs stay. Stun, Freeze, Sleep and Silence prevent a cast, so they are not removed early.
- [ASSUMED] The DEF reduction uses the shared strongest-wins `defDown` status, so two copies do not stack.
- [ASSUMED] Lethal effects include HP loss, his own included. Outside the skill there is no rescue.
- [ASSUMED] Sanctuary uses the shared strongest-wins `protect` effect and is refreshed every 0.25s. It does not reduce HP loss.
- [ASSUMED] The Japanese and Korean character and skill names are translations. No official source was found.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines and no custom effects are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/mortenax-blade.test.js`.
