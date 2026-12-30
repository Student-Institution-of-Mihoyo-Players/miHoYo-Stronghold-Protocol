# HSR · Robin (`hsr-robin`)

Standalone character plugin for 知更鸟 (the original form, not 知更鸟•晴歌). It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2**, high ground tiles. Bonds: `bond_x_currency_protocol_follow_up`, `bond_x_currency_protocol_girls_band`.
- **Basic attack and talent**: Deals Physical damage equal to 100% ATK to one enemy every 1.7s. Talent: Characters in range, Robin included, gain +15 ATK Speed.
- **Skill, Vox Harmonique, Opus Cosmique (`千音迭奏，群星赋格`)**: For 20s she stops attacking, her Block becomes 0 and she releases blocked enemies. Characters in range gain ATK +10%. Each time one of them deals attack damage to an enemy, that enemy also takes True DMG equal to 20% of Robin's ATK. Costs 30 SP, starts with 10, with a 10s cooldown after it ends.
- **Trait** Normal: <When prep ends> The active bond with the most layers gains 2 layers. Also works on the bench. (`<整备期结束时>使当前已激活且层数最多的羁绊层数+2（自身在备战席也生效）。`)
- **Trait** Elite: The same with 4 layers. (`<整备期结束时>使当前已激活且层数最多的羁绊层数+4（自身在备战席也生效）。`)

Several copies of Robin do not stack. The auras follow units that move, redeploy, enter or leave, and end when she leaves. A character that moves without redeploying is picked up within 0.25s.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The archive names no damage type for the basic attack. It deals Physical damage.
- [ASSUMED] The skill starts when an enemy is in her range.
- [ASSUMED] "Characters" are operators, including those of a partner on a shared field. Summons get no buff and trigger no additional damage.
- [ASSUMED] The additional damage applies to every damage instance, so a multi-hit or area attack triggers it for each hit and target. With several copies only the covering Robin with the highest ATK deals it. Range and skill state are checked when the damage lands.
- [ASSUMED] The additional damage uses her current ATK, including her own +10%. It is not attack damage and is credited to Robin.
- [ASSUMED] On equal layers the first bond in id order gains them, as with Aventurine.
- [ASSUMED] The bench is the hand. The temporary overflow bench does not trigger the trait. Galactic Voyager repeats the trait at three members, including from the hand.
- The Japanese and Korean skill names are translations. The official names could not be confirmed.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/robin.test.js`.
