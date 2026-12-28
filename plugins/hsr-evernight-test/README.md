# HSR · Evernight

Evernight is a tier-1 melee Specialist with one block and the Beast Garden (奇兽花园) bond supplied by `currency-protocol`. She also belongs to Dreamweave (梦境交织) and Summon (召唤). Her normal attack uses an Arts projectile shaped like a small jellyfish. For projectile testing, the placeholder cross-shaped range reaches five tiles forward; its side coverage is unchanged.

Deploying Evernight during preparation places a separate jellyfish cluster on the first available tile directly in front of her. If that tile is unavailable, the cluster enters the hand. The cluster occupies one tile, blocks two enemies, and can be moved during preparation. Once combat begins, normal board locking applies. Its provisional redeploy time is 40 seconds. The engine records it as a `kind: summon` token, so it is identified as a summon even though it is deployed as a separate piece.

Jellyfish Shelter (水母庇护, provisional) activates automatically at 20 SP, starting from 0 SP. It restores 25% of the maximum HP of Evernight's own cluster and gives that cluster +30 attack speed for eight seconds. It does not need a target in range. At full HP, only the attack-speed effect is visible. Another Evernight's cluster is never affected. Stats, cost, attack interval, range, SP, healing, and attack-speed values are prototype numbers ([ASSUMED]). The single in-game profession field is Specialist; the cluster's melee damage represents the Guard part of the design.

## Play

Enable **Currency Protocol** and **HSR · Evernight** in the room's Plugins panel. Recruit Evernight from the tier-1 shop, place her during preparation, and move her cluster as needed before starting combat. To check the skill, let the cluster take damage and watch Evernight automatically heal and speed up her own cluster.

The battle model uses the supplied third-anniversary `1413_长夜月` seated Spine rig. The first `Attack` raises her arm and marks the shot at 0.32 seconds. `Aim` holds the umbrella while a target remains; `AttackAim` adds a small arm and body movement for follow-up shots. When no target remains, she returns to seated idle and the umbrella is hidden. The umbrella follows the right-hand bone without gun-style recoil. `Skill` briefly raises it. The cluster uses one image and a single-root-bone bounce for its attack.

The projectile charges at the `evernight-umbrella-tip` bone for 0.2 seconds, then flies at four tiles per second. If the rig has not loaded, the visual uses a fallback point 0.55 tiles in front of Evernight. Damage is still resolved by the combat simulation. The latest umbrella, projectile, and cluster source images are kept under `local-art/evernight-art/`; rebuild the runtime media from the repository root with `node local-art/evernight-spine-3.8/build-media.mjs`.

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

To restore the Git-ignored artwork, Spine models, effects, and voices to a clean checkout, install `hsr-evernight-test-0.1.0-assets.zip` from the repository root with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>`. Package the media ZIP with `npm run package:plugin-assets -- hsr-evernight-test`. After changing any media or this README, run `node tools/plugin.mjs pack hsr-evernight-test` to refresh `plugin.lock.json`.

## Chinese and English battle voices

The plugin uses the [Chinese](https://honkai-star-rail.fandom.com/wiki/Evernight/Voice-Overs/Chinese) and [English](https://honkai-star-rail.fandom.com/wiki/Evernight/Voice-Overs) voice-over indexes. The lines chosen by the club are: Battle Begins: Weakness Break for selection, Treasure Opening 02 for deployment, Turn Begins 02 for battle start, Battle Begins: Danger Alert for first enemy contact, Assist Skill: Trailblaze Companions and Basic ATK 01 for random basic attacks, Enemy Target Found / Ultimate: Activate / Ultimate: Unleash for random skill casts, Talent 01 for settlement, and Downed 02 when defeated. The Assist Skill entry on the wiki points to the March 7th Assist Skill 01 audio file in both languages; the plugin uses that referenced file. These lines are adapted to this prototype's events rather than claiming to match their original HSR triggers.

Choose **Chinese** or **English** in the game's voice settings. The corresponding `audio.voice` or `audio.voiceEn` bank is selected automatically. Other languages fall back to Chinese for this character. Basic-attack speech uses the voice channel's ten-second per-unit cooldown. The downed line uses the language-aware `die` voice slot, which this fork adds to the battle audio manager. Reapply the plugin in a room that had it enabled before the audio update.

Four short, locally synthesized placeholder effects play for umbrella firing, projectile impact, cluster attack, and Jellyfish Shelter. They use SFX volume independently of speech. Regenerate them with `node local-art/evernight-spine-3.8/build-sfx.mjs <path-to-ffmpeg>`. The Git-ignored `voice/cn/`, `voice/en/`, and `assets/audio/evernight/` files are included in the media ZIP. To fetch the voices again from the wiki's file API, run `./local-art/evernight-spine-3.8/download-voices.ps1` in PowerShell, then repack the plugin and media ZIP.

## Verification

From the repository root, run `node tools/plugin.mjs check hsr-evernight-test --strict`, `node --test test/plugins/evernight.test.js`, and `node tools/plugin.mjs pack hsr-evernight-test`.
