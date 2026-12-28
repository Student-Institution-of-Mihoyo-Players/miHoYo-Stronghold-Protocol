# HSR · Sparkle (`hsr-sparkle`)

Standalone character plugin for 花火. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2**, ground tiles. Bonds: `bond_x_currency_protocol_elation`, `bond_x_currency_protocol_little_giants`, `bond_x_currency_protocol_dreamweave`.
- **Basic attack and talent**: Kicks an enemy for Physical damage equal to 100% ATK. Talent: Characters covered by the Little Giants bond gain +10 ASPD.
- **Skill, Sleepwalking Fish (`梦游鱼`)**: Stops attacking and gains +50% ATK. All enemies in range have -20% DEF and a 10% chance each second to be Feared for 1s. Costs 20 SP, starts with 8, with a 8s cooldown after it ends.
- **Trait** Normal: <On acquisition> Own active bonds gain +4 layers. (`<获得时>使自身已激活的羁绊层数+4。`)
- **Trait** Elite: <On acquisition> Own active bonds gain +8 layers. (`<获得时>使自身已激活的羁绊层数+8。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The Little Giants team effect is not implemented. The covered area follows the archive: the four adjacent tiles, or all eight at three members. Several copies of Sparkle grant the ASPD once.
- [ASSUMED] The archive lists six skill cells including [0,3] but marks the range as unchanged. The skill uses those six cells.

## Media

Art, Spine and effects stay out of Git. `local-art/hsr-party-spine-4.2/` holds the scripts that build the models and effects. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hsr-party-characters.test.js`.
