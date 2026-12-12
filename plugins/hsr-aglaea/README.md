# Aglaea · Golden Thread

Aglaea is a tier-5 melee Charger with one block, Beast Garden and Combo. Enable Currency Protocol and Aglaea in a room on a server started with `HOST=127.0.0.1 PORT=3000 SP_TEST_MODE=1 SP_PLUGIN_SCRIPTS=sandbox npm start`. The script implements the character in both her normal and elite forms.

During battle, each layer of Aglaea’s own active bonds adds 0.01 SP/s to her natural recovery. This includes layers already held at battle start. Garmentmaker tracks its own attack speed separately.

When you place Aglaea in preparation, one targetable, zero-block Garmentmaker goes to the bench. Place it manually on an open ground tile in the eight squares around her, including diagonals. If you leave it on the bench, it does not join the battle. Select Garmentmaker to see its own details: its talent section lists the 35% owner-ATK attack, the +6 ASPD stacks (up to four) and the 60% Arts joint strike. It attacks independently every 1.2 seconds at 35% of Aglaea’s ATK. Aglaea marks one enemy for three seconds. Garmentmaker prioritizes that enemy in reach and gains +6 ASPD on each damaging strike against it, up to four stacks. Only Aglaea’s own kills grant 1 DP.

Supreme Stance starts at 8/16 SP and lasts eight seconds. Aglaea inherits Garmentmaker’s speed bonus. Every two damaging primary hits on the same threaded enemy can prime one joint strike. Garmentmaker spends its next normal swing dealing 60% of Aglaea’s ATK as Arts damage. A broken thread or the end of the stance cancels the pair. A defeated sprite returns when Aglaea casts and its original tile is available. Both leave when Aglaea retreats; if she redeploys, her previously fielded sprite can return to its original tile as well.

## Media and testing

The separate Garmentmaker Spine 3.8 rig uses cut layers from the approved concept sheet and is bundled in the release media archive (`puppet.skel`). The token entry maps its own model and avatar. The summon avatar is from [BWiki](https://wiki.biligame.com/sr/「衣匠」).

The supplied 1402 chibi rig supplies the idle and expressions. The combat clips, rapier and golden slash are authored for this plugin. Rebuild the original owner attack rig with `python3 local-art/aglaea-spine-3.8/build-media.py <1402-directory>`. The avatar, portrait, illustration and enhanced basic attack icon come from the [BWiki character page](https://wiki.biligame.com/sr/阿格莱雅). The four dubs use the character's turn start, return, danger alert, basic attack, ultimate activation, downed and victory recordings from the [BWiki voice catalogue](https://wiki.biligame.com/sr/阿格莱雅/语音). Original game materials belong to their respective rights holders.

Run `node tools/plugin.mjs pack hsr-aglaea`, `node tools/plugin.mjs check hsr-aglaea --strict` and `node tools/plugin.mjs test hsr-aglaea` after changing the plugin. Package local media with `npm run package:plugin-assets -- hsr-aglaea`. Install the matching media archive with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <zip-or-directory>`.
