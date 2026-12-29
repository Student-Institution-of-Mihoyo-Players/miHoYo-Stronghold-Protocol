# HSR · Hysilens

Enable sandbox scripts, currency-protocol and hsr-hysilens. The 17 December 2026 design archive places this tier-2 Beast Garden / Damage Over Time Guard on ground tiles with 2 block and her own tile plus a 3-wide, 2-deep forward range.

- On acquisition, obtain 1 Bond Coin (the existing Alliance Coin item) (2 for elite). Two normal coins auto-merge into one golden coin. Equipping a normal coin grants 1 Fund and a golden coin grants 2 Funds. The two act1 versions use the same ID for a shield, so the manifest only lists versions with the coin.
- Lord is a ground-only template here. Basic attacks, Skill activation and retaliation exclude airborne enemies. A saber strike deals 100% ATK on every tile, overriding the default ranged penalty. HP loss cannot trigger retaliation. Incoming damage from enemies already affected by any DoT is reduced by 10% once, even outside the Skill.
- Maelstrom Rhapsody (绝海回涛，噬魂舞曲) starts at 10/22 SP with automatic recovery. For 10s each damaging enemy hit has a 50% chance to inflict a separate DoT on that attacker. Each ticks for 50% ATK at +1s and +2s. Five members add two ticks. Detonation triggers each application. At three members, each active application counts separately, even from the same attacker. End cooldown is 10s.
- [ASSUMED] Physical basic attacks and Arts DoT, Lord subclass, 13 deployment cost and automatic cast with an enemy in range. Temporary roster tier-2 HP/ATK/DEF are 2100/280/210 and 3360/448/336 with a 1.2s interval.

海瑟音为二费地面近卫，阻挡 2 名敌人。获得时发放 1 枚盟约之币，精英发放 2 枚。带有持续伤害的敌人对她造成的伤害降低 10%。技能期间每次受伤后独立判定，反击的持续伤害分别计时，互不覆盖。自然结算和引爆暂按法术伤害计算。

## Media

The battle rig uses the supplied 1410 Q-version Spine files. The standing setup rebinds the stockings to the thighs, tucks the lining under the skirt and plants both boots under the hips. The combat clips reuse the supplied blade and closed-eye expression, with authored foot placement, arm poses and effects. The official demonstration is the visual reference. [Official Hysilens character preview](https://www.youtube.com/watch?v=2Eh8Y8DEAeE)

The avatar, shop portrait, and full illustration are cropped and scaled from Hysilens's official _Honkai: Star Rail_ splash art ([BWIKI `海瑟音立绘.png`](https://wiki.biligame.com/sr/%E6%96%87%E4%BB%B6:%E6%B5%B7%E7%91%9F%E9%9F%B3%E7%AB%8B%E7%BB%98.png) · [Honkai: Star Rail Wiki `Character Hysilens Splash Art.png`](https://honkai-star-rail.fandom.com/wiki/File:Character_Hysilens_Splash_Art.png)). The full and lite game releases include the plugin definition. Install the separate `hsr-hysilens-1.1.0-assets.zip` with SHA-256 verification from the project root using `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>` (or pass a directory containing multiple `*-assets.zip` files). Package the media ZIP with `npm run package:plugin-assets -- hsr-hysilens`.

Run the following commands from a source checkout with Node, Python, Pillow, both original ZIPs, the official splash art PNG, and the eight downloaded MP3s (pass `--splash-art` alone to regenerate only the avatar, shop portrait, and illustration):

```sh
python3 local-art/hysilens-spine-3.8/build-media.py <1410-rig-zip> <hysilens-art-zip> --splash-art <official-splash-art-png> --voices <mp3-directory>
node tools/plugin.mjs pack hsr-hysilens
node tools/plugin.mjs check hsr-hysilens --strict
```

The editable Spine JSON is written to `.cache/plugin-authoring/hsr-hysilens/hysilens.json`. To create a media attachment, zip the plugin’s `assets/` and `voice/` directories together at the archive root. [Plugin release checklist](../../docs/PLUGINS.md#plugin-release-checklist)

## Chinese battle voices

Selection, deployment, battle start and first contact each have a Chinese line. The downed line uses the Chinese die voice slot. The basic attack uses the attack voice slot. Maelstrom Rhapsody randomly selects one of the two skill lines on cast. Both use the game’s voice volume and battle voice scheduling.

Fandom lists the original OGG files in four languages. BWIKI hosts downloadable MP3 copies of the main Chinese battle lines. [Fandom voice catalogue](https://honkai-star-rail.fandom.com/wiki/Category:Hysilens_Voice-Overs) · [BWIKI voice page](https://wiki.biligame.com/sr/%E6%B5%B7%E7%91%9F%E9%9F%B3/%E8%AF%AD%E9%9F%B3)

- Sword attack. [迷醉吧](https://patchwiki.biligame.com/images/sr/c/c2/rk2nfryaflksaa9rlsxtea67ki5twry.mp3)
- Maelstrom Rhapsody. [潮汐，与我沉沦](https://patchwiki.biligame.com/images/sr/3/36/9vob68sy7vfjwg56u3j0bcaatflzp9a.mp3)
- Maelstrom Rhapsody. [盛典，不醉不归](https://patchwiki.biligame.com/images/sr/c/c7/d864ywk6swv4v3770nhyselpjc5w9pu.mp3)
