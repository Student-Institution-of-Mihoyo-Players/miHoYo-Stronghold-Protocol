# HSR · Fu Xuan (`hsr-fu-xuan`)

Standalone character plugin for 符玄. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 3**, ground tiles, Block 3, own tile only. Bonds: `bond_x_currency_protocol_guard`, `bond_x_currency_protocol_little_giants`.
- **Basic attack**: Deals Physical damage equal to 100% ATK every 1.5s.
- **Talent**: Every friendly unit on the field, herself and summons included, has 20% Sanctuary while she is on the field. A lethal effect on her is prevented and sets her HP to 50% of Max HP, up to 2 times per battle.
- **Skill, Woes of Many Morphed to One (`天律大衍，历劫归一`)**: For 12s she stops attacking and blocks every ground enemy that reaches her tile. One use of the lethal save comes back, never above 2. She takes over 40% of the damage other friendly units take. Costs 36 SP (one per hit taken), starts with 12, with a 12s cooldown after it ends.
- **Trait** Normal: <When prep ends> The active bonds of herself and of the character 1 tile behind her gain 3 layers. (`<整备期结束时>使自身和身后1格角色已激活的羁绊层数+3。`)
- **Trait** Elite: The same with 6 layers. (`<整备期结束时>使自身和身后1格角色已激活的羁绊层数+6。`)

The trait uses the built-in `SERVER_ADD_BOND_POSITION` effect. It works from the board only, and Galactic Voyager repeats it. A bond both characters share gains the layers twice, as with the original trait.

Taking over follows the archive glossary. It happens after the victim's own DEF, Sanctuary and shields, and she receives the share as True DMG from the same source, which ignores her own shields and damage modifiers. Several Fu Xuans act in deployment order and multiply (40%, then 40% of the rest). True DMG and HP loss are never shared, so no share is passed on twice. A share can be lethal and then uses her talent.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Damage without a type is Physical.
- [ASSUMED] With full SP, the skill starts on the next hit she takes, as for Yunli.
- [ASSUMED] A lethal effect is any HP decrease that would knock her out, HP loss included.
- [ASSUMED] The uses belong to one copy and are not refilled by a redeployment. Extra casts also restore a use.
- [ASSUMED] Friendly units are the operators and summons of every squad on the field, without stage devices such as crates.
- [ASSUMED] The Chinese archive text is current. Its English version also heals her and the victim for 10% ATK, which is not implemented.
- [ASSUMED] Sanctuary uses the shared strongest-wins `protect` effect, refreshed every 0.25s. It lapses within 0.3s after she leaves.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines and no custom effects are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/fu-xuan.test.js`.
