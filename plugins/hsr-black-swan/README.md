# HSR · Black Swan (`hsr-black-swan`)

Standalone **Honkai: Star Rail · Black Swan** (`黑天鹅`) script plugin (`class: "script"`, Tier 1 Core Caster) for Currency Protocol.

## Kit & Mechanics

- **Tier & Bonds**: Tier 1 `持续伤害` (`bond_x_currency_protocol_damage_over_time`) + `梦境交织` (`bond_x_currency_protocol_dreamweave`), Ranged Caster (`blockCnt: 1`).
- **Meta Trait** (`SERVER_GAIN` / `SERVER_ADD_BOND`): `<获得时>使自身羁绊层数+2（精英+4）。`
- **Talent**: After each basic attack main hit, inflicts 20% Vulnerability (`dmgTakenMul: 1.2`) on the target for `3s`.
- **Skill — Bliss of Otherworld's Embrace (`失坠，伪神的黄昏`)**: Auto-trigger (`SEARCH`), `24` SP cost, `14` initial SP, `6s` post-cast cooldown (`endCooldown: 6`). Places an Arcane Circle over every targetable enemy in range, dealing `100%` ATK Arts damage immediately and `100%` ATK Arts DoT once per second for `5s`.
- **`[ASSUMED]` Prototype Tuning**: Normal and elite base stats/costs (`maxHp: 1150/1500`, `atk: 360/470`, `def: 85/110`, `res: 15/20`, `bat: 1.6`, `cost: 11`) are prototype balance values, and `tarot_projectile` / `arcana_circle` FX flipbooks are custom procedural art. Audio assets are omitted because Fandom CDN blocked automated voice fetches (`HTTP 403`).

## Local Media Setup

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

Install verified plugin media bundles via:

```bash
npm run setup -- --plugin-assets <zip|dir>
```
