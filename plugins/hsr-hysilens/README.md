# HSR · Hysilens

Enable `currency-protocol` and `hsr-hysilens` together. Both forms are tier-2 ranged Core Casters with 1 block and the Beast Garden and Damage over Time bonds.

- **Basic attack.** Deals Arts damage to one enemy.
- **Tide Strings (潮弦).** Hysilens pauses basic attacks for a 1.6-second performance. At the start and end, she applies a four-second effect to each enemy currently in range. Each second it deals physical damage equal to 60% of her ATK. The effect follows the enemy outside her range. Reapplication restarts the timer.

[ASSUMED] Base stats, range, SP cost, starting SP and skill timing are prototype balance choices.

## Media

The battle rig uses the supplied 1410 Q-version Spine files. The standing setup rebinds the stockings to the thighs, tucks the lining under the skirt and plants both boots under the hips. The combat clips reuse the supplied blade and closed-eye expression, with authored foot placement, arm poses and effects. The official demonstration is the visual reference. [Official Hysilens character preview](https://www.youtube.com/watch?v=2Eh8Y8DEAeE)

The avatar, shop portrait, and full illustration are cropped and scaled from Hysilens's official _Honkai: Star Rail_ splash art ([BWIKI `海瑟音立绘.png`](https://wiki.biligame.com/sr/%E6%96%87%E4%BB%B6:%E6%B5%B7%E7%91%9F%E9%9F%B3%E7%AB%8B%E7%BB%98.png) · [Honkai: Star Rail Wiki `Character Hysilens Splash Art.png`](https://honkai-star-rail.fandom.com/wiki/File:Character_Hysilens_Splash_Art.png)). The full and lite game releases include the plugin definition. Install the separate `hsr-hysilens-1.0.5-assets.zip` with SHA-256 verification from the project root using `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>` (or pass a directory containing multiple `*-assets.zip` files). Package the media ZIP with `npm run package:plugin-assets -- hsr-hysilens`.

Run the following commands from a source checkout with Node, Python, Pillow, both original ZIPs, the official splash art PNG, and the eight downloaded MP3s (pass `--splash-art` alone to regenerate only the avatar, shop portrait, and illustration):

```sh
python3 local-art/hysilens-spine-3.8/build-media.py <1410-rig-zip> <hysilens-art-zip> --splash-art <official-splash-art-png> --voices <mp3-directory>
node tools/plugin.mjs pack hsr-hysilens
node tools/plugin.mjs check hsr-hysilens --strict
```

The editable Spine JSON is written to `.cache/plugin-authoring/hsr-hysilens/hysilens.json`. To create a media attachment, zip the plugin’s `assets/` and `voice/` directories together at the archive root. [Plugin release checklist](../../docs/PLUGINS.md#plugin-release-checklist)

## Chinese battle voices

Selection, deployment, battle start and first contact each have a Chinese line. The downed line uses the Chinese die voice slot. The basic attack uses the attack voice slot. Tide Strings randomly selects one of the two skill lines on cast. Both use the game’s voice volume and battle voice scheduling.

Fandom lists the original OGG files in four languages. BWIKI hosts downloadable MP3 copies of the main Chinese battle lines. [Fandom voice catalogue](https://honkai-star-rail.fandom.com/wiki/Category:Hysilens_Voice-Overs) · [BWIKI voice page](https://wiki.biligame.com/sr/%E6%B5%B7%E7%91%9F%E9%9F%B3/%E8%AF%AD%E9%9F%B3)

- Sword attack. [迷醉吧](https://patchwiki.biligame.com/images/sr/c/c2/rk2nfryaflksaa9rlsxtea67ki5twry.mp3)
- Tide Strings. [潮汐，与我沉沦](https://patchwiki.biligame.com/images/sr/3/36/9vob68sy7vfjwg56u3j0bcaatflzp9a.mp3)
- Tide Strings. [盛典，不醉不归](https://patchwiki.biligame.com/images/sr/c/c7/d864ywk6swv4v3770nhyselpjc5w9pu.mp3)
