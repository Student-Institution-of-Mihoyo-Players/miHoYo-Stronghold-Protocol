# HSR · Tribbie (`hsr-tribbie`)

Standalone character plugin for 缇宝. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 4**, high ground tiles. Bonds: `bond_x_currency_protocol_follow_up`, `bond_x_currency_protocol_little_giants`.
- **Basic attack**: Deals Physical damage equal to 50% ATK to one enemy every 1.7s, and 50% of that to other enemies within 1 tile of the target.
- **Talent**: Characters in range, Tribbie included, deal 30% more damage. Each attack of another character in range restores 0.2 Energy to her. Her own attacks give the normal 1.
- **Skill, Guess Who Lives Here (`猜猜这里住着谁`)**: Deals Physical damage equal to 100% ATK to all enemies in range. For the next 12s, each time a character in range deals attack damage to an enemy, that enemy also takes True DMG equal to 20% of Tribbie's ATK. Costs 50 SP (attack recovery), starts with 6, with a 6s cooldown after it ends.
- **Trait** Normal: <During battle> Characters on the 4 adjacent tiles have their per-round layer cap raised by 7. (`<战斗中>周围4格内的角色回合叠层上限+7。`)
- **Trait** Elite: The same with 14. (`<战斗中>周围4格内的角色回合叠层上限+14。`)

The aura and the raised caps follow units that move, redeploy, enter or leave, and end when she leaves. A character that moves without redeploying is picked up within 0.25s. Layers gained under a raised cap stay.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive's cost of 4 is the tier.
- [ASSUMED] The archive names no damage type for the basic attack and the opening hit. Both deal Physical damage.
- [ASSUMED] The skill starts when an enemy is in her range. The opening hit also reaches flying enemies.
- [ASSUMED] "Characters" are operators, including those of a partner on a shared field. Summons get no bonus, give no Energy and trigger no additional damage.
- [ASSUMED] The 30% is a normal damage bonus and multiplies with others, such as Little Giants. Break DMG, Elation DMG and fixed True DMG ignore it. Several copies give it once.
- [ASSUMED] Every attack event counts for the Energy, whatever its number of hits or targets, including attacks made during a skill and healing attacks. Direct skill damage without an attack gives none. Several copies each restore their own Energy. As usual, no Energy is gained while her skill runs.
- [ASSUMED] The additional damage applies to every damage instance, so a multi-hit or area attack triggers it for each hit and target. With several copies only the covering Tribbie with the highest ATK deals it. Range and skill state are checked when the damage lands. The opening hit does not trigger her own additional damage, but another copy's running skill counts it.
- [ASSUMED] The additional damage is fixed True DMG: it ignores damage modifiers and shields, is not attack damage and is credited to Tribbie.
- [ASSUMED] The raised cap covers every in-battle layer trait that has a cap, for each of its bonds. It does not change uncapped traits or prep traits. She does not raise her own cap. Two copies next to the same character add up.
- The skill names in Japanese and Korean come from public guides, not from an official page.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/tribbie.test.js`.
