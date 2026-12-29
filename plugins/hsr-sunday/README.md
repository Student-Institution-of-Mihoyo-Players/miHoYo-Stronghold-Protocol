# HSR · Sunday (星期日)

Enable `currency-protocol` and `hsr-sunday` in the room. Sunday is a tier-2 ranged Supporter with one block in both forms. His faction bonds are Trailblaze Silver Rail (`开拓银轨`) and Phantasmoon Games (`幻月游戏`), and his style bond is Energy (`能量`).

## Running

Script plugins need the server owner's explicit opt-in:

```bash
SP_PLUGIN_SCRIPTS=sandbox npm start
```

Without it the plugin panel lists every script plugin (Sunday and Aglaea) as unavailable. `SP_PLUGIN_SCRIPTS=trusted` also works on a local listening address when this plugin's `plugin.lock.json` SHA-256 is pinned in `plugins/config.json` under `trusted`; a public address needs `sandbox`.

## Prep Trait (整备能力)

`<进入备战期时>` (`SERVER_PREP_START` / `SERVER_ADD_BOND_POSITION`): While Sunday is deployed on the board at the start of Prep, every active bond of Sunday and of the ally one tile ahead of his facing gains one layer (two for elite).

Sunday also counts toward [Phantasmoon Games](../currency-protocol/README.md#phantasmoon-games-幻月游戏) while on the Bench. The bond activates at two members and grants its own preparation layers at three. Energy needs two deployed members.

## Basic Attack, Skill & Talent

- **Basic Attack**: Launches a paper doll at a single target within his 3×4 range (`dRow ∈ {-1, 0, 1}`, `dCol ∈ {-1, 0, 1, 2}`), dealing `100%` ATK Arts damage with no splash.
- **Skill — Benison of Paper and Rites (`纸与仪典的恩赐`)**: Auto-trigger (`SP_FULL`), `14` SP cost, `7` initial SP, automatic SP recovery, `7s` duration, and `7s` post-skill cooldown (`endCooldown: 7`). While active, Sunday stops attacking, summons a paper doll visual, and continuously grants other allies inside his attack range `+15%` damage dealt (`dmgDealtMul: 1.15`, strongest source wins across multiple copies) and `+1` SP every second (`giveSp`).
- **Talent — Thorns (`【荆棘】`)**: Whenever the Astral Express train strikes an enemy (via `damageApplied` with tags `express_rail_train` / `train_impact` / `hsr_train`, or the `hsr:trainImpact` battle event), inflicts `【荆棘】` for `5s`. Each second, affected enemies take Arts damage equal to `50%` of Sunday's ATK multiplied by the distance (in meters) they moved during that second.

## `[ASSUMED]` Design Defaults

- Prototype tier-2 Supporter base stats: normal `1350 HP / 430 ATK / 100 DEF / 15 RES / 1.6s BAT / 13 cost`, elite `1750 HP / 540 ATK / 125 DEF / 20 RES / 1.6s BAT / 13 cost`; trait, skill, and talent multipliers stay equal across forms until elite scaling is finalized.
- Basic attacks and `【荆棘】` deal Arts damage; `1` battlefield tile equals `1` meter for displacement damage.
- The skill triggers automatically at full SP (`AUTO` / `SP_FULL`), pauses re-casting for `7s` after ending (`endCooldown: 7`), grants `+1` SP/s directly via `giveSp`, and summons the paper doll as a visual effect rather than an independent unit.
- Because the Trailblaze Silver Rail train mechanic is not yet implemented in `currency-protocol`, `hsr-sunday` exposes standard battle hooks (`hsr:trainImpact` and train-tagged `damageApplied`) ready for integration and directly tested in CI.

## Media & Installation

- Official character splash art (`avatar.png`, `portrait.png`, `illust.png`) and skill icon (`skill.png`) are downloaded from the Honkai: Star Rail BWIKI ([星期日](https://wiki.biligame.com/sr/%E6%98%9F%E6%9C%9F%E6%97%A5)) and cropped for game containers.
- The battle rig uses Sunday's Spine 4.1 chibi skeleton with locally authored `Start`, `Attack`, `Skill_1_Begin`, `Skill_1_Loop`, `Skill_1_End`, and `Die` clips plus `OnAttack` hit timing (`0.28s`) and custom paper-doll flipbooks (`node local-art/sunday-spine-4.1/build-media.mjs`).
- Four-language battle voice banks (`voice`, `voiceEn`, `voiceKr`, `voiceJp`) are indexed from the Honkai: Star Rail Fandom Wiki ([Sunday/Voice-Overs](https://honkai-star-rail.fandom.com/wiki/Sunday/Voice-Overs)). Because Fandom's media CDN blocks automated downloads with HTTP 403, generate the download list with `node local-art/sunday-spine-4.1/download-voices.mjs --list`, download the `.ogg` clips in a browser, and import them with `node local-art/sunday-spine-4.1/download-voices.mjs --from <downloaded-folder>`.

Package media with:

```bash
npm run package:plugin-assets -- hsr-sunday
```

Install the packaged media ZIP with hash verification from the repository root:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets .cache/plugin-assets/hsr-sunday-1.0.0-assets.zip
```
