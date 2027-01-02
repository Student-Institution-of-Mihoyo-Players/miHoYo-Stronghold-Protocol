# HSR Character Media, Art, Spine, Voices & Packaging

Detailed asset runbook for [SKILL.md](../SKILL.md). Follows
[docs/PLUGINS.md#plugin-asset-locations](../../../../docs/PLUGINS.md#plugin-asset-locations) and
[docs/PLUGIN-GUIDE.md#currency-protocol-character-art](../../../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art).

## 1. Where Media Lives: Assets Repo vs Game Repo

First-party plugin media uses a **two-repository split** — never store canonical media only in this game repository:

| Repository / Path                                                                 | Role                                                                                                                                                   | Git status                 |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| `../miHoYo-Stronghold-Protocol-assets/assets/<id>/{assets,fx,voice}/`             | **Canonical locked runtime media** packaged into the V5 bundle                                                                                         | Tracked in assets repo     |
| `../miHoYo-Stronghold-Protocol-assets/archive/<id>/`                              | **Canonical retired / spare media** (e.g. superseded `currency-roster-test` placeholder slots); never packaged into `dist/`                            | Tracked in assets repo     |
| `../miHoYo-Stronghold-Protocol-assets/manifests/`                                 | Master index (`manifest.json`) and per-plugin file/hash manifests (`plugins/<id>.json`)                                                                | Tracked in assets repo     |
| `../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip` | Deterministic V5 single-ZIP bundle built by `npm run build`                                                                                            | Git-ignored in assets repo |
| `plugins/<id>/{assets,fx,voice}/` (this repo)                                     | **Local runtime working / install copy only** (used by `node tools/plugin.mjs pack <id>` and local Chrome/server QA; installed from the assets bundle) | Git-ignored in game repo   |

Inside each plugin's runtime tree (`assets/<id>/` in the assets repo and `plugins/<id>/` locally):

| Media Type                      | Plugin-Relative Path        | Manifest Container                                                          |
| ------------------------------- | --------------------------- | --------------------------------------------------------------------------- |
| Avatar, portrait, illust, icon  | `assets/art/<character>/`   | `assets.chars.<charId>.{avatar,portrait,illust}`, `assets.skills.<skillId>` |
| Spine `.skel`, `.atlas`, `.png` | `assets/spine/<character>/` | `assets.chars.<charId>.spine.front` / `assets.tokens.<tokenId>.spine`       |
| Flipbook / custom VFX           | `fx/`                       | `assets.fx.flipbooks.<key>`                                                 |
| Voice lines (CN / EN / KR / JP) | `voice/{cn,en,kr,jp}/`      | `assets.audio.{voice,voiceEn,voiceKr,voiceJp}.<charId>`                     |

Keep raw downloaded source archives and intermediate conversion files out of `plugins/<id>/` (use
`.cache/plugin-authoring/<id>/`, which is Git-ignored) and do not leave permanent retired-asset backups in `.work/` or
treat `.cache/plugin-assets/` as the canonical home for first-party media.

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

## 5. Locking, Migrating to the Assets Repo & Round-Trip Verification

Complete all README, catalog, manifest, localization and formatting edits before packing. Repeat the sequence after any
locked input changes. For data-only plugins skip media steps.

1. **Refresh lockfile in the game repo** (never edit `plugin.lock.json` by hand):
   ```bash
   node tools/plugin.mjs pack <id>
   ```
   (For `currency-protocol`, also run `node tools/assets/currency-protocol.mjs --refresh-release-lock`.)
   Note: `node tools/plugin.mjs pack <id> --zip` writes a standalone third-party ZIP to `plugins/_dist/<id>-<ver>.zip`;
   for first-party plugins, always store runtime media in the sibling assets repository below.
2. **Store and verify canonical media in `../miHoYo-Stronghold-Protocol-assets`** (on a new branch off `origin/main`,
   following the author branch naming convention):
   - Copy each changed/new plugin's locked runtime files (`assets/`, `fx/`, `voice/`) into
     `../miHoYo-Stronghold-Protocol-assets/assets/<id>/`, verifying 100% byte-size and SHA-256 parity with
     `plugins/<id>/plugin.lock.json` (or dedicated release lock under `tools/assets/*-release.json`).
   - When retiring placeholder slots from `currency-roster-test` (or replacing superseded files), **move** those files
     from `assets/<id>/` to `archive/<id>/` at 100% byte identity instead of deleting them or storing backups inside
     `.work/` in the game repo.
   - Preserve all unrelated plugins and existing `archive/` files intact. Do **not** blindly run `npm run migrate`
     when unrelated plugins' local media are absent from the game checkout or when `archive/` holds files not present
     in the game checkout.
   - Update `manifests/plugins/<id>.json` for each added/updated plugin (matching `version`, English `name`, `class`,
     `formal`, `archive`, and `mediaDigest`), then build and verify the V5 single-ZIP bundle:
     ```bash
     cd ../miHoYo-Stronghold-Protocol-assets
     npm run build -- --bump=none
     npm run build                  # must report 0 writes on repeat run
     npm run check -- --require-dist
     npm run report
     npm test
     ```
     Output bundle path: `../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip`.
3. **Verify clean hash-checked installation round-trip into `miHoYo-Stronghold-Protocol`**:
   Remove temporary local authoring backups (`.work/` backups, stale `.cache/plugin-assets/*.zip`) and verify installation
   straight from the built V5 bundle:
   ```bash
   npm run setup -- --no-assets --no-local --no-scenes --plugin-assets ../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip
   node tools/plugin.mjs check <id> --strict
   npm run assets:pull -- --local --dry-run
   ```
4. **Confirm zero tracked media in the game repo**:
   ```bash
   node --test test/plugin-media-guard.test.js
   ```
5. **Paired PR workflow & root `assets.lock.json`**:
   - When opening PRs for first-party media changes, open **two cross-linked PRs**: one in
     `Student-Institution-of-Mihoyo-Players/miHoYo-Stronghold-Protocol-assets` and one in
     `Student-Institution-of-Mihoyo-Players/miHoYo-Stronghold-Protocol`.
   - Keep root `assets.lock.json` pinned to `main` until the assets PR is merged; once merged, sync the game branch
     with `npm run assets:pull -- --local` (or `--tag <tag>`) and verify with `npm run assets:check`.
   - In the final reply, report the assets repo branch, the built bundle path
     (`../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip`), byte size, and SHA-256.
   - `npm run package:plugin-assets -- <id>` (`.cache/plugin-assets/<id>-<version>-assets.zip`) remains available only
     as a legacy single-plugin packager when the sibling assets repo is unavailable — never as a substitute for storing
     first-party media in `../miHoYo-Stronghold-Protocol-assets`.
