# Aglaea and Garmentmaker

Aglaea is a ground-only, two-block melee unit. Her single-target thrust deals 100% physical damage every 1.1s and flashes a short golden cut on impact.

Deploy Garmentmaker on an adjacent ground tile in preparation. It cannot be targeted and attacks ground or aerial enemies every 1.2s using its own ATK. Either partner’s damaging attack adds 50% of the other’s current ATK as True damage. The extra hit uses normal damage settlement, including shields that absorb True damage.

Aglaea starts at 12/35 SP, gains 1 SP per attack and 0.01 SP/s (elite 0.02 SP/s) per active personal bond layer. Recovery multipliers scale only the bonus, not a default natural recovery rate. Her instant skill has a 2s cooldown. Each cast, including Combo repeats, either returns a missing summon to its free original tile or grants it another 40 ASPD and hits one enemy in Aglaea’s range for their combined ATK. Speed stacks reset on departure.

## Media and testing

The separate Garmentmaker Spine 3.8 rig uses cut layers from the approved concept sheet and is bundled in the release media archive (`puppet.skel`). The token entry maps its own model and avatar. The summon avatar is from [BWiki](https://wiki.biligame.com/sr/「衣匠」).

The supplied 1402 chibi rig supplies the idle and expressions. The combat clips, rapier and golden slash are authored for this plugin. Rebuild the original owner attack rig with `python3 local-art/aglaea-spine-3.8/build-media.py <1402-directory>`. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. The four dubs use the character's turn start, return, danger alert, basic attack, ultimate activation, downed and victory recordings from the [BWiki voice catalogue](https://wiki.biligame.com/sr/阿格莱雅/语音). Original game materials belong to their respective rights holders.

Run `node tools/plugin.mjs pack hsr-aglaea`, `node tools/plugin.mjs check hsr-aglaea --strict` and `node tools/plugin.mjs test hsr-aglaea` after changing the plugin. Package local media with `npm run package:plugin-assets -- hsr-aglaea`. Install the matching media archive with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <zip-or-directory>`.
