# 星穹铁道 · 那刻夏

Standalone character development plugin. It depends on the shared `currency-protocol` plugin and declares support for the five game versions currently registered in `shared/versions.js`.

## Prototype record

- Tier 1 Sniper, block count 1; belongs to Beast Garden (奇兽花园) and Combo (连击).
- Stats, cost, range, attack interval and the basic attack skill values are placeholders. The record temporarily references the official fastshot kit; replace it when the multi-hit design is specified.
- The record field `skills` carries a placeholder description; it does not implement multiple hit events.

## Art and Spine

The battle sprite uses the supplied seated anniversary rig. `Attack` raises an original pistol, flashes at the `OnAttack` frame (frame 6 at 30 fps), kicks the shoulder, elbow and wrist upward, and settles back to the seated pose. The original idle and emotes are retained.

The build crops the supplied square illustration into three assets. `avatar.png` is the square head icon for operator loadout. `shop-portrait.png` is a head and shoulders crop for the shop. `illustration.png` keeps the full figure centered for character details and the room card.

To rebuild the local media, run this from a source checkout with PowerShell:

```powershell
& ./local-art/anaxa-spine-3.8/build-media.ps1 -Source '<1405_那刻夏 folder>' -Illustration '<supplied PNG>'
node tools/plugin.mjs pack hsr-anaxa-test
```

The build reads the original through its supplied 3.8 JSON conversion and writes the editable attack rig to `.cache/anaxa-work/anaxa.json`. The binary, atlas pages and illustration live under this plugin's Git-ignored `assets/`.

The full and lite game releases include the plugin definition. Install the separate `hsr-anaxa-test-1.0.2-assets.zip` with SHA-256 verification from the project root using `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>` (or pass a directory containing multiple `*-assets.zip` files). Package the media ZIP with `npm run package:plugin-assets -- hsr-anaxa-test`.

Run `node tools/plugin.mjs check hsr-anaxa-test --strict`, `node tools/plugin.mjs pack hsr-anaxa-test` and `node tools/plugin.mjs test hsr-anaxa-test` while iterating. See `docs/PLUGINS.md` and `docs/PLUGIN-GUIDE.md`.

Chinese battle voices use `voice/select.ogg` (Turn Begins 01), `voice/place.ogg` (Return to Battle 01), `voice/attack-01.ogg` and `voice/attack-02.ogg` (Basic ATK 01–02), `voice/skill-01.ogg` and `voice/skill-02.ogg` (Skill 01–02), and `assets/audio/downed.mp3` (`die`). [Fandom Chinese voice-overs](https://honkai-star-rail.fandom.com/wiki/Anaxa/Voice-Overs/Chinese) · [BWIKI voice source](https://wiki.biligame.com/sr/那刻夏/语音)
