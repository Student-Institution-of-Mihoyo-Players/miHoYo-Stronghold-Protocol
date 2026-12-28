# Plugin Beginner Guide: From Portraits to Gameplay Plugins

> Note: Custom FX JSON configuration (`0.3.1+`) is covered at the end under [Adding Effects to Plugin Operators](#adding-effects-to-plugin-operators-031).

This guide is written for **non-programmers and players who prefer avoiding the command line**: using the built-in **Plugin Studio** in your browser, you can replace an operator's portrait with custom art, preview side-by-side against the original, and zip it for friends in minutes. Later sections cover custom operators, declarative DSL abilities, trial battles, scripts, installation, and bulk removal, alongside CLI equivalents. Full format specifications live in [PLUGINS.md](PLUGINS.md); if working with an AI assistant, have it read `plugins/AGENTS.md` first.

> Cosmetic plugins change only visuals and audio (avatars, portraits, Spine models, icons, voices, SFX, music) and **never alter stats or gameplay** — cosmetic-only rooms remain official vanilla matches.
> **Never bundle copyrighted official game assets** into shared plugins — use your own artwork/audio or safe `{ ref }` asset borrowing (see below).

## Requirements

- A running game server (`npm start` from source, or a release bundle launcher script).
- Any modern browser (Chrome, Edge, Firefox, Safari).
- Custom artwork: recommended PNG or WebP (~`1024×1024` centered upper-body for portraits; `180×180` for avatars).

Plugins live in `plugins/<id>/`, where the folder name acts as the plugin's **ID**.

Plugin Studio saves uploaded media inside that folder. When adding files by hand, use `assets/art/<character>/` for
images, `assets/spine/<character>/` for Spine files, `fx/` for effects, and `voice/` for voice clips. Use paths relative
to the plugin folder in `plugin.json`. See [plugin asset locations](PLUGINS.md#plugin-asset-locations) for the
standalone ZIP workflow and the separate release ZIP used by first-party plugins.

## Method 1: Using Plugin Studio (No Coding)

### Themes & Notices (Manifest Fields)

Cosmetic plugins may declare `"permissions": ["theme"]` and `"theme": { "vars": { "--text-hi": "#f4faf7", "--t-fast": "0s" } }` using valid color, duration (`0–2000ms` / `0–2s`), and easing tokens from `shared/plugins/theme.js` (no URLs, `var()`, quotes, or raw CSS; `[ASSUMED]` max 400 UTF-16 code units per raw value).

Any plugin class can declare `"notices": [{ "id": "welcome", "title": "Welcome", "body": "Line 1\nLine 2", "date": "2026-10-17", "i18n": { "en": { ... } } }]` with no extra permission. Server-loaded plugin notices appear on the Title/Lobby screen cleanly as plain text (max 20 per plugin, 80-char title, 2,000-char body, 100 entries / 48 KiB catalog total; `[ASSUMED]` stripped cleanly from `cs` / `vs` identity hashing).

### 1. Open Plugin Studio

At startup, the server console prints a **`Studio:`** URL (`http://localhost:3000/studio/#key=…`). Open it in your browser — `#key=` carries the **Studio Key** (saved automatically in browser storage and persisted on the host at `plugins/.studio-key`; delete that file and restart to rotate keys). Friends on the same LAN replace `localhost` with your `LAN:` IP; if Studio displays "Read-only", paste the `#key=` string into the prompt.

Studio is **restricted to localhost and LAN**: public visitors see 404. If exposing via TCP reverse tunnels (`frp`, `ssh -R`, `ngrok tcp`), inbound traffic appears local, so disable Studio via `SP_STUDIO=off` if undesired.

### 2. Create a Plugin & Pick a Template

Click **New Plugin** -> pick **Avatar / Portrait / Icon** (or Spine Model, Operator Voices, Music / SFX, or gameplay/UI templates below).

### 3. Pick Target by Official Name

Search by the operator's name (e.g. `Texas`) without needing to memorize internal IDs like `char_102_texas`. Enemies, summons, items, Alliances, Strategies, and UI images support the same picker.

### 4. Name & Create

Confirm the display name and auto-generated lowercase **plugin ID** (`2–32` chars `[a-z0-9-]`), fill author/license optionally, and click **Create Plugin** to scaffold `plugins/<id>/plugin.json`.

### 5. Drag Art into Slots & Preview Live

Drop portraits/avatars onto the left slots (`avatar`, `eliteAvatar`, `portrait`, `elitePortrait`) and compare side-by-side in the live right-hand Shop Card & Detail Card previews (Spine templates include live battlefield animation previews across Idle, Move, Attack, S1–S3, Stun, Die, and Deploy, front/back).

Or click **Borrow Existing Asset** (`{ ref }`, copying no copyrighted files) or **Restore Original** cleanly.

### 6. Validation & One-Click Fixes

Invalid slots display plain-language explanations with **One-Click Fix** buttons (e.g. adding permissions, fixing version, packing models). Ready plugins show `Loaded: available in-game`.

### 7. Metadata

Fill in **Info**: name, description, version (`1.0.1`, etc.), author, **license** (e.g. `CC-BY-4.0`), **asset credits**, homepage, and **scope** (`room` / `personal` / both).

### 8. Pack & Download

Click **Pack & Download** to generate `plugin.lock.json` (hashes + Spine clip metadata), validate strictly, and download `<id>-<version>.zip`.

### 9. Enable in Game

- **Room Host**: click **Vanilla / Plugins ×N** at top of Room -> enable for all players.
- **Personal**: open **Settings -> Cosmetic Plugins** -> toggle for your own browser only.
- **Hot Reload**: editing files while Studio is open refreshes automatically within seconds (single-player / host-browser cosmetic rooms auto-reapply; gameplay rooms notify the host).

## Method 2: Using the CLI

```bash
node tools/plugin.mjs new art my-texas --target Texas --name "My Texas" --author YourName
# Add asset paths under "assets" in plugins/my-texas/plugin.json:
#   "assets": { "chars": { "char_102_texas": { "portrait": "art/char_102_texas/portrait.png" } } }
node tools/plugin.mjs check my-texas
node tools/plugin.mjs pack my-texas --zip
```

Adding `"$schema": "../../schemas/plugin.schema.json"` enables IDE autocomplete/linting. Checking all plugins together detects cross-plugin duplicates, multiple overlays on the same language (alphabetical first wins), and shared UI slot tabs (`PLUGIN_UI_SLOT_SHARED`). UI plugin HTML pages must include `color-scheme: dark` on `html` so sandboxed iframes don't render opaque white backgrounds.

## Tips for Other Templates

- **Spine Models**: export binary `.skel` from Spine 3.8 alongside `.atlas` and `.png` sheets together cleanly; clips auto-detect on `pack`.
- **Voices & BGM/SFX**: per-line slots (with loop + optional intro markers on music) plus inline ▶ A/B comparisons.
- Use **Add Replacement Content** to combine multiple targets/slots into one plugin cleanly.

## 0.3.1 Cosmetic Forms

The **theme**, **notices**, **fx**, and **skins** forms validate strictly against the shared registry reader. Skin/FX PNG uploads undergo full signature/chunk/CRC/interlace validation (`<= 256 MiB` decompressed `[ASSUMED]`; FX flipbooks require non-interlaced 8-bit RGB/RGBA `<= 2048px`), staged atomically inside `.sp-studio-*` staging folders (`[ASSUMED]`) before committing.

- **`theme`**: live hex/color/timing/easing token editor with Studio preview (`[ASSUMED]`, max 64 vars, no URLs).
- **`notices`**: add/edit up to 20 multilingual plain-text notices cleanly.
- **`fx` (Operator Effects)**: borrow official local VFX (`public/assets/local/fx/index.json`) per skill slot, upload PNG flipbook sprite sheets (`1–256` frames, `0.1–60 fps`), and test in Trial 2D/3D previews.
- **`skins` (Operator Skins)**: upload alternate avatars, portraits, and front/back Spines per skin key (`1–64` chars, `[ASSUMED]` UTF-8 hex directories). See [SKINS.md](SKINS.md).

## Sharing & Installing

Share `<id>-<version>.zip` for server owners to unzip directly into `plugins/` (no server restart needed). Always verify you hold rights to distribute every included asset.

## Creating a New Operator

1. In `/studio/`, click **New Plugin -> New Operator** and pick an official reference operator (e.g. `Texas`).
2. Wizard assigns `char_x_…`, `_a` normal, and `_b` elite records automatically.
3. Edit stats/professions/shop tiers across Normal and Elite forms.
4. Pick skill backend: **Borrow Official Kit**, **JSON SkillSpec**, or **DSL Skill / Talent**.
5. Pick safe visual `{ ref }` sources under Borrow Existing Assets.
6. Save, verify via **Trial Battle**, and pack. CLI equivalent: `node tools/plugin.mjs new operator my-operator --target Texas`.

For new gameplay plugin characters, author an operator-owned **Trait** even if its first effect is simple. If a plugin bond accumulates layers, put each character's way of earning them in that character's trait DSL (for example, `gain` on acquisition), not in the bond effect. Keep the trait's visible text to the trigger and layer grant, in the official style: `<获得时>【奇兽花园】层数+2`. Put the character's combat role and skill characteristics in the info (`!`) line below the trait (`traitBase.desc` for a compact operator); put the full skill explanation in its skill description. The small number below a plugin bond's strip icon is the current layer count, updated as layers change. The separate `members/next threshold` number counts qualifying operators and controls activation. See [operator traits](PLUGIN-DSL.md#10-operator-traits-031-671) and [plugin bond records](PLUGINS.md).

### Currency Protocol character art

Every _Honkai: Star Rail_ character plugin uses the same four pictures from the same four source sets, so all characters look alike in the shop and in details. Put them under `assets/art/<character>/` and map the first three under `assets.chars[<charId>]` and the icon under `assets.skills[<skillId>]`.

| File           | Manifest field | Source set          | Size       | Screen and framing                                                                                                             |
| -------------- | -------------- | ------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `avatar.png`   | `avatar`       | `cw_char_thumbnail` | 256 × 256  | Operator Loadout (干员调配) and small icons. The whole thumbnail, only resized.                                                |
| `portrait.png` | `portrait`     | `hsr_avatar`        | 360 × 720  | Shop card. Full height and 256 of the 376 pixels of width, centered on head and shoulders.                                     |
| `illust.png`   | `illust`       | `hsr_splash_art`    | 700 × 1200 | Character details and room card. A 7:12 crop centered on the character, with the face in the upper third and most of the body. |
| `skill.png`    | skill icon     | `hsr_skill_icons`   | 128 × 128  | The icon the design archive (羁绊角色档案) shows for that skill, unchanged.                                                    |

- Keep the transparent background. Do not add a frame, text or a backdrop.
- Use the character's own form: outfit, path and, for the Trailblazer, the same person as the battle model.
- If a source set has no picture of the form, keep a picture supplied by the character's author and note it in the plugin README. Do not substitute another form or a chibi.
- A summon that is a character of its own (such as 丹恒•腾荒) takes its avatar from `cw_char_thumbnail` too.
- Add the character to `local-art/hsr-media-tools/build-art.py` and run it: `python3 local-art/hsr-media-tools/build-art.py <resources dir> <slug>`. Run it after the character's own media script, because some older ones still write their own crops.
- The pictures stay out of Git. After a change raise the plugin version, repack the lock and rebuild the assets ZIP.

If existing characters only define `portrait`, details and room cards can use it as a fallback. Keep Currency Protocol character media in each character's separate assets ZIP.

## Writing DSL Talents & Prep Effects

1. Create **DSL Skill / Talent** (starts with a +50% ATK Caster + R1 15 Funds prep file, or presets: _Earthspirit_, _Insider_, _Texas_, _Kazemaru_, _Lee_).
2. Add Combat Triggers (`deploy`, etc.), Conditions, and Actions (`add stat`, blackboard expressions, math, targets).
3. Watch live `validateDsl` feedback until passing before saving and running a Trial Battle. See [PLUGIN-DSL.md](PLUGIN-DSL.md).

## Running a Trial Battle

Open **Trial Battle** (`/studio/`) on any plugin (even unsaved drafts): choose **Single Operator vs Training Dummy**, **Vs Enemy Wave**, or **Dual Operator Duel (Target Attack Test)** (plus **Match Experiment** for 0.3.1 bond/item/trait/offers/rules templates), inspect side-by-side DPS/event comparisons against vanilla, and control playback (20s child timeout `[ASSUMED]`, no script execution in browser).

## 0.3.1 Gameplay Templates (Zero Hand-Written JSON)

- **`bond` (New Alliance)**: name, desc, thresholds (`1–16` tiers), count mode (`BOARD` / `BOARD_AND_DECK` / `BOARD_ALL_CHESS`), core toggle, members (`<= 64`), icon slot, prep rules, and member talents.
- **`item` (New Item)**: search official base item, toggle normal/enhanced pairs, tier `1–6`, price `0–1e9`, and validated buff blackboard fields.
- **`trait` (Operator Traits)**: add or override (`"overrides": ["trait:<charId>"]`) Attribute text + translations + `gain` / `deploy` / `elementBurst` / `layers` DSL rules. See [PLUGIN-DSL §10](PLUGIN-DSL.md#10-operator-traits-031-671).
- **`offers` (Interaction Windows)**: configure timed multi-choice modal rounds (`prep` / `battleCheck`, `0–300s`, `1–6` slots, up to `128` card pool). See [PLUGINS §10b](PLUGINS.md#10b-offers--interaction-windows).
- **`rules` (Rule Switches)**: override `shopBias`, `prepLoadout`, `morphPairing`, or `unequip` per room cleanly (`PLUGIN_RULES` / `PLUGIN_RULE_CONFLICT`).

## Center-Lane Guard for Custom Boss Maps

Team Final Assault / Hidden Core mirrors col 10 -> col 10 across paired players; official maps set `buildableType: NONE` along col 10 rows 1–5 (`PLUGIN_BOSS_CENTRE_DEPLOYABLE` warning under `--strict` if custom maps leave center tiles deployable; maintainer decision 2026-10-17).

## Test Console

Open **Test Console** (`/studio/console.html`) from Studio's top bar with the same Studio Key to test deterministic vanilla combat scenarios cleanly in-browser (zero room or stat impact):

1. Pick map, field mode (Standard / Final Assault / Hidden Core / Unite), difficulty, round, and seed.
2. Place normal/elite operators (skills, modules, 2 items, facing), summons, second Unite/Boss sides, and toggle stage devices.
3. Use official round waves or add custom enemy waves/leaders/bounties + manual Alliance stacks/Strategies.
4. Step frames (`1/30s`), step 1s, scrub speed (`0.25×–8×`), toggle official VFX (`Off / Lite / Full`), and inspect live HP/SP/buffs/stats & VFX logs.
5. Export/Import bounded scenario JSON cleanly ([PLUGINS.md#test-console](PLUGINS.md#test-console)).

For full-match multi-phase debugging, enable **Test Rooms** via `SP_TEST_MODE=1` (or `force` on public binds; [DEPLOY.md](DEPLOY.md)).

## Troubleshooting: Symptom -> Cause -> Fix

Auto-generated from the shared error catalogue (`node tools/plugin.mjs errors --write`):

<!-- prettier-ignore-start -->
<!-- plugin-errors:start (generated by node tools/plugin.mjs errors --write) -->
| Symptom | Code | Cause | Fix |
|---|---|---|---|
| The studio refuses the action and says why | `PLUGIN_STUDIO_CHANGED` | The plugin changed in another editor | Reload the plugin before saving your changes. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_TRIAL_BUSY` | The trial bench is busy | Wait for a running trial to finish. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_TRIAL_TIMEOUT` | The trial exceeded its time limit | Shorten the scenario, reduce units or check the plugin effects. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_TRIAL_FAILED` | The trial process could not finish | Check the plugin again; consult the server log if it still fails. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_TRIAL_LIMIT` | The trial replay exceeded its size limit | Shorten the trial or reduce units and effects. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_CONSOLE_SCENARIO` | Invalid test scenario: {path} ({reason}) | Check scenario fields, legal tiles, summon owners and waves; unsupported fields cannot run. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_TRIAL_SCENARIO` | This trial scenario cannot run | Select valid operators, a wave and 1–120 seconds; use the sandbox preview for UI plugins. |
| The room will not switch it on; the panel says why | `PLUGIN_CONSENT` | A player has not consented to trusted plugins | Every seated player must personally accept the risk for this content set. |
| The room will not switch it on; the panel says why | `PLUGIN_TRUST_PUBLIC` | Trusted plugins are refused on a public listening address | Bind to a local address, or explicitly opt into trusted-force after reviewing the risk. |
| The room will not switch it on; the panel says why | `PLUGIN_TRUST_PIN` | The lock is invalid, files changed, or the trusted pin does not match | Repack to verify files; in trusted mode also review and pin the lock SHA-256 in plugins/config.json trusted. |
| The room will not switch it on; the panel says why | `PLUGIN_SCRIPTS_DISABLED` | The server owner has not enabled script plugins | Set SP_PLUGIN_SCRIPTS=sandbox for isolated scripts; native trusted code requires trusted mode, review and a lock pin. |
| The room will not switch it on; the panel says why | `PLUGIN_SCRIPT_CHECK` | The script failed its portability check: {detail} | Import only sp:sdk@1; export synchronous setup(sp) and use deterministic helpers. |
| The room will not switch it on; the panel says why | `PLUGIN_SCRIPT_OVERRIDE` | The plugin did not declare the official kit it replaces | List the official kit id in manifest overrides. |
| The room will not switch it on; the panel says why | `PLUGIN_SCRIPT_CONFLICT` | Two plugins register the same effect | Disable one plugin or use distinct registration ids. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_WORKER_TIMEOUT` | Plugin simulation did not respond | Check plugin loops and reduce simulation work |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_WORKER_FAILED` | Plugin simulation failed | Inspect the log and fix the plugin |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_WORKER_STOPPED` | Plugin simulation stopped | Start a new simulation |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SANDBOX_UNAVAILABLE` | Script sandbox is unavailable | Install dependencies and check the SDK adapter |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SANDBOX_DISABLED` | Script sandbox is disabled | Ask the owner to set SP_PLUGIN_SCRIPTS=sandbox |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SANDBOX_CLASS` | This plugin class cannot enter the sandbox | Pass only script plugins to SES |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SANDBOX_HASH` | Script bytes do not match the content hash | Reapply the plugin and verify the files |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SANDBOX_IMPORT` | Script import is outside the sandbox | Import only sp:sdk@1 and own relative files; avoid cycles |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SANDBOX_SYNTAX` | Script uses unsupported module syntax | Use synchronous setup and static imports; see the script reference |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SANDBOX_LIMIT` | Script source exceeds sandbox limits | Reduce source size and file count |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SANDBOX_MATH` | Script math is outside the deterministic domain | Use finite numbers and integer exponents |
| The room will not switch it on; the panel says why | `PLUGIN_UNKNOWN` | This server has not installed that plugin | Put the plugin folder into the server's plugins/ folder (the folder name is the plugin id); if it is gone, switch it off in the 插件 panel. |
| The room will not switch it on; the panel says why | `PLUGIN_BLOCKED` | That plugin cannot be switched on here: this version does not apply its class, or its scope does not include this place | A cosmetic plugin has "class": "cosmetic"; its scope is ["room"] (the host switches it on for the room), ["personal"] (a player for themself) or both. |
| The room will not switch it on; the panel says why | `PLUGIN_DEPENDENCY` | A plugin it requires is missing or out of its version range, or the load-order hints of some plugins form a cycle | Install the plugins its "requires" names (within their ranges), or remove the loadAfter / loadBefore entries that point at each other. |
| The room will not switch it on; the panel says why | `PLUGIN_CONFLICT` | The chosen plugins conflict with each other | Switch one of them off; a plugin's "conflicts" says which ones it cannot be used with. |
| The room will not switch it on; the panel says why | `PLUGIN_RULE_CONFLICT` | Two plugins set the same rule switch to different options ({path}) | Keep only one of the plugins, or make them choose the same option. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RULES` | The manifest rules are wrong: an unknown switch or option, or this plugin class cannot declare rules | rules may name only shopBias, prepLoadout, morphPairing, unequip and pluginCharacterDeployment, each with its two options; only content, script and trusted plugins may declare them. |
| The room will not switch it on; the panel says why | `PLUGIN_LIMIT` | Over this server's limit: {detail} | Switch on fewer plugins, or make them smaller (compress pictures and sounds, remove unused files, fewer whole-record references). |
| The room will not switch it on; the panel says why | `PLUGIN_INCOMPATIBLE` | That gameplay plugin is not made for this server's game version (or its plugin API) | Use a version of the plugin made for this game version (its "app" says which), or ask its author for an update. |
| The room will not switch it on; the panel says why | `PLUGIN_BUSY` | This server already runs as many plugin sets at once as it allows | Try again later, or pick the same plugins as a room already using some; the server owner can raise maxSets in plugins/config.json. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_NO_MANIFEST` | The plugin folder has no plugin.json | Every plugin folder needs a plugin.json (its manifest). The studio's 新建插件 or node tools/plugin.mjs new writes one. The older pack.json belongs to a language pack in packs/. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_JSON` | {where} cannot be read: it is not valid JSON, or too large | Look for a missing or extra comma, quote or bracket (no comma after the last item); a JSON file may be 8 MB at most. Editing in the studio avoids typing mistakes. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_JSON_LIMIT` | {where} is beyond the JSON limits (nested too deep, or a number too large) | Nest at most 64 levels; numbers must be finite and within ±1,000,000,000. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_MANIFEST_SHAPE` | plugin.json is not a JSON object at the top | The whole file is one { } object of "name": value pairs. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_MANIFEST_VERSION` | "manifest": 2 is missing or another number | Write "manifest": 2 in plugin.json (the version of the manifest format; 2 is the only one). (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_ID` | The folder name “{id}” is not a plugin id | The plugin id is the folder name: 2–32 lower-case letters, digits and -, not starting with - (e.g. texas-red). Rename the folder. |
| The plugin works, with a note in the check | `PLUGIN_ID_MISMATCH` | The "id" in the manifest is not the folder name “{id}”; the folder name decides | Remove "id" from the manifest (the folder name is the id) or make it the folder name. (the studio fixes it in one click) |
| The plugin works, with a note in the check | `PLUGIN_FIELD_UNKNOWN` | “{where}” is not a field of the manifest and is ignored | Check its spelling (case matters) or remove it. (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CLASS` | "class" is missing or not a plugin class | A cosmetic plugin has "class": "cosmetic". The classes: lang, cosmetic, content, script, ui, trusted. |
| The plugin works, with a note in the check | `PLUGIN_TEXT` | “{where}” should be a text or { "<lang>": "text" }; it is ignored | Write "Name" or { "zh": "名字", "en": "Name" }. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_LANG_CODE` | “{where}” is not a language code | Use a language code such as zh, en, ja, ko or zh-TW. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_VERSION` | The plugin's "version" is missing or not a version number | Write three numbers such as "1.0.0"; raise it whenever the plugin changes (1.0.1, 1.1.0 …). (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_VERSIONS` | The supported official versions "versions" are invalid | Use a non-empty array of distinct official version ids; omission limits gameplay plugins to act2autochess. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_APP` | The game versions the plugin is made for, "app", are missing or not a range | Write a range such as ">=0.4.0 <0.5.0" (this game is {app}). (the studio fixes it in one click) |
| The plugin works, with a note in the check | `PLUGIN_APP_MISMATCH` | The plugin is made for the game {range}; this server is {app} | A cosmetic plugin still works (a reminder only). Once it is checked with this version, widen "app" to include {app}. (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_API` | The plugin API level "api" is missing, not an integer, or not supported | Write "api": {current} (this game supports {min}–{current}). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SCOPE` | "scope" is not one this class allows | A cosmetic plugin has ["room", "personal"]: room — the host switches it on for the whole room; personal — a player for themself in 设置. (the studio fixes it in one click) |
| The plugin works, with a note in the check | `PLUGIN_HOMEPAGE` | "homepage" is not an http(s) address and is ignored | Write a full address such as https://example.com/my-plugin, or remove it. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DEPS` | A dependency (requires / optional / conflicts) is not right: {where} | Write { "<plugin id>": "<version range>" }, e.g. { "base-skin": ">=1.0.0" }; never the plugin itself, never one both required and in conflict, at most 32. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_ORDER_HINTS` | A load-order hint (loadAfter / loadBefore / priority) is not right: {where} | loadAfter and loadBefore are lists of plugin ids (never one in both, never the plugin itself); priority is an integer within ±1000, default 0. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SETTING` | A setting is not right: {where} | Each setting is { "type": … }: boolean, integer / number (with min and max), enum (with options); its default within them; at most 32, no free text. |
| The plugin works, with a note in the check | `PLUGIN_SETTING_FIELD` | A setting has a field it does not know, “{where}”; it is ignored | A setting knows type, default, min, max, step, options and label only. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PART_CLASS` | “{where}” is not something a {class} plugin carries | A cosmetic plugin carries "assets" and "theme" only, a ui plugin "entry.client" and "slots"; numbers and new operators belong to a content plugin. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PART_SHAPE` | “{where}” is not written the right way | Write the path of a .json file of the plugin folder (or a list of them); "assets" and "theme" may also be the { … } object itself. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_ASSET_FILE` | The file of “{where}” is not right: not a path inside the plugin folder, or not the kind of file this place takes | Write a path inside the plugin folder such as art/avatar.png. Pictures are .png .jpg .webp, sounds .mp3 .ogg, models .skel with .atlas (pages .png). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_THEME_URL` | “{where}” names a URL | A theme variable is a colour, a time or an easing — never a URL, var() or another expression. |
| The plugin works, with a note in the check | `PLUGIN_THEME_UNUSED` | This note is from an older version: this version applies theme variables on the player's own screen | This version no longer raises this note. Write theme.vars, and only this installation's design tokens. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_THEME_NAME` | “{where}” is not a design token of this installation | Set only a colour, time or easing custom property of :root in public/css/theme.css, such as --text-hi, --t-fast or --ease-out. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_THEME_VALUE` | “{where}” is not a colour, a time or an easing this token allows | A colour is #rgb, #rgba, #rrggbb, #rrggbbaa or rgb()/rgba()/hsl()/hsla(). A time is 0–2000ms or 0–2s. An easing is a keyword or cubic-bezier(). No URL, quotes or expression. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_THEME_LIMIT` | There are more than 64 theme variables | One plugin sets at most 64 theme variables. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_THEME_SHAPE` | “{where}” is not a theme variable map | Write "theme": { "vars": { "--text-hi": "#f4faf7" } }. A flat object whose every key starts with -- is also accepted. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_NOTICE_SHAPE` | “{where}” is not a notice | notices is a list. Each item has id (lower-case letters, digits and -), title and body, and may have date (YYYY-MM-DD) and i18n. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_NOTICE_LIMIT` | A notice exceeds the count or the length limit | One plugin has at most 20 notices, a title of at most 80 characters and a body of at most 2000. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_NOTICE_TEXT` | “{where}” has a title or a body that is empty or not plain text | Title and body must both contain text. The body may contain newlines. No control characters. Write a link as text. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_NOTICE_LANG` | “{where}” names a language this game does not know | An i18n key is a language code this game knows, such as en, ja, ko or zh-TW. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_ENTRY` | An entry point is not right, or this class has none: {where} | A cosmetic plugin needs no "entry": remove it. A ui plugin has "entry": { "client": "ui/index.html" } (an .html file of the plugin folder). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_LANG_ONLY` | “{where}” belongs to a language pack (class lang), not a {class} plugin | Remove it; for a language pack, make "class": "lang". (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PERMISSION` | A permission is not right: “{where}” is unknown or not one a {class} plugin may have | A cosmetic plugin's permissions: assets.override (replace art the installation has), assets.add (a new entry), theme; a ui plugin's: ui.frame. "permissions" is a list. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PERMISSION_MISSING` | “{where}” needs the permission {need}, which the manifest does not declare | Add "{need}" to "permissions". (the studio fixes it in one click) |
| The plugin works, with a note in the check | `PLUGIN_PERMISSION_UNUSED` | The permission {permission} is declared but nothing in the plugin uses it | Remove "{permission}" from "permissions" (the fewer, the more trust). (the studio fixes it in one click) |
| The plugin works, with a note in the check | `PLUGIN_EMPTY` | The plugin carries nothing | A cosmetic plugin lists the art it replaces in "assets". The studio's templates are the easiest start. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FILE_LINK` | {where} is a symbolic link; a plugin holds plain files only | Copy the real file into the plugin folder and remove the link. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FILE_NAME` | The file name “{where}” cannot be used | Names of files and folders use letters, digits, . _ - and spaces; none starts with . or is "..". |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FILE_TYPE` | {where}: a {class} plugin may not carry this kind of file | Pictures are .png .jpg .webp (no SVG), sounds .mp3 .ogg, models .skel .atlas; documents (.md, .txt, README, LICENSE) may sit beside them. Move the file out of the plugin folder (the one-click fix moves it to plugins/_moved/, never deletes it) or convert it. (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FILE_FRAME` | {where} is a frame file outside the folder of entry.client | Put a ui plugin's .html .js .css into the folder of entry.client. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FILE_SIZE` | The plugin is too large: {where} | A cosmetic pack holds at most 512 MB, every other class 200 MB, in 5000 files (2000 folders, 12 levels deep), a JSON file at most 8 MB. Compress pictures and sounds, remove unused files, or split it. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FILE_MISSING` | The manifest names {file}, which the plugin folder does not hold | Put the file there (folders and case must match) or correct the path in the manifest. Dropping the file on its slot in the studio puts it in the right place. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FILE_OUTSIDE` | {where} leads out of the plugin folder or cannot be read inside it | A plugin uses plain files of its own folder only: copy the file in (no link) and check that it opens. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_LANG` | A language pack's language is not right: {where} | "lang" is a language code (en, ja, zh-TW …); zh is the source language and never a pack; machineTranslated is true or false. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_LANG_FILES` | A language pack's "files" are not right: {where} | "files" is { "ui": "ui.json" } (required) and optionally "data", both .json files of the pack. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PACK` | An older content pack (pack.json) is not right, or this version does not load its type: {where} | packs/ loads language packs ("type": "lang") only. Art and data are plugins of plugins/ (plugin.json, "manifest": 2). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_ASSETS_SHAPE` | The asset overlay is not written the right way: {where} | Follow data/assets.json: chars → operator id → avatar / portrait / spine …, sounds under audio. The studio's templates write it for you. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_ASSET_KEY` | “{where}” is not a key this place takes | The place decides the shape of a key: a container key is an entry's internal id (letters, digits, _ . / -, e.g. char_102_texas); a key of the `skins` map also allows @ # + and is at most 64 characters (an entry key takes up to 128). Copy a name from this installation's manifest, or make a new one within that character set. |
| The plugin works, with a note in the check | `PLUGIN_ASSET_IGNORED` | “{where}” is not something a cosmetic plugin changes; it is ignored | Check the spelling; PLUGINS.md §9 lists what a cosmetic plugin changes (avatars, portraits, models, icons, interface pictures, voices, sounds, music). (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_REF` | The reference at “{where}” is not right: not written as one, or the installation has no such art | { "ref": "char_112_siege" } borrows an entry of the same kind the installation has. Pick it from the list with the studio's 用已有的素材, or remove the write. (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SPINE` | The Spine model at “{where}” is not right | The .skel and the .atlas sit side by side with one name (t.skel + t.atlas), the .png pages beside the atlas and in "textures"; clip data is never written by hand — 打包 makes it. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SPINE_PAGES` | {file} uses a page that "textures" does not list | List every page of the atlas in "textures" (the one-click fix fills it from the atlas). (the studio fixes it in one click) |
| The plugin works, with a note in the check | `PLUGIN_SPINE_NOTE` | The model {file} has a small issue: {detail} | Usually "textures" names a picture the atlas does not use, or a part is missing from the atlas. The model usually still shows: look at it in the preview. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SPINE_PARSE` | The model {file} cannot be read: not a Spine 3.8 binary skeleton the game reads, or it has no animations | Export a binary .skel with Spine 3.8 (not a .json skeleton), with its animations (Idle, Attack, Die …). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_LOCK` | plugin.lock.json is broken or of another format | Make it again with the studio's 打包 or node tools/plugin.mjs pack; never edit it by hand. (the studio fixes it in one click) |
| The plugin is skipped: its model is not packed yet | `PLUGIN_LOCK_MISSING` | The model {file} has no clip data yet (plugin.lock.json lacks it) | Press 打包 (or run node tools/plugin.mjs pack <plugin>): it reads the model's clips into plugin.lock.json. (the studio fixes it in one click) |
| The plugin disappeared after a model file was replaced | `PLUGIN_LOCK_STALE` | The model {file} changed; plugin.lock.json still holds the old one's data | Press 打包 again (or run node tools/plugin.mjs pack): the lock follows the new model. (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DUPLICATE` | A plugin id or a language is taken twice: {where} | Rename the folder (the plugin id; on Windows and macOS another case is the same name) or remove the duplicate. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_UNREADABLE` | Reading the plugin failed: {detail} | Check the files' permissions; if a program is writing the folder, wait until it is done. |
| The plugin works, with a note in the check | `PLUGIN_REQUIRES_MISSING` | The plugin it requires, {dep}, is not installed or not within {range} | Install the required plugin within its range; otherwise a host switching it on is refused. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_PATH` | This path cannot be used: {detail} | Files stay inside the plugin's own folder: no .., no part starting with ., no special characters, no link leading out. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_SIZE` | The file is too large (at most {max}) | Compress the picture or sound first (a portrait within 1024 px as PNG / WebP is plenty). |
| The studio refuses the action and says why | `PLUGIN_STUDIO_EXISTS` | There is a plugin “{id}” already | Choose another id, or open that plugin from the list. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_TEMPLATE` | No such template: {template} | Pick one of the studio's templates (node tools/plugin.mjs new without arguments lists them). |
| The studio refuses the action and says why | `PLUGIN_STUDIO_TARGET` | No target “{target}” to replace | Search by its official name (e.g. 德克萨斯) and pick one of the results. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_FILE_KIND` | This place takes {kind}; the dropped file is {ext} | A picture place takes .png .jpg .webp, a sound place .mp3 .ogg, a model place its .skel, .atlas and .png together. |
| The studio refuses the action and says why | `PLUGIN_STUDIO_REQUEST` | The studio's request is not right: {detail} | Reload the studio and try again; if it stays, ask on GitHub with this text. |
| The studio only shows plugins; it cannot make or change one | `PLUGIN_STUDIO_KEY` | Changing a plugin needs the studio's key, which this browser does not have (or it is not the right one) | Open the address on the "Studio" line of the server's window (it carries the key, which is also in plugins/.studio-key), or paste it into the box at the top of the studio. |
| A plugin chosen for removal stays: it is in use | `PLUGIN_STUDIO_IN_USE` | The plugin “{id}” is in use (room {rooms}) and was not removed | Wait until those rooms close, or until their host switches it off in the room's plugin panel (a room in a match can do so once the match is over), then remove it. |
| A plugin chosen for removal could not be moved | `PLUGIN_STUDIO_REMOVE` | The plugin “{id}” could not be moved to plugins/_removed/: {detail} | Close programs that hold files of this plugin open (an image editor, Spine …), make sure the server may write the plugins/ folder and try again — or move the folder out of plugins/ yourself. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CONTENT_FILE` | The data file “{where}” cannot be read: {detail} | "data" lists .json files inside the plugin folder; no symbolic links, nothing outside the folder. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CONTENT_FORMAT` | The data file “{where}” is not in the right format: {detail} | A patch file is { "patch": 1, "ops": [ … ] }, a records file { "records": 1, "entries": [ … ] }; plugins/_template/content/ has one of each. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CONTENT_PERMISSION` | The data file “{where}” needs a permission the manifest does not declare: {detail} | Changing existing values needs "data.patch", adding records (new operators, enemies …) "data.add": list them in "permissions". (the studio fixes it in one click) |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DATA_LIMIT` | The data is too large or nested too deep ({where}): {detail} | One JSON file is at most 8 MB and 64 levels deep, a whole content set at most 300 MB: split large files, drop what is unused. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DATA_NUMBER` | A number is not allowed ({where}): it must be finite and within ±1,000,000,000 | Make the number smaller; data never holds infinities or huge numbers. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DATA_TYPE` | “{where}” is not a plain JSON value: {detail} | Write JSON values only: objects, lists, strings, numbers, true / false, null. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DATA_PATH` | “{where}” uses a key that is not allowed | Keys such as __proto__, prototype and constructor cannot be used (they could corrupt the program's objects): rename it. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DATA_BOUND` | A value is outside what a plugin may set ({where}): {detail} | A value may be up to 10 × the official maximum of the same key (at least 64); a step — an interval, a period, a cost — no smaller than a tenth of the official minimum. Make it smaller: creative values within 3 × the official ones always pass. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DATA_REQUIRED` | The merged data lacks something or is broken ({where}): {detail} | A patch must not remove a field or a table the game needs; the original line says which one. |
| The plugin works, with a note in the check | `PLUGIN_BOSS_CENTRE_DEPLOYABLE` | Stage {stage} allows deployment on boss centre column 10 (field rows {rows}); both players can overlap there and battle deploys only the first unit | Set these tiles' effective buildable to NONE and move deployment platforms off the centre column; this warning does not change plugin rules. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DATA_REFERENCE` | “{where}” refers to something that does not exist: {detail} | Check the spelling: the bond, enemy, operator or effect ids it names must exist in the game or in this plugin (same case). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DATA_PAIR` | The normal and elite pieces of an operator do not match ({where}) | A new operator comes in pairs: …_a the normal piece, …_b the elite one (isGolden: true), with the same charId and tier; a compact record (a records file) makes the pair for you. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PATCH_OP` | An unknown patch operation ({where}) | "op" is one of set, merge, add, append, remove. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PATCH_PATH` | A patch points at the wrong place ({where}): {detail} | "file" names a data table (chess, bonds, enemies …), "id" a record, "path" a list of keys and array indexes such as ["bb", "atk"]. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PATCH_TYPE` | A patch value has the wrong type ({where}): {detail} | "set" keeps the old type (a number stays a number, a list a list); a new record is an object; "ops" is a list. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_PATCH_SETTING` | A patch uses a setting that does not exist ({where}) | The name in { "$setting": "<name>" } must be declared in the manifest's "settings". |
| The plugin works, with a note in the check | `PLUGIN_PATCH_OVERRIDE` | Two plugins change the same value ({where}); the one loaded later wins | Usually fine; to make one plugin's value win, order them with loadAfter / loadBefore, or switch one off. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_EXISTS` | The record to add exists already ({where}) | Change an existing record with a patch (set / merge); a new record needs a new id. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_DELETE` | A plugin cannot delete a record ({where}) | To keep an operator or an enemy out, change the pools, stages or waves that use it — never remove the record. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_ID` | A new record's id is outside this plugin's namespace ({where}): {detail} | A new record's id carries the plugin id: plugin my-mod's new operator is char_x_my_mod_<name> (its - becomes _), a skill skx_my_mod_…; with kitRef the official skill ids may stay. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_HIDDEN` | Hidden must be a boolean ({where}) | Set chess.hidden to true or false. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_PAIR` | Normal and elite ids are invalid ({where}) | Use distinct namespaced chess.ids.normal and elite; omit chess.id. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_ART` | Art references are invalid ({where}) | Use asset ids in art.ref or art.assets, never paths or URLs. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_ORIGIN` | Source records are missing or inconsistent ({where}) | Use installed official charId or chessId in origin; both must agree. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_TYPE` | A compact record is not written the right way ({where}): {detail} | An operator has a charId, a name, a position and a rarity (1–6). Outside HSR and the test roster, include profession and subclass. The kit has exactly one source: generic, ref (an official kit), dsl or a JSON SkillSpec. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_RECORD_SKILLS` | An operator's skills are not right ({where}): {detail} | The skills list has exactly one default (default: true), the same as "skill"; when a description's count changes, change both. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_KIT_REF` | The official kit that "kitRef" names does not exist ({where}) | kitRef names an official operator (char_102_texas for example), whose skill logic is reused; spell it as the game does. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_SKILL_SPEC` | A JSON SkillSpec is not right ({where}): {detail} | Follow the SkillSpec of docs/PLUGINS.md §10: kind and the known fields of mods; talentMods go with a JSON SkillSpec, never with kit.ref. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_EFFECT_REF` | An effect reference is not right ({where}): {detail} | effectRef names an official item or tactic record; garrison effects and buff keys must be ones the game has. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_I18N` | A translation file of the plugin is not right ({where}): {detail} | A translation file is { "version": 1, "lang": "en", "files": { … } } with lang matching its name; it replaces existing text only, never adds a field. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_UI_SLOTS` | The "slots" of a ui plugin are not right: {detail} | "slots" is a list of hud.right, result.tab, stats.tab and room.panel, each at most once. |
| The plugin works, with a note in the check | `PLUGIN_UI_NO_SLOT` | The ui plugin asks for no slot, so its page is never shown | List where it goes in "slots", for example ["hud.right"]. |
| The ui plugin's page gets a refusal (ok: false, a rejected or a limit message) | `PLUGIN_SLOT` | The slot a ui plugin asked for was not granted: its manifest's "slots" does not list it, or another plugin holds it | List the slot in "slots" of plugin.json (hud.right, result.tab, stats.tab, room.panel). The protocol table grants one plugin at a time; when several ask for one slot, the match shows tabs to switch. |
| The plugin works, with a note in the check | `PLUGIN_UI_SLOT_SHARED` | Several ui plugins ask for the same slot ({detail}). The match shows tabs and displays one at a time | This is not a failure: the player can switch within the slot. Give them different slots if each should be visible at once. |
| The ui plugin's page gets a refusal (ok: false, a rejected or a limit message) | `PLUGIN_RATE` | The ui plugin sends messages too fast and was throttled | A plugin sends at most 20 messages a second (bursts of 40). Batch them, or send only when something changed. |
| The ui plugin's page gets a refusal (ok: false, a rejected or a limit message) | `PLUGIN_STORAGE` | The ui plugin's storage request was refused: the key is not allowed or the space is used up | A key is 1–64 characters of letters, digits and . _ -; a value's JSON is at most 4096 bytes; a plugin keeps at most 32 keys and 32 KB. |
| The ui plugin's page gets a refusal (ok: false, a rejected or a limit message) | `PLUGIN_INTENT` | The ui plugin tried to send a match action, which is refused | A ui plugin watches and never plays (it cannot become a bot or a cheat): do not send hello, ping, room.*, g.* or b.* messages, nor carry one inside another message. |
| The ui plugin's page gets a refusal (ok: false, a rejected or a limit message) | `PLUGIN_SHAPE` | A message from the ui plugin is not shaped right and was dropped | Every message is { "v": 1, "t": <type>, … } with a type of ready, slot, resize, storage, notice or stats, at most 8 KB; schemas/ui.schema.json has the shapes. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_OFFER_REFERENCE` | An offer references an unavailable record: {detail} | Use official records or this plugin’s own items, chess and bonds declared in the room content set. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_OFFER_SHAPE` | This interaction window is not shaped right: {detail} | One offers/*.json is { "offer": 1, "id": "<name>", "when": { "at": ["battleCheck" or "prep"], "rounds": <rounds> }, "windowSec": <seconds>, "slots": 1–6, "options": { "source": "<a .json in the plugin>" } }; windowSec defaults to 0 (no window, nothing held back). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_OFFER_ROUNDS` | The round expression of this interaction window is not readable: {detail} | Write rounds as a list of 1–99 ([1, 3, 6, 11]), "any" (every round), { "every": N } or { "from": R, "to": R }; the window opens before that round begins, on any round — not only the ones the official schedule uses. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_SHAPE` | The DSL spec is not shaped right: {detail} | The whole spec is one object: { "dsl": 1, "pluginId": "<plugin id>", then "skill", "skills", "talents" or "meta" }. |
| The plugin is not listed (skipped); check names the DSL version | `PLUGIN_DSL_VERSION` | This version reads "dsl": 1 only | Put "dsl": 1 at the top of the spec. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_PLUGIN_ID` | The plugin id the DSL spec names is not the plugin that carries it: {detail} | Write the id of the plugin that carries the spec (its folder name) as "pluginId", or leave it out and the server fills it in. A plugin cannot spend another plugin's action budget. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_BUDGET` | "budget" is a whole number from 1 to 10,000,000 | Write a whole number, or remove "budget" for the default of 8000. A plugin whose actions run more often than that in one battle stops for that battle. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_LOOP` | The DSL names a loop or outside code, or nests too deep: {detail} | The DSL has no loops or code (loop, while, script …); "then" nests at most 4 deep and one value at most 64 levels and 64 nodes. Complex logic belongs to a script plugin. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_TRIGGER` | An unknown trigger ({where}): {detail} | In battle: always, deploy, battleStart, attack, hitDealt, hitTaken, kill, allyDeath, skillStart, skillEnd, every, hpBelow; in prep: roundStart, prepEnd, income, buy, sell, refresh, merge, levelUp, battleResult. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_CONDITION` | A condition is not right ({where}): {detail} | A condition is { "<name>": value } with chance, targetHas, selfHpBelow, enemiesInRange, bondActive or skillActive; prep takes round, chance and bondActive only. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_ACTION` | An action is not right ({where}): {detail} | "do" is a list of actions, each one of buff, status, damage, heal, sp, dp, push, pull, spawnToken, layers, shield, fx (prep: funds, layers, gainItem); docs/PLUGIN-DSL.md §4 has their fields. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_TARGET` | A target is not right ({where}): {detail} | A target is self, target, source, alliesInRange, enemiesInRange, enemiesInRadius, lowestHpAlly or allAllies; the "tile" of spawnToken is "around" or { "r": row, "c": column }. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_EVERY` | The interval of "every" is too short ({where}): {detail} | "seconds" is at least one tick (1/30 s). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_NUMBER` | A number is out of range ({where}): {detail} | Write finite numbers: the threshold of hpBelow is above 0 and at most 1, "times" a whole number from 1 to 8. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_DIV0` | A division by 0 ({where}) | The second term of "div" cannot be 0; to keep a value as it is, multiply it by 1. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_VALUE` | A value is not right ({where}): {detail} | A value is a number, { "bb": "<key>" }, { "talent": [index, "<key>"] }, or mul, add, sub, div, min, max of them; a list appears only inside those. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_SKILL` | A skill spec is not right ({where}): {detail} | "skill" is an object whose "kind" is instant, duration, ammo, charges, toggle or passive; several skills are "skills": { "<skill id>": { … } }. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_META` | The prep spec is not right ({where}): {detail} | Write "meta": { "on": [ { "when": <trigger>, "do": [ <actions> ] } ] }; "meta.key" is effect:<plugin id>:<name> with this plugin's own id. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_DSL_TALENT` | A talent is not right ({where}): {detail} | "talents" is a list of objects such as { "when": <trigger>, "if": <condition>, "do": [ <actions> ] }. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CATALOG_SHAPE` | The catalogue file is not in the right shape: {detail} | A catalogue is a JSON object with "catalog": 1, a "name" and a "plugins" list. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CATALOG_URL` | A catalogue or plugin address is not an https address this installer will fetch: {detail} | The address starts with https://, the host has a dot, and it has no user or password. A download uses a public address on port 443 only. Loopback, private, link-local and .local are refused unless the operator names the host in allowDownloadHosts. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CATALOG_HASH` | A catalogue entry has no sha256, or it is not 64 lowercase hex digits: {detail} | Each plugin names the SHA-256 of its zip (64 lowercase hex digits). |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CATALOG_ID` | A plugin id is not valid, or it is repeated: {detail} | An id is 2 to 32 lowercase letters, digits and hyphens, and it appears once in the catalogue. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_CATALOG_FIELD` | A catalogue field is not valid: {detail} | Follow docs/plugin-catalog.example.json: version is semver, class is a known class, and long text is shortened. |
| The studio refuses the action and says why | `PLUGIN_CATALOG_SIZE` | The catalogue file is too large: {detail} | The catalogue document itself is at most 1 MB. A plugin zip has a 512 MB outer cap; the extracted folder is limited to 512 MB for cosmetic packs, 200 MB otherwise. |
| The studio refuses the action and says why | `PLUGIN_CATALOG_FETCH` | The catalogue could not be fetched: {detail} | Check that the address is public https on port 443, that the server can reach it, and that it is not redirected to a non-public address or off https. The one deadline covers the body, not each redirect on its own. A local catalogue file works too. |
| The studio refuses the action and says why | `PLUGIN_INSTALL_URL` | The install address is not a public https address: {detail} | Install a public https zip on port 443 only. A private or loopback address is refused unless the operator allowlist names it. A file on this machine can be given as a path, including a Windows drive or a UNC path. |
| The studio refuses the action and says why | `PLUGIN_INSTALL_HASH` | The zip SHA-256 does not match, or none was given: {detail} | An https install needs --sha256 (or the sha256 of a catalogue entry). Do not install when the hash differs. |
| The studio refuses the action and says why | `PLUGIN_INSTALL_SIZE` | The zip is over the size cap, or it is not the byte length the catalogue names: {detail} | A zip has a 512 MB outer cap; the extracted folder is limited to 512 MB for cosmetic packs, 200 MB otherwise. When the catalogue gives bytes, it has to be the zip size. |
| The studio refuses the action and says why | `PLUGIN_INSTALL_TIMEOUT` | The download timed out: {detail} | Check the network and try again. A zip waits up to 60 seconds, a catalogue up to 20. That one deadline covers the connection, the redirects and the body. |
| The studio refuses the action and says why | `PLUGIN_INSTALL_FETCH` | The download failed: {detail} | Check that the address opens and answers with the zip (HTTP 200). |
| The studio refuses the action and says why | `PLUGIN_INSTALL_REDIRECT` | The download was redirected to a non-public address, off port 443, or too many times: {detail} | Only a public https redirect on port 443 is followed, at most 5. Use a direct https address. |
| The studio refuses the action and says why | `PLUGIN_INSTALL_ZIP` | This zip cannot be installed: {detail} | The zip needs plugin.json (optionally inside one folder named with the plugin id). No path traversal, symbolic links, encryption or too many files. |
| The studio refuses the action and says why | `PLUGIN_INSTALL_CHECK` | The plugin failed its check and was not placed in plugins/: {detail} | Fix the plugin as node tools/plugin.mjs check says, then install again. A failed check deletes only the temporary files. |
| The studio refuses the action and says why | `PLUGIN_INSTALL_EXISTS` | plugins/ already has this id: {detail} | Without --force nothing is overwritten. --force moves the old folder to plugins/_replaced/ and does not delete it. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FORGE_INPUT` | This is not a Forge pack that can be read: {detail} | Choose a workshop folder that contains pack.json, or a zip of that folder. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FORGE_ZIP` | This pack's files are not safe to unpack: {detail} | Paths must stay inside the pack, with no symbolic links, at most 5000 files and 512 MB (the largest class ceiling; the plugin's own class check follows). Import another pack. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FORGE_JSON` | JSON in the pack cannot be read: {detail} | JSON must parse, stay within 8 MB and 64 levels. A Forge pack may contain finite numbers within ±1e9 and safe integers; non-finite numbers and values past the safe-integer range are still refused. A number written into a plugin or into game data must still stay within ±1e9. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FORGE_ID` | This pack's id cannot become a plugin id: {detail} | Pass --id with a plugin id: 2–32 lower-case letters, digits and -, for example rose-skin. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FORGE_EXISTS` | The destination folder already exists, so nothing was written: {detail} | Choose another --out or --id, or move the existing plugin folder aside and import again. |
| The plugin works, with a note in the check | `PLUGIN_FORGE_MOUNT` | Panel mount needs manual adaptation: {detail} | Rewrite for the suggested slot; it is not the original mount position. |
| The plugin works, with a note in the check | `PLUGIN_FORGE_PANEL_SCRIPT` | Panel script was not copied: {detail} | Rewrite the panel script with postMessage API v1; import never executed it. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_FORGE_SCRIPT` | A script in the pack was not imported and was not run: {detail} | A kits/<id>.js becomes the sandboxed script plugin when its id is an imported record (or an official id declared in overrides) and its imports map to sp:sdk@1 (@kit/tier1.js, @sim/constants.js, @sim/detmath.js, the safe subsets of @sim/dir.js and @sim/targeting.js, the pack's ./ files); otherwise rewrite the logic as a JSON SkillSpec, DSL or a script plugin. The importer never runs a .js from the pack. |
| The plugin is not listed (skipped); the start log and check say why | `PLUGIN_INVALID` | The plugin has a problem: {detail} | Read the original line; if it is unclear, ask on GitHub with it. |
<!-- plugin-errors:end -->
<!-- prettier-ignore-end -->

## Importing Forge Workshop Packs

Click **Import Forge Pack** in Studio (or run `node tools/plugin.mjs import-forge <dir-or-zip> [--out plugins/<id>] [--offline]`): safely converts compatible art/audio/skins into cosmetic plugins, units/bonds/items/enemies into data plugins (`kit.dsl` & traits preserved cleanly), readable scripts into sandboxed `kits-<id>` (`sp:sdk@1`, `--no-scripts` optional), theme vars into personal CSS token skins, notices into plain-text notices, read-only panels into sandboxed UI iframes, and i18n keys into language packs — without executing any untrusted code on import (`IMPORT-REPORT.md` lists anything needing manual adaptation; see [PLUGINS §16](PLUGINS.md#16-forge-import)).

## Enabling Script Plugins

1. `node tools/plugin.mjs check my-script --strict && node tools/plugin.mjs pack my-script && node tools/plugin.mjs test my-script`
2. Set `SP_PLUGIN_SCRIPTS=sandbox` (`--scripts sandbox` / `start-windows-sandbox.bat`) for public-safe SES Worker/child sandboxing, or `trusted` / `trusted-force` + lock SHA-256 pinning in `plugins/config.json` ([PLUGINS §13](PLUGINS.md#13-scripts-p3), [DEPLOY.md](DEPLOY.md)).

## URL & Community Catalog Installs

Use **Install from Catalog** in Studio or CLI (`node tools/plugin.mjs install <url-or-zip> --sha256 <hex> [--force]` / `catalog <file>`). Remote downloads require public HTTPS `:443` + SHA-256 verification and move replaced folders safely to `plugins/_replaced/`.

## Bulk Removing Plugins

Check boxes in Studio's plugin list -> **Delete Selected (N)** moves inactive plugins safely into `plugins/_removed/<id>-<timestamp>` for easy recovery (actively used plugins in open rooms are skipped with room IDs shown).

## Advanced References

- Full Spec: [PLUGINS.md](PLUGINS.md) (§3–§5 manifests/limits, §9 cosmetics, §15 Studio/tools)
- Schemas & APIs: `schemas/*.schema.json`, [PLUGIN-API.md](PLUGIN-API.md)
- AI Assistant Workflow: `plugins/AGENTS.md` + `node tools/plugin.mjs check --json`
- UI E2E Screenshots: `SP_E2E=1 node --test test/ui/studio.e2e.test.js test/ui/studio-gameplay.e2e.test.js test/ui/plugins-settings.e2e.test.js` (requires local assets; outputs to `test/e2e/out/`)

## Adding Effects to Plugin Operators (0.3.1)

- Out-of-roster official operators referenced by plugins can extract local art via `node tools/setup.mjs --local` ([ASSETS.md](ASSETS.md#official-operator-art-referenced-by-plugins-031)).
- Borrow official 3D VFX via `"fx":{"unit":"char_112_siege","skills":{"0":"skchr_siege_3"}}`, supply 2D/3D PNG flipbook sheets under `assets.fx.flipbooks` + `bind` (or compile fx-index v3 / fx-prefab v1 within `256 files / 32 MiB`), and verify live in `/studio/` Trial Battle! See [PLUGINS.md](PLUGINS.md#operator-effects-031) and [PLUGIN-DSL §10](PLUGIN-DSL.md#10-operator-traits-031-671).
