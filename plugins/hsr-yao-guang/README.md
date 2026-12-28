# HSR · Yao Guang (`hsr-yao-guang`)

Standalone character plugin for 爻光. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 3**, high ground tiles. Bonds: `bond_x_currency_protocol_elation`, `bond_x_currency_protocol_ten_thousand_stars`.
- **Basic attack and talent**: Does not attack. Talent: 3 Hunting Eyes orbit her. An eye that touches an Elation character disappears and grants +30% Elation DMG for 6s, then returns after 6s. Characters with the effect are ignored.
- **Skill, Iron-Feathered Finery, All Six Lines Auspicious (`霓裳铁羽，六爻皆吉`)**: Range expands. A Hunting Eye that touches an enemy deals Physical damage equal to 50% ATK and raises the damage it takes by 10% for 6s. Each eye collides at most once every 0.5s. Costs 36 SP, starts with 6, with a 12s cooldown after it ends.
- **Trait** Normal: <When prep starts> Gain 2 free refreshes. (`<整备期开始时>获得2次免费刷新。`)
- **Trait** Elite: <When prep starts> Gain 2 free refreshes. Also works on the bench. (`<整备期开始时>获得2次免费刷新（自身在备战席也生效）。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The archive gives no orbit. Three evenly spaced eyes circle at 1.5 tiles (1.6 during the skill) once every four seconds.
- [ASSUMED] Collision reach is 0.6 tiles, or 0.75 during the skill. The positions are checked every 0.2s.
- [ASSUMED] The Elation DMG bonus multiplies the shared Elation formula (`dmg.elationMul`), or hits tagged `elation` when the bond is inactive. It has no effect outside Elation damage.

## Media

Art, Spine and effects stay out of Git. `local-art/hsr-party-spine-4.2/` holds the scripts that build the models and effects. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hsr-party-characters.test.js`.
