# HSR · Castorice (`hsr-castorice`)

Standalone **Honkai: Star Rail · Castorice** (`遐蝶`) script plugin (`class: "script"`, Tier 3 Core Caster with summon **Dead Dragon: Pollux** `死龙·玻吕刻斯`) for Currency Protocol.

## Kit & Mechanics

- **Tier & Bonds**: Tier 3 `黄金大饭店` (`bond_x_currency_protocol_grand_restaurant`) + `召唤` (`bond_x_currency_protocol_summon`).
- **Meta Traits (`SERVER_GAIN`)**:
  - `<获得时>使自身羁绊层数+3（精英+6）。` (`SERVER_ADD_BOND`)
  - `<获得时>使当前已激活且层数最多的羁绊层数+3（精英+6）。` (`SERVER_ADD_BOND_ACTIVATED_MOST_LAYER`)
- **`[ASSUMED]` Combat Kit & Summon Prototype**:
  - **Profession & Stats**: Tier 3 Core Caster (`RANGED`, `arts`, `blockCnt: 1`, normal `maxHp: 2400, atk: 520, def: 130, res: 20, bat: 1.6, cost: 16`; elite `3100 / 670 / 170 / 25`).
  - **Talent**: When friendly deployed units lose HP, gains `Newbud` (`traitStacks: newbud`, cap `100`) and restores `0.5` SP.
  - **Skill — Doomshriek, Bell of Resurgence (`亡喉咆哮，苏生之铃`)**: Auto-trigger (`SP_FULL`), `20` SP cost, `10` initial SP, `6s` post-cast cooldown. Drains `15%` current HP (non-lethal, leaving at least `1` HP) from deployed allied operators, summons **Pollux** (`token_x_hsr_castorice_pollux`) on the nearest free melee tile in range (or heals Pollux to full if alive), and unleashes a `180%` Pollux ATK AoE Arts Nether Breath. When Pollux is defeated in battle, it explodes for `140%` ATK AoE Arts damage within radius `2` and heals nearby allies for `15%` Max HP. When Castorice is defeated, Pollux retreats safely.
  - **Art & FX**: `pollux` Spine 3.8 dragon rig, `nether_orb`, and `nether_breath` flipbooks are custom procedural art. Audio assets are omitted because Fandom CDN blocked automated voice fetches (`HTTP 403`).

## Local Media Setup

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

Install verified plugin media bundles via:

```bash
npm run setup -- --plugin-assets <zip|dir>
```
