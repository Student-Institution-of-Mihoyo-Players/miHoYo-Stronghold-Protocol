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
- **Skill — Benison of Paper and Rites (`纸与仪典的恩赐`)**: Instant auto-trigger (`SP_FULL`), `7` SP cost, `2` initial SP, automatic SP recovery and a `4s` cooldown (`endCooldown: 4`). Every allied unit in his attack range recovers `10%` of its maximum energy and deals `20%` more damage for `4s` (`dmgDealtMul: 1.2`). Several Sundays refresh one damage bonus instead of stacking it, while each cast restores energy. He keeps attacking.
- **Talent — Thorns (`【荆棘】`)**: Whenever the Astral Express train strikes an enemy (via `damageApplied` with tags `express_rail_train` / `train_impact` / `hsr_train`, or the `hsr:trainImpact` battle event), inflicts `【荆棘】` for `5s`. Each second, affected enemies take True Damage equal to `50%` of Sunday's ATK multiplied by the tiles they moved during that second. It ignores every damage modifier and shield.

## `[ASSUMED]` Design Defaults

- The panel follows the archive: normal `1180 HP / 340 ATK / 95 DEF / 1.7s BAT`, elite `1500 HP / 420 ATK / 120 DEF / 1.7s BAT`. `15` / `20` RES and `13` cost are assumed.
- Basic attacks deal Arts damage.
- "Allied units in range" includes Sunday himself, so he also recovers energy and gains the damage bonus. The paper doll is a visual effect rather than an independent unit.
- While the `4s` bonus of a cast runs, a Trailblaze Silver Rail train whose Space Anchor lies in his attack range also deals `20%` more damage. Each vehicle checks this on impact.

## Media & Installation

- The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.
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
