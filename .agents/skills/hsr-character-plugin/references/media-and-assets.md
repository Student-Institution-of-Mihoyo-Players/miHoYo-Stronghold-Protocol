# HSR Character Media, Art, Spine, Voices & Packaging

Detailed asset runbook for [SKILL.md](../SKILL.md). Follows
[docs/PLUGINS.md#plugin-asset-locations](../../../../docs/PLUGINS.md#plugin-asset-locations) and
[docs/PLUGIN-GUIDE.md#currency-protocol-character-art](../../../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art).

## 1. Directory Layout Inside `plugins/<id>/`

All runtime media stays **inside** `plugins/<id>/` and **Git-ignored**:

| Media Type                      | Plugin-Relative Path        | Manifest Container                                                          |
| ------------------------------- | --------------------------- | --------------------------------------------------------------------------- |
| Avatar, portrait, illust, icon  | `assets/art/<character>/`   | `assets.chars.<charId>.{avatar,portrait,illust}`, `assets.skills.<skillId>` |
| Spine `.skel`, `.atlas`, `.png` | `assets/spine/<character>/` | `assets.chars.<charId>.spine.front` / `assets.tokens.<tokenId>.spine`       |
| Flipbook / custom VFX           | `fx/`                       | `assets.fx.flipbooks.<key>`                                                 |
| Voice lines (CN / EN / KR / JP) | `voice/{cn,en,kr,jp}/`      | `assets.audio.{voice,voiceEn,voiceKr,voiceJp}.<charId>`                     |

Keep raw downloaded source archives and intermediate conversion files out of `plugins/<id>/` (use
`.cache/plugin-authoring/<id>/`, which is Git-ignored).

## 2. Official Splash Art & 3-Image Cropping

The picture standard for all HSR characters (source set, size and framing of `avatar`, `portrait`, `illust` and the
skill icon) is in
[docs/PLUGIN-GUIDE.md](../../../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art). Build the pictures with
`local-art/hsr-media-tools/build-art.py`. The rules below add detail and never replace that standard.

### Source Policy

- Check the supplied files and existing plugin slots first. Use the character's
  [BWIKI](https://wiki.biligame.com/sr/) entry as a reference for the correct form and costume.
  Verify the source and scope of permitted use before importing art or audio. Public availability or a
  Git ignore rule alone does not establish permission. Use supplied source material or permitted originals.
- For official art slots use the matching supplied splash image. Inspect transparency and subject bounds
  before cropping. Never fill an empty slot with AI-generated art, a chibi sprite or another form.
- Track the source, target and status per slot. Preserve existing valid files during a partial update.
  An unfilled slot stays undeclared. Avoid dangling paths, silent language substitutions or invented URLs.

### Exact Framing Rules (Learned from In-Game CSS Containers)

| Manifest Field | Target Size                            | Ratio   | In-Game Container Behavior                                              | Cropping Rules                                                                                                                                                                                                                                     |
| -------------- | -------------------------------------- | ------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `avatar`       | `256×256`                              | `1:1`   | Loadout & small icons                                                   | The whole `cw_char_thumbnail` picture, resized                                                                                                                                                                                                     |
| `portrait`     | `360×720`                              | `1:2`   | Shop card (`aspect-ratio: 1 / 2; object-fit: cover`)                    | From `hsr_avatar`: vertical head-and-shoulders crop with head in the upper third; **never** supply a square headshot                                                                                                                               |
| `illust`       | `700×1200` (or centered vertical crop) | ~`7:12` | Room card (`object-fit: cover; object-position: 50% 12%`) & Detail card | From `hsr_splash_art`. **Center the horizontal crop on the character's body/face.** If the character sits off-center in the `2048×2048` canvas (e.g., Hysilens on the left), a blind full-canvas resize pushes the character out of the room card! |

Always visually inspect all three output PNGs (and verify Shop Card + Room Card + Detail Card in Chrome whenever
possible).

## 3. Spine Models & Reproducible Build Scripts

### When Local Spine Sources Are Provided

1. Check paths supplied by the user (or common download folders they reference).
2. Keep a reproducible authoring script under `local-art/<character>-spine-3.8/build-media.py` (following
   `local-art/aglaea-spine-3.8/build-media.py` or `local-art/hysilens-spine-3.8/build-media.py`). Keep generated
   binaries (`.skel`, `.atlas`, `.png`) out of Git (`test/plugin-media-guard.test.js` rejects them even in `local-art/`).
3. Required combat clips and skeleton checks:
   - Export binary Spine 3.8 `.skel` using `local-art/anaxa-spine-3.8/export-skeleton.mjs` (Spine 4.1 binary skeletons
     are also supported where applicable).
   - Ensure required animations exist and match what `build-media.py` produces: `Idle`, `Start`, `Attack`,
     `Skill_1_Begin`, `Skill_1_Loop`, `Die`, plus the `OnAttack` event on attack hit frames.
   - Verify `.skel`, `.atlas`, and every texture page listed in `textures` sit together in `assets/spine/<character>/`.
   - **Never** hand-write `animations`, `events`, `hits`, `bounds`, or `anims` in `plugin.json` or `plugin.lock.json` —
     `node tools/plugin.mjs pack <id>` extracts them automatically.

### When No Spine Source Exists

- Request the character's Spine files during intake if questions are allowed. Otherwise report the gap.
- Only if the user approves prototyping without Spine, borrow a fitting official model via `{ "ref": "<charId>" }` in
  `plugin.json` and document it as `[ASSUMED]`.

### Summons & Custom FX

- Independent summons/tokens that have their own Spine model register under `assets.tokens.<tokenId>` or a separate
  `assets.chars.<summonCharId>` entry (see `hsr-aglaea` and `hsr-hyacine`).
- Custom flipbook VFX PNGs go under `fx/<name>.png` (non-interlaced 8-bit RGB/RGBA, `<= 2048px`, `1–256` frames,
  `0.1–60 fps`), declared under `assets.fx.flipbooks.<key>`.

## 4. Four-Language Voices (Default Policy)

Check all four banks. Use the **Honkai: Star Rail Fandom Wiki** indexes to identify the correct lines and language. Import only permitted source files and confirm the audio plays in the target slot.

- Voice-over pages:
  - English (`voiceEn`): `https://honkai-star-rail.fandom.com/wiki/<Character>/Voice-Overs`
  - Chinese (`voice`): `https://honkai-star-rail.fandom.com/wiki/<Character>/Voice-Overs/Chinese`
  - Japanese (`voiceJp`): `https://honkai-star-rail.fandom.com/wiki/<Character>/Voice-Overs/Japanese`
  - Korean (`voiceKr`): `https://honkai-star-rail.fandom.com/wiki/<Character>/Voice-Overs/Korean`
- File pages & category: `https://honkai-star-rail.fandom.com/wiki/Category:<Character>_Voice-Overs` and
  `https://honkai-star-rail.fandom.com/wiki/File:VO_<LANG>_<Character>_<Line>.ogg` (`<LANG>` is `ZH`, `EN`, `JA`, or
  `KO`). When accessible, direct audio URLs can be resolved via Fandom's MediaWiki API
  (`https://honkai-star-rail.fandom.com/api.php?action=query&titles=File:...&prop=imageinfo&iiprop=url|size|mime&format=json`,
  as in `local-art/evernight-spine-3.8/download-voices.ps1`).

### Shared playback rules for HSR characters

Use `hsr-evernight-test` as the default voice template. Configure existing slots in the plugin manifest. Keep character-specific playback logic out of the client and simulation.

- Shop card, bench and field selection share `select`. Put purchase-themed lines there. Successful purchases and promotions have no extra character cue. Reserve unused lines outside the active bank.
- Use the existing battle scheduler for `start`, `place`, `faceEnemy`, `die` and settlement. Victory lines belong in `resultThree` and `resultFour`.
- Each hostile basic attack outside an active skill requests `attack`. Skill activation requests `skill1` for the first skill. Do not add a probability roll or trigger on splash, damage ticks or individual targets. Supply arrays for uniform random selection.
- The audio engine owns playback limits. Currently attack and skill have separate 10-second cooldowns per unit, priorities 50 and 70 respectively, and a shared 1.2-second battle voice gap. Requests may be suppressed or preempted. Verify against `public/js/audio.js` when these rules change.

- Manifest containers: `assets.audio.voice` (CN), `voiceEn` (EN), `voiceKr` (KR), `voiceJp` (JP) under `<charId>`.
- Core slots to fill (each accepts a single path or an array of `.ogg` / `.mp3` paths):
  - `select` (shop card, bench or field selection)
  - `place` (added to team / deploy)
  - `start` (battle start)
  - `faceEnemy` (danger / strong enemy warning)
  - `attack` (basic attack / light hit)
  - `skill1` (skill / ultimate activation)
  - `die` (downed / defeated)
  - `resultThree` & `resultFour` (battle victory)
- Ensure `data/operator.json` binds `"art": { "assets": { "voice": "<charId>" } }`.
- Optional: track a readable `voice-catalog.json` inside `plugins/<id>/` (like `hsr-cipher` / `hsr-hyacine`) and include
  it in `tools/package.mjs` and `test/plugin-package.test.js` if added.

### Unavailable sources and completion report

- Stop at access restrictions, CAPTCHA, Cloudflare or HTTP 403. Never attempt bypasses. Group verified source links
  by language and slot with the intended plugin-relative target path. If only an index is accessible, label it
  as an index. Distinguish an unavailable source from a missing user file. Do not guess direct URLs.
- Check the manifest and lock with [check-plugin-impact.mjs](../scripts/check-plugin-impact.mjs). It lists
  absent locked files, declared image slots and missing core voice slots for compact operators. Check any custom
  keys, referenced assets, summon rig, animation cues, flipbooks and audio playback separately.
- Report avatar, portrait, illustration, rig, required clips, FX, each voice language and any separate companion.
  Use **verified**, **partial** (list gaps), **temporary** (state substitution), **missing**, **unverified** or
  **not applicable**. A declared path proves neither the crop nor playback. Distinguish an intentional optional
  omission from a failed release requirement. Resume from the affected slots when new files arrive.

## 5. Locking, Packaging & Round-Trip Verification

Complete all README, catalog, manifest, localization and formatting edits before packing. Repeat the sequence after any locked input changes. For data-only plugins skip media ZIP steps.

1. **Refresh lockfile** (never edit `plugin.lock.json` by hand):
   ```bash
   node tools/plugin.mjs pack <id>
   ```
   Note: `node tools/plugin.mjs pack <id> --zip` writes a standalone third-party ZIP to `plugins/_dist/<id>-<ver>.zip`;
   for first-party release distribution, always package the separate media ZIP below.
2. **Package the separate first-party media ZIP**:
   ```bash
   npm run package:plugin-assets -- <id>
   ```
   Output path: `.cache/plugin-assets/<id>-<version>-assets.zip` (contains `assets/`, `fx/`, `voice/` directly at archive
   root with no wrapper directory, verified against `plugin.lock.json`).
3. **Verify hash-checked installation round-trip**:
   ```bash
   npm run setup -- --no-assets --no-local --no-scenes --plugin-assets .cache/plugin-assets/<id>-<version>-assets.zip
   node tools/plugin.mjs check <id> --strict
   ```
4. **Confirm zero tracked media**:
   ```bash
   node --test test/plugin-media-guard.test.js
   ```
5. In the final reply, always tell the user the exact path of `.cache/plugin-assets/<id>-<version>-assets.zip` so they
   know where to grab it for release upload or local sharing.
