# HSR · Cyrene (`hsr-cyrene`)

Standalone character plugin for 昔涟. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 4** support, ranged placement, Block 1. Bonds: `bond_x_currency_protocol_summon`, `bond_x_currency_protocol_grand_restaurant`.
- **Stats** Normal / Elite: HP 1350 / 1730, ATK 320 / 390, DEF 110 / 130.
- **Basic attack**: 100% ATK as Physical damage to one enemy every 1.6s, flyers first.
- **Passive**: Each attack has a 24% chance to apply Cold for 4s. Cold on a Cold enemy turns into Freeze (shared rule).
- **Skill, Verse ◦ Vow ∞ (`诗的「◦」誓约的「∞」`)**: Costs 24 SP, starts with 0, recovers over time. Lasts 3000s, with a 24s cooldown after it ends.
  - The cast removes all debuffs from every friendly unit on the field.
  - Her attack range covers the whole map. Her attacks deal 100% ATK + 10% of her Max HP in one hit, and the Cold chance is 48%.
  - Friendly units deal 12% more damage, summons 24%. Debuffs applied to them last 24% shorter.
  - Enemies are 24% Sluggish: move speed and attack speed × 0.76.
- **Trait** Normal / Elite: <At the start of the prep phase> Triggers the <On acquisition> traits of the characters within 1 / 2 tiles in front one additional time. (`<整备期开始时>额外触发身前{1|2}格角色<获得时>的特质。`)

The trait uses the built-in effects of Suzuran, so there is no prep script. The Grand Restaurant adds one pass to each triggered trait. A stored Mydei repeat adds one too and is spent. If Mydei stands in front, his trait stores a new repeat. The nearer character goes first.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Damage is Physical. The archive names no type.
- The skill duration is 3000s in the archive, longer than any battle. In practice the skill runs until she leaves the field, and the cooldown rarely matters.
- [ASSUMED] She casts as soon as any enemy is on the map, because that is the range of the skill.
- [ASSUMED] The Cold chance is rolled once per attack, when the arrow lands.
- [ASSUMED] The bonus damage is part of the same hit, so DEF applies once.
- [ASSUMED] Copies do not stack, whoever owns them. When one leaves, another active copy keeps the effects. Units of every player on the field count, Cyrene included.
- [ASSUMED] A debuff on an ally is a harmful status, DoT, a timed stat reduction without a source, or any effect of an enemy that is not marked as harmless. Drawbacks from the ally's own side stay.
- [ASSUMED] Debuffs without a time limit are removed by the cast, but not shortened later. Applying a debuff again shortens the new application.
- New debuffs on allies and newly spawned enemies are picked up every 0.25s. The shortened time counts from the application. A debuff shorter than about 0.3s can therefore run its full length.
- [ASSUMED] The slow is a standing debuff, applied once to each enemy. The AoE ATK bond cannot spread it.
- [ASSUMED] The damage bonus uses the engine's general damage multiplier, so attacks, skills and DoT are raised. Damage dealt as a fixed final amount is not.
- [ASSUMED] She must stand on the board. An empty tile in front does not extend the reach of the trait.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Localized names: [Japanese](https://genshin-builds.com/ja/hsr/character/cyrene), [Korean](https://genshin-builds.com/ko/hsr/character/cyrene).

Tests: `test/plugins/cyrene.test.js`.
