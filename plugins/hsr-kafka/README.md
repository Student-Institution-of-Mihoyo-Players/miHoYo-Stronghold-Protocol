# HSR · Kafka (`hsr-kafka`)

Standalone character plugin for 卡芙卡. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 5**, high ground tiles. Bonds: `bond_x_currency_protocol_stellaron_hunters`, `bond_x_currency_protocol_damage_over_time`.
- **Basic attack and talent**: Deals Physical damage equal to 100% ATK. Talent: Basic attacks inflict Damage over Time equal to 50% ATK for 2s.
- **Skill, Moonlight Caresses Endlessly (`月光摩挲连绵`)**: Deals Physical damage equal to 50% ATK to up to 3 enemies in range. Damage over Time on them immediately deals 100% of its original damage. Holds 2 charges. Costs 10 SP, starts with 5, with a 5s cooldown after it ends.
- **Trait** Normal: <In battle> For every 5 Damage over Time layers, the skill triggers Damage over Time for an extra 1%. (`<战斗中>【持续伤害】羁绊每叠加5层，使技能触发持续伤害的倍率提高1%。`)
- **Trait** Elite: <In battle> For every 5 Damage over Time layers, the skill triggers Damage over Time for an extra 2%. (`<战斗中>【持续伤害】羁绊每叠加5层，使技能触发持续伤害的倍率提高2%。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Her basic attack applies physical Damage over Time as two one-second ticks of 50% ATK. Applications are independent, as for other Damage over Time.
- [ASSUMED] Her skill triggers Damage over Time itself through `battle.detonateDots`. The Damage over Time bond triggers it once more when active.
- [ASSUMED] Every five bond layers add one or two percentage points to her own trigger only.

## Media

Art, Spine and effects stay out of Git. `local-art/hsr-party-spine-4.2/` holds the scripts that build the models and effects. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hsr-party-characters.test.js`.
