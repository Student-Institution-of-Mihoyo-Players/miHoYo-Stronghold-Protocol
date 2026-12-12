---
name: hsr-character-plugin
description: >-
  End-to-end runbook for adding, updating, fixing, and review-hardening Honkai: Star Rail (崩铁 / HSR) character
  plugins in MiHoYo-Stronghold-Protocol. Use when asked to add a new HSR character plugin, replace or recrop official
  portraits/illustrations, add four-language voices or Spine rigs, fix combat/summon/sandbox bugs, package character
  media ZIPs, or address PR review comments on an `hsr-*` plugin.
---

# Honkai: Star Rail Character Plugin Workflow

Use this skill for both **greenfield HSR character plugins** (`plugins/hsr-<character>/`) and **targeted maintenance or
PR review fixes** on existing `hsr-*` plugins.

Always read [plugins/AGENTS.md](../../../plugins/AGENTS.md) for the base schema/checker contract. Load the detailed
manuals on demand instead of guessing:

- Art (BWIKI), cropping, Spine, 4-language voices (Fandom), and `-assets.zip`:
  [references/media-and-assets.md](./references/media-and-assets.md)
- Mechanics tiers, bonds, traits, summons, CI tests, Chrome QA, release wiring, and PR hygiene:
  [references/mechanics-and-ci.md](./references/mechanics-and-ci.md)

## 1. Intake & Workflow Router

Users frequently give short, goal-oriented prompts in Chinese or English (for example, naming a character, pointing to
local Spine/archive files in a Downloads folder, pasting a design card/screenshot, or asking to fix portraits/PR
comments on a branch).

### Route A — Maintenance / Bugfix / PR Review on an Existing Plugin

Examples: replace official splash art, fix room/shop card framing, complete four-language voices, fix combat/summon
bugs, repack `-assets.zip`, or resolve GitHub PR review comments.

- Do **not** ask redundant spec questions. Inspect the existing plugin, branch diff/PR comments, and media first, then
  jump directly to the relevant reference manual and Section 4 (Verification).

### Route B — New Character Plugin (Hybrid Intake)

1. **Explore before asking**:
   - Inspect existing bonds in `plugins/currency-protocol/` and similar `plugins/hsr-*/` plugins.
   - Locate any local source files the user mentioned (or common local staging/download paths if pointed to one).
   - Fetch the character's official splash art and reference from Honkai: Star Rail BWIKI
     (`https://wiki.biligame.com/sr/<character>`), and search for four-language voice-overs on the Honkai: Star Rail
     Fandom Wiki (`https://honkai-star-rail.fandom.com/wiki/<Character>/Voice-Overs` and its `/Chinese`, `/Japanese`,
     `/Korean` subpages).
2. **Confirm required design-owned fields before coding**:
   - The design team owns Honkai gameplay specs. Check what the user already provided (in chat, a design doc, or a
     screenshot) and ask in **one concise checklist** for any of these required items that are missing:
     - **Character name** (角色名字)
     - **Character tier** (角色等阶, `chess.tier`)
     - **Faction bond** (阵营羁绊)
     - **Style bond** (流派羁绊)
     - **Bond count / layer contribution** (羁绊数, e.g., member count or bond-layer trait grant)
     - **Profession / sub-profession** (职业)
     - **Deployment position** (高台 `RANGED` or 地面 `MELEE`)
     - **Block count** (阻挡数, `blockCnt`)
     - **Skill role / positioning** (技能定位)
     - **SP recovery** (技力回复, e.g., natural/attack/defensive recovery, `initSp` / `spCost`, and any SP traits)
     - **Skill effect** (技能效果, including normal vs elite values and whether a memosprite/summon is an independent
       battlefield unit vs companion/VFX)
   - If no local Spine model is available, include a request for the Spine source in the same checklist; only borrow
     `{ "ref": "<official>" }` (marked `[ASSUMED]`) if the user approves prototyping without Spine.
   - For minor engineering defaults not settled by a spec (e.g., prototype deployment cost, display-only style bond
     thresholds, FX frame timing), pick the simplest reasonable value and mark it `[ASSUMED]` in README, code comments,
     and PR notes.

## 2. Implementation Architecture Ladder

Choose the **lowest** tier that faithfully implements the approved character design:

1. **Tier 1 — Declarative DSL (`class: "content"`, `kit: { dsl }` + `trait.dsl`)**: Default choice whenever mechanics
   fit the DSL (e.g., `hsr-hysilens`, `hsr-mydei`, `hsr-welt`, `hsr-march-test`). Runs everywhere without requiring
   `SP_PLUGIN_SCRIPTS`.
2. **Tier 2 — Sandboxed Script Plugin (`class: "script"`, `entry.sim: "sim/index.js"`)**: Use when complex stateful
   skills or independent summons exceed DSL (e.g., `hsr-aglaea`). Import **only** `sp:sdk@1` and relative plugin files;
   must run cleanly under `SP_PLUGIN_SCRIPTS=sandbox` (SES Worker).
3. **Tier 3 — Core Engine Primitive or Built-in Kit (`server/sim/content/hsr/`)**: Use **only** when neither DSL nor
   the existing `sp:sdk@1` surface can express the mechanic (e.g., `hsr-cipher`, `hsr-hyacine`).
   - **Stop and get explicit user approval first**, explaining the gap and proposed generic engine change.
   - Read [server/sim/AGENTS.md](../../../server/sim/AGENTS.md) before editing `server/sim/`.
   - Keep `server/sim/` strictly deterministic and verify `npm run golden` has zero unintended drift.

## 3. Hard Guardrails

- **Official splash art only — never AI-generate or leave chibi placeholders**: Download the official splash art from
  BWIKI and crop/resize locally. Never describe cropping/resizing as "generating official art". Public BWIKI splash art
  and Fandom Wiki voice clips kept in Git-ignored plugin media folders do **not** violate the repo's official-asset
  policy.
- **Fandom voice sourcing & anti-bot fallback**: Search for character voices on the Honkai: Star Rail Fandom Wiki.
  **Never** attempt to bypass or solve anti-bot/Cloudflare challenges; if blocked, organize the exact voice download
  links (grouped by language and slot with target filenames/paths) and send them to the user for manual download.
- **Exact UI framing**: Every character needs 3 distinct images under `assets/art/<char>/` — `avatar` (1:1 `256×256`),
  `portrait` (1:2 `360×720` shop card — never a square headshot), and `illust` (vertical crop centered on the character
  for room cards using `object-fit: cover; object-position: 50% 12%`). See
  [docs/PLUGIN-GUIDE.md#currency-protocol-character-art](../../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art).
- **Never commit runtime media**: Keep `assets/`, `fx/`, `voice/`, and `.zip` files Git-ignored (`test/plugin-media-guard.test.js`
  enforces this). Track only definitions, scripts, i18n, README, and `plugin.lock.json`.
- **Never hand-edit `plugin.lock.json`**: Always regenerate with `node tools/plugin.mjs pack <id>`.
- **Never touch vanilla `npm run setup`**: Do not hardcode per-plugin asset installs or custom setup flags. Always use
  the unified `npm run package:plugin-assets -- <id>` and `npm run setup -- --plugin-assets <zip|dir>`.
- **Never call private engine APIs** (such as `battle._ev(...)`) from plugins.
- **Never hardcode character text in core UI or `public/i18n/`**: Put English overlays in `plugins/<id>/i18n/en.json`
  and use generic data fields (such as `trait.stacks`) for dynamic counters.
- **Keep `plugins/<id>/` release-wired & CI-tested**: `plugins/<id>/test/*.test.js` is **not** executed by GitHub
  Actions CI. Always add a media-free test under `test/plugins/<char>.test.js`, register it in `ci-shards.json`, and
  complete the [plugin release checklist](../../../docs/PLUGINS.md#plugin-release-checklist).
- **Do not pollute `package-lock.json`** or mix unrelated changes into a character plugin branch.

## 4. End-to-End Execution Checklist

1. **Scaffold & Manifest**:
   - Create `plugins/hsr-<char>/` (`plugin.json`, `data/operator.json`, optional `data/trait.json` / `data/token.json` /
     `sim/index.js`, `i18n/en.json`, `README.md`).
   - Declare `"versions"` covering all official versions (`act2autochess`, `act2autochess@V2_1`, `act1autochess`,
     `act1autochess@V1_1`, `act3autochess@V3_1`) and `"requires": { "currency-protocol": "^0.1.x" }`.
   - Author both `normal` (`_a`) and `elite` (`_b`) forms, operator-owned trait vs `traitBase.desc`
     ([docs/PLUGIN-DSL.md#10-operator-traits-031-671](../../../docs/PLUGIN-DSL.md#10-operator-traits-031-671)), and shared
     bonds in `plugins/currency-protocol/` if missing.
2. **Media & Assets** (follow [references/media-and-assets.md](./references/media-and-assets.md)):
   - Download BWIKI official splash art → crop `avatar`, `portrait`, `illust` → visually inspect each crop.
   - Build Spine 3.8/4.1 rig via reproducible `local-art/<char>-spine-3.8/build-media.py` (when Spine sources exist).
   - Fetch and map 4-language voices from Honkai: Star Rail Fandom Wiki (`voice`, `voiceEn`, `voiceKr`, `voiceJp`); if
     blocked by anti-bot protection, send the organized download links to the user for manual download.
   - Run `node tools/plugin.mjs pack <id>` and `npm run package:plugin-assets -- <id>`.
3. **Release Wiring & Tests** (follow [references/mechanics-and-ci.md](./references/mechanics-and-ci.md)):
   - Update `.gitignore`, `tools/package.mjs` (`<CHAR>_FILES`, `isPluginResource`, `PLAYER_MARKDOWN`), and
     `test/plugin-package.test.js` (`REQUIRED` & `PRIVATE`).
   - Add media-free CI tests in `test/plugins/<char>.test.js` (including `WorkerSimHost` sandbox execution for script
     plugins) and update `ci-shards.json`.
4. **Verification Gate** (all must pass before reporting completion):
   - Plugin checks & round-trip install:
     - `node tools/plugin.mjs check <id> --strict`
     - `node tools/plugin.mjs test <id>` (when author tests exist)
     - `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets .cache/plugin-assets/<id>-<ver>-assets.zip`
   - Targeted suites & guards:
     - `node --test test/plugins/<char>.test.js test/plugin-media-guard.test.js test/plugin-package.test.js test/ci-shards.test.js`
     - `node --test test/docs-consistency.test.js test/docs-paths.test.js`
     - `npm run format:check && npx eslint <touched files> && npm run typecheck && node tools/i18n.mjs check --all --strict`
       (Bash / PowerShell 7+; under Windows PowerShell 5.1 run the four commands one by one)
     - If `server/sim/` was touched: `npm run golden` (must have 0 unintended diffs).
   - **Real Chrome Visual & Runtime Smoke Check**:
     - Start local server (Bash: `HOST=127.0.0.1 PORT=3000 SP_TEST_MODE=1 SP_PLUGIN_SCRIPTS=sandbox npm start`;
       PowerShell: `$env:HOST='127.0.0.1'; $env:PORT='3000'; $env:SP_TEST_MODE='1'; $env:SP_PLUGIN_SCRIPTS='sandbox'; npm start`),
       enable
       `currency-protocol` + `<id>` on default `act3autochess@V3_1`, and inspect screenshots/traces verifying:
       1. `avatar` (Loadout), `portrait` (1:2 Shop Card), and `illust` (Room Card + Detail Card) framing;
       2. Combat actually spawns waves with zero console/SES errors, skills/summons/FX trigger properly.
     - If Chrome is unavailable in the current environment, directly inspect the cropped PNG files and provide exact
       `/studio/` Trial Battle and match room verification commands.

## 5. Delivery Contract

- **Stop in a verified local state by default**: Do **not** run `git commit`, `git push`, or `gh pr create` unless the
  user explicitly asks to commit/push/open a PR.
- When reporting back, always include:
  1. Summary of implemented/fixed mechanics, bonds, traits, and `[ASSUMED]` notes.
  2. Exact local path of the packaged media ZIP (`.cache/plugin-assets/<id>-<version>-assets.zip`) and confirmation that
     zero media files are tracked by Git.
  3. Exact verification commands run and pass/fail summary (plus Chrome screenshot/smoke status).
  4. Quick manual test instructions (`/studio/` Trial Battle and local match room command).
- When the user asks to commit/push/open a PR, follow the repository branch naming convention in `AGENTS.md`, use
  [.github/pull_request_template.md](../../../.github/pull_request_template.md), separate local vs GitHub Actions results
  with the head commit SHA, and attach before/after screenshots for visual changes.
