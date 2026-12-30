# HSR · Feixiao (`hsr-feixiao`)

Standalone **Honkai: Star Rail · Feixiao** (`飞霄`) script plugin (`class: "script"`, Tier 3 Lord Guard) for Currency Protocol.

## Kit & Mechanics

- **Tier & Bonds**: Tier 3 `追击` (`bond_x_currency_protocol_follow_up`) + `仙舟舰队` (`bond_x_currency_protocol_xianzhou_fleet`), Melee Lord Guard (`blockCnt: 2`).
- **Combat Trait**: `<战斗中>自身每携带1个装备，攻击间隔-20%（精英-30%）。` (`batPct: (elite ? -0.3 : -0.2) × unit.items.length`, subject to the engine's `-0.9` floor).
- **Talent**: Whenever an enemy inside Feixiao's attack range suffers a non-True damage hit, she restores `0.5` SP (when not mid-skill) and gains `1` stack of `【飞黄】` (`traitStacks: feihuang`).
- **Skill — Terrasplit (`凿破大荒`)**: Auto-trigger (`DEFAULT`, attack-recovery), `66` SP cost, `26` initial SP, `6` ammo charges, `6s` post-skill cooldown (`endCooldown: 6`). Consumes all `【飞黄】` stacks on activation and increases damage dealt by `100% + 2% × stacks` across 6 empowered strikes.
- **`[ASSUMED]` Prototype Tuning**: Normal and elite base stats/costs (`maxHp: 2150/2800`, `atk: 590/760`, `def: 280/360`, `res: 10/15`, `bat: 1.3`, `cost: 16`) are prototype balance values, and `wind_slash` is a custom procedural flipbook. Audio assets are omitted because Fandom CDN blocked automated voice fetches (`HTTP 403`).

## Local Media Setup

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

Install verified plugin media bundles via:

```bash
npm run setup -- --plugin-assets <zip|dir>
```
