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

### Source Policy

- Download the character's official splash art PNG directly from Honkai: Star Rail BWIKI:
  `https://wiki.biligame.com/sr/<角色名>` (typically a `2048×2048` transparent RGBA PNG).
- **Never** use AI image generation or chibi/Q-version placeholders for official art slots.
- **Never** tell the user you are "generating official art" — explicitly describe the step as downloading official BWIKI
  splash art and cropping/resizing it for game containers.
- Publicly available BWIKI splash art and Fandom Wiki voice clips stored in Git-ignored plugin folders and distributed
  via `-assets.zip` comply with repository policy (which prohibits committing game media to Git or bundling copyrighted
  official Arknights extracted files).

### Exact Framing Rules (Learned from In-Game CSS Containers)

| Manifest Field | Target Size                            | Ratio   | In-Game Container Behavior                                              | Cropping Rules                                                                                                                                                                                                              |
| -------------- | -------------------------------------- | ------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `avatar`       | `256×256`                              | `1:1`   | Loadout & small icons                                                   | Tight square crop on face & headwear; readable at small sizes                                                                                                                                                               |
| `portrait`     | `360×720`                              | `1:2`   | Shop card (`aspect-ratio: 1 / 2; object-fit: cover`)                    | Vertical head-and-shoulders / upper-body crop with head in the upper third; **never** supply a square headshot                                                                                                              |
| `illust`       | `700×1200` (or centered vertical crop) | ~`7:12` | Room card (`object-fit: cover; object-position: 50% 12%`) & Detail card | **Center the horizontal crop on the character's body/face.** If the character sits off-center in the `2048×2048` canvas (e.g., Hysilens on the left), a blind full-canvas resize pushes the character out of the room card! |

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

- Ask the user for the character's Spine files before substituting anything.
- Only if the user approves prototyping without Spine, borrow a fitting official model via `{ "ref": "<charId>" }` in
  `plugin.json` and document it as `[ASSUMED]`.

### Summons & Custom FX

- Independent summons/tokens that have their own Spine model register under `assets.tokens.<tokenId>` or a separate
  `assets.chars.<summonCharId>` entry (see `hsr-aglaea` and `hsr-hyacine`).
- Custom flipbook VFX PNGs go under `fx/<name>.png` (non-interlaced 8-bit RGB/RGBA, `<= 2048px`, `1–256` frames,
  `0.1–60 fps`), declared under `assets.fx.flipbooks.<key>`.

## 4. Four-Language Voices (Default Policy)

By default, search for and populate all four voice banks from the **Honkai: Star Rail Fandom Wiki**:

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
- Manifest containers: `assets.audio.voice` (CN), `voiceEn` (EN), `voiceKr` (KR), `voiceJp` (JP) under `<charId>`.
- Core slots to fill (each accepts a single path or an array of `.ogg` / `.mp3` paths):
  - `select` (turn start / standby)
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

### Anti-Bot / Cloudflare Fallback (Manual User Download)

- **Never** attempt to solve or bypass CAPTCHAs, Cloudflare challenges, or anti-bot protections.
- If automated fetching from Fandom is blocked by anti-bot software (HTTP 403, challenge page, or refused media fetch),
  stop scraping and compile a clean, actionable download list for the user:
  1. Group links by language (`CN` / `EN` / `KR` / `JP`) and combat slot (`select`, `place`, `start`, `faceEnemy`,
     `attack`, `skill1`, `die`, `resultThree`/`resultFour`).
  2. Provide each exact Fandom `File:VO_<LANG>_<Character>_<Line>.ogg` page URL (and the direct audio download URL if
     already resolved), alongside the expected local filename / target folder under `plugins/<id>/voice/{cn,en,kr,jp}/`
     (or a local installer script command accepting the user's downloaded folder).
  3. Ask the user to download the files manually in their browser; once they confirm the local directory, map the files
     in `plugin.json`, re-run `node tools/plugin.mjs pack <id>`, and rebuild `-assets.zip`.

## 5. Locking, Packaging & Round-Trip Verification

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
