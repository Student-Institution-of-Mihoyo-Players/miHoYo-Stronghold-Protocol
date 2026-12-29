# HSR · Sparxie (`hsr-sparxie`)

Standalone character plugin for 火花. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 1**, high ground tiles. Bonds: `bond_x_currency_protocol_elation`, `bond_x_currency_protocol_phantasmoon_games`, `bond_x_currency_protocol_girls_band`.
- **Basic attack and talent**: Deals Physical damage equal to 100% ATK. Talent: Punchline accumulation efficiency +100%.
- **Skill, Revelry of Many Selves, Keep the Cameras Rolling (`万我狂欢，镜头不要停`)**: Gains 10 Punchline and deals Physical damage equal to 100% ATK to all enemies in range. Costs 16 SP, starts with 8, with a 8s cooldown after it ends.
- **Trait** Normal: <When prep ends> The active bond with the most layers gains +1 layers. Also works on the bench. (`<整备期结束时>使当前已激活且层数最多的羁绊层数+1（该角色在备战席也生效）。`)
- **Trait** Elite: <When prep ends> The active bond with the most layers gains +2 layers. Also works on the bench. (`<整备期结束时>使当前已激活且层数最多的羁绊层数+2（该角色在备战席也生效）。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Her +100% Punchline efficiency covers both the skill (20 per cast) and the Punchline from her own Energy. The shared Elation system scales each gain as it happens. Punchline needs an active Elation bond.

## Media

Art, Spine and effects stay out of Git. `local-art/hsr-party-spine-4.2/` holds the scripts that build the models and effects. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hsr-party-characters.test.js`.
