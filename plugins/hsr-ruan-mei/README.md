# HSR · Ruan Mei (`hsr-ruan-mei`)

Standalone **Honkai: Star Rail · Ruan Mei** (`阮·梅`) script plugin (`class: "script"`, Tier 4 Decel Binder Supporter) for Currency Protocol.

## Kit & Mechanics (`[ASSUMED]` Prototype)

Because Ruan Mei was not listed in the Currency Wars design archive, her full kit, tier, bonds, and tuning are prototype values:

- **Tier & Bonds (`[ASSUMED]`)**: Tier 4 `星间旅人` (`bond_x_currency_protocol_stellar_travelers`) + `击破` (`bond_x_currency_protocol_break`), Ranged Decel Binder (`SUPPORT` / `slower`, `blockCnt: 1`, normal `1650 / 460 / 135 / res 25 / bat 1.9 / cost 17`, elite `2150 / 590 / 175 / res 30`).
- **Global Combat Aura**: While Ruan Mei is deployed and alive, all friendly deployed units receive `+12` ASPD and `+12%` damage dealt (`dmgDealtMul: 1.12`, strongest-source-wins).
- **Basic Attack**: Deals Arts damage and briefly slows (`moveMul: 0.7` for `1.5s`).
- **Skill — Petals to Stream, Repose in Repartee (`摇花缎水，沾衣不摘`)**: Auto-trigger (`SP_FULL`), `26` SP cost, `14` initial SP, `10s` duration, `6s` post-skill cooldown. Allies inside Ruan Mei's range gain `25%` DEF and RES ignore (`defIgnorePct: 0.25`, `resIgnorePct: 0.25`, strongest-source-wins). The first time each enemy inside her range suffers damage during the cast, triggers `Thanatoplum Rebloom` (`残梅绽`): `35%` slow (`moveMul: 0.65`) and `20%` Vulnerability (`dmgTakenMul: 1.2`) for `3s`, plus `120%` Ruan Mei ATK Arts burst damage.
- **Art & FX**: `plum_projectile` and `plum_field` are custom procedural flipbooks. Audio assets are omitted because Fandom CDN blocked automated voice fetches (`HTTP 403`).

## Local Media Setup

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

Install verified plugin media bundles via:

```bash
npm run setup -- --plugin-assets <zip|dir>
```
