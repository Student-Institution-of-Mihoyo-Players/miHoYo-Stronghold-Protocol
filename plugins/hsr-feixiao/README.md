# HSR · Feixiao (`hsr-feixiao`)

Standalone **Honkai: Star Rail · Feixiao** (`飞霄`) script plugin (`class: "script"`, Tier 3 Lord Guard) for Currency Protocol.

## Kit & Mechanics

- **Tier & Bonds**: Tier 3 `追击` (`bond_x_currency_protocol_follow_up`) + `仙舟舰队` (`bond_x_currency_protocol_xianzhou_fleet`), Melee Lord Guard (`blockCnt: 2`).
- **Combat Trait**: `<战斗中>自身每携带1个装备，攻击间隔-20%（精英-30%）。` (`batPct: (elite ? -0.3 : -0.2) × unit.items.length`, subject to the engine's `-0.9` floor).
- **Talent**: Whenever an allied character in Feixiao's attack range (herself included) attacks an enemy, she restores `0.5` SP (when not mid-skill) and gains `1` stack of `【飞黄】` (`traitStacks: feihuang`).
- **Skill — Terrasplit (`凿破大荒`)**: Auto-trigger (`DEFAULT`, attack-recovery), `66` SP cost, `26` initial SP, `6` ammo charges, `6s` post-skill cooldown (`endCooldown: 6`). Takes off on activation: until the 6 empowered strikes are spent she blocks nobody, can hit aerial units and ground enemies cannot target her. Consumes all `【飞黄】` stacks and raises the ATK multiplier by `100% + 2% × stacks`.
- **`[ASSUMED]`**: One attack counts once, however many enemies it hits. Healing does not count. Taking off follows the engine rule for airborne allies, which also stops ground enemies from targeting her. `res: 10/15` and `cost: 16` are prototype balance values, and `wind_slash` is a custom procedural flipbook. Audio assets are omitted because Fandom CDN blocked automated voice fetches (`HTTP 403`).

## Local Media Setup

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

Install verified plugin media bundles via:

```bash
npm run setup -- --plugin-assets <zip|dir>
```
