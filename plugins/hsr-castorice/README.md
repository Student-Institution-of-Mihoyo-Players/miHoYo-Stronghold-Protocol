# HSR · Castorice (`hsr-castorice`)

Standalone **Honkai: Star Rail · Castorice** (`遐蝶`) script plugin (`class: "script"`, tier 3 operator with the summon **Dead Dragon: Pollux** `死龙·玻吕刻斯`) for Currency Protocol.

## Kit & Mechanics

- **Tier & Bonds**: Tier 3 `黄金大饭店` (`bond_x_currency_protocol_grand_restaurant`) + `召唤` (`bond_x_currency_protocol_summon`).
- **Meta Traits (`SERVER_GAIN`)**:
  - `<获得时>使自身羁绊层数+3（精英+6）。` (`SERVER_ADD_BOND`)
  - `<获得时>使当前已激活且层数最多的羁绊层数+3（精英+6）。` (`SERVER_ADD_BOND_ACTIVATED_MOST_LAYER`)
- **Combat Kit**:
  - **Trait**: Slashes one enemy for `100%` ATK Arts damage every `1.4s`. Ground tiles, block `2`.
  - **Talent — Flow of Life and Death (`生死流转`)**: Whenever the HP of an ally other than Pollux goes down or up, a living Pollux is healed for the same amount. Without Pollux, every full `100` HP gives Castorice `0.1` SP.
  - **Skill — `亡喉怒哮，苏生之颂铃`**: `29` SP, `9` initial, `30s`, `9s` cooldown. Redeploys Pollux if it has fallen. Castorice attacks 2 enemies at a time. The skill ends early when Pollux falls.
  - **Pollux** (`token_x_hsr_castorice_pollux`): placed in prep on a ground tile in her attack range, block `9`. Each breath hits up to 4 enemies for `20%` of its Max HP. Every second it loses `25%` of its Max HP, and its damage and HP loss grow by `10%`. A lethal effect leaves it invulnerable for `1s`, in which it strikes random enemies in range 6 times for `30%` of its Max HP and then falls. It leaves with Castorice.
- **`[ASSUMED]`**:
  - Pollux deals Arts damage and can hit aerial units. The growth is additive (`+10%`, `+20%`, ...) and also raises the final six strikes.
  - The skill returns Pollux to its prep tile, or to the nearest free ground tile if that one is taken, in Castorice's range first. A living Pollux stays as it is, even during its last second. If the player never placed it, no Pollux appears and the skill only adds the second target.
  - HP changes of every ally count, those of teammates included. They reach Pollux four times a second. What is left below `100` HP stays for the next change, and is cleared when Pollux arrives or falls.
  - `res: 20/25` and `cost: 16` are prototype balance values.
- **Art & FX**: `pollux` Spine 3.8 dragon rig, `nether_orb`, and `nether_breath` flipbooks are custom procedural art. Audio assets are omitted because Fandom CDN blocked automated voice fetches (`HTTP 403`).

## Local Media Setup

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

Install verified plugin media bundles via:

```bash
npm run setup -- --plugin-assets <zip|dir>
```
