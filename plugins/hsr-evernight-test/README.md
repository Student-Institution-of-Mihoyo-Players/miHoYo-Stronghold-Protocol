# HSR · Evernight

Evernight blocks two enemies and gains two layers (four for elite) on each bond when acquired. Enable Currency Protocol and Evernight. In preparation, Long Night appears in front if possible, otherwise in hand. It can be moved separately.

Long Night cannot attack or block. Contact costs its full maximum HP and deals that amount to enemies on its tile. It returns in 10s. Good Night reduces the timer by 10s, banking unused seconds for later deaths (4 initial SP, 14 automatic SP, 4s cooldown). Active Dreamweave links Evernight to Long Night even while it is down. Her threads apply 20% Fragile.

[ASSUMED] The zero-range summon hits its own tile for Arts damage.

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

## Chinese and English battle voices

The plugin uses the [Chinese](https://honkai-star-rail.fandom.com/wiki/Evernight/Voice-Overs/Chinese) and [English](https://honkai-star-rail.fandom.com/wiki/Evernight/Voice-Overs) voice-over indexes. The lines chosen by the club are: Battle Begins: Weakness Break for selection, Treasure Opening 02 for deployment, Turn Begins 02 for battle start, Battle Begins: Danger Alert for first enemy contact, Assist Skill: Trailblaze Companions and Basic ATK 01 for random basic attacks, Enemy Target Found / Ultimate: Activate / Ultimate: Unleash for random skill casts, Talent 01 for settlement, and Downed 02 when defeated. The Assist Skill entry on the wiki points to the March 7th Assist Skill 01 audio file in both languages; the plugin uses that referenced file. These lines are adapted to this prototype's events rather than claiming to match their original HSR triggers.

Choose **Chinese** or **English** in the game's voice settings. The corresponding `audio.voice` or `audio.voiceEn` bank is selected automatically. Other languages fall back to Chinese for this character. Basic-attack speech uses the voice channel's ten-second per-unit cooldown. The downed line uses the language-aware `die` voice slot, which this fork adds to the battle audio manager. Reapply the plugin in a room that had it enabled before the audio update.

Legacy test effects use SFX volume independently of speech. Regenerate them with `node local-art/evernight-spine-3.8/build-sfx.mjs <path-to-ffmpeg>`. The Git-ignored `voice/cn/`, `voice/en/`, and `assets/audio/evernight/` files are included in the media ZIP. To fetch the voices again from the wiki's file API, run `./local-art/evernight-spine-3.8/download-voices.ps1` in PowerShell, then repack the plugin and media ZIP.

## Verification

From the repository root, run `node tools/plugin.mjs check hsr-evernight-test --strict`, `node --test test/plugins/evernight.test.js`, and `node tools/plugin.mjs pack hsr-evernight-test`.
