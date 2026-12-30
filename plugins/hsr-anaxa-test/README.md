# 星穹铁道 · 那刻夏

Standalone character development plugin. It depends on the shared `currency-protocol` plugin and declares support for the five game versions currently registered in `shared/versions.js`.

## Combat

[Design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#c-ci007fb476b). Tier 1 ranged physical attacker with one block. Basic ATKs recover 1 of 6 SP. The instant skill fires once and bounces three times with a 4s cooldown. Each bounce adds 5% of base skill damage, retained through Combo repeats until the next basic attack. Both forms use the same kit.

[ASSUMED] Prefer a different in-range enemy in query order and repeat on a lone survivor. Roll Palsy once per allied cast for the whole area. Each acquisition grants one more layer to Beast Garden and Combo, starting at one and capped at four per acquisition (eight for elite).

## Art and Spine

The battle sprite uses the supplied seated anniversary rig. `Attack` raises the supplied design adapted as a chibi pistol, flashes at the `OnAttack` frame (frame 6 at 30 fps), kicks the shoulder, elbow and wrist upward, and settles back to the seated pose. Skill_1 uses the same hand anchor and a 13-frame wind-up, a contracting emerald ring and a three-frame flash. The wind-up is visual only and does not delay instant skill damage. The original idle and emotes are retained.

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. The media build below still writes older crops from its own illustration, so run the art script last.

To rebuild the local media, run this from a source checkout with PowerShell:

```powershell
& ./local-art/anaxa-spine-3.8/build-media.ps1 -Source '<1405_那刻夏 folder>' -Illustration '<supplied PNG>' -Pistol '<transparent side-view PNG>' -SkillIcon '<SkillIcon_1405_BP.png>'
node tools/plugin.mjs pack hsr-anaxa-test
```

The build reads the original through its supplied 3.8 JSON conversion and writes the editable attack rig to `.cache/anaxa-work/anaxa.json`. The binary, atlas pages and illustration live under this plugin's Git-ignored `assets/`.

The full and lite game releases include the plugin definition. Install the separate `hsr-anaxa-test-1.1.2-assets.zip` with SHA-256 verification from the project root using `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>` (or pass a directory containing multiple `*-assets.zip` files). Package the media ZIP with `npm run package:plugin-assets -- hsr-anaxa-test`.

Run `node tools/plugin.mjs check hsr-anaxa-test --strict`, `node tools/plugin.mjs pack hsr-anaxa-test` and `node tools/plugin.mjs test hsr-anaxa-test` while iterating. See `docs/PLUGINS.md` and `docs/PLUGIN-GUIDE.md`.

Chinese battle voices use `voice/select.ogg` (Turn Begins 01), `voice/place.ogg` (Return to Battle 01), `voice/attack-01.ogg` and `voice/attack-02.ogg` (Basic ATK 01–02), `voice/skill-01.ogg` and `voice/skill-02.ogg` (Skill 01–02), and `assets/audio/downed.mp3` (`die`). [Fandom Chinese voice-overs](https://honkai-star-rail.fandom.com/wiki/Anaxa/Voice-Overs/Chinese) · [BWIKI voice source](https://wiki.biligame.com/sr/那刻夏/语音)
