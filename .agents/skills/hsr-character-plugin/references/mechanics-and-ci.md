# HSR Mechanics, Bonds, CI Tests, Chrome QA & Release Wiring

Detailed engineering runbook for [SKILL.md](../SKILL.md). References:
[plugins/AGENTS.md](../../../../plugins/AGENTS.md),
[docs/PLUGINS.md#13-scripts-p3](../../../../docs/PLUGINS.md#13-scripts-p3),
[docs/PLUGIN-DSL.md#10-operator-traits-031-671](../../../../docs/PLUGIN-DSL.md#10-operator-traits-031-671),
[docs/PLUGINS.md#plugin-release-checklist](../../../../docs/PLUGINS.md#plugin-release-checklist),
[server/sim/AGENTS.md](../../../../server/sim/AGENTS.md).

## 1. Manifest, Forms, Bonds & Traits

- **Plugin ID & Char IDs**:
  - Folder/ID: `hsr-<character>` (`^[a-z0-9][a-z0-9-]{1,31}$`).
  - Operator `charId`: `char_x_hsr_<character>_one` (compact operator expands to `chess_x_hsr_<character>_one_a` normal
    and `_b` elite).
  - Skill IDs: `skx_hsr_<character>_<skill>`. Trait/garrison IDs: `garrison_x_hsr_<character>_<name>`.
- **Versions & Dependencies**:
  - Always include all official versions in `plugin.json`:
    `"versions": ["act2autochess", "act2autochess@V2_1", "act1autochess", "act1autochess@V1_1", "act3autochess@V3_1"]`.
  - Pin the compatible minimum Currency Protocol version providing the referenced bonds. See [shared bonds](shared-bonds.md).
  - Put shared faction/style bond definitions inside `plugins/currency-protocol/modules/bonds/<bond>/bond.json` (and
    register them in `plugins/currency-protocol/plugin.json`, `i18n/en.json`, `tools/package.mjs`, and
    `test/plugin-package.test.js`), **not** duplicated inside individual character plugins.
- **Operator Trait vs `traitBase.desc` vs `skills[].desc`**:
  - Give every gameplay character an operator-owned trait (`trait` DSL or `garrisonIds` via `data/trait.json`).
  - For layer-stacking bonds, put the trigger and grant in the character's trait DSL and keep the trait text to the
    official style: `<获得时>【奇兽花园】层数+2` (English overlay: `<On acquisition> Beast Garden layers +2`).
  - Put combat role and passive characteristics in `traitBase.desc`, and full skill behavior in `skills[].desc`.
  - For live stack counters in the detail panel, declare localized templates under `traitBase.stacks` in
    `data/operator.json` and `i18n/en.json` — **never** hardcode character-specific labels in `public/js/` or
    `public/i18n/`.
- **Localization (`i18n/en.json`)**:
  - Provide complete English translations in `plugins/<id>/i18n/en.json` covering both normal (`_a`) and elite (`_b`)
    chess entries, skill names/descriptions, `traitBase`, `trait.stacks`, and any custom `garrisons` or `tokens`.

## 2. Gameplay Implementation Guardrails

### Tier 1 — Declarative DSL (`class: "content"`)

- Declare `"permissions": ["data.add", "assets.add", "dsl"]` (only permissions actually used; unused permissions fail
  `--strict`).
- Validate DSL against `schemas/dsl.schema.json` and `validateDsl` via `node tools/plugin.mjs check <id> --strict`.

### Tier 2 — Sandboxed Script Plugin (`class: "script"`)

- Declare `"entry": { "sim": "sim/index.js" }` and `"permissions": ["sim.code", "data.add", "assets.add"]`.
- Import **only** `sp:sdk@1` and relative files inside `plugins/<id>/`. Export synchronous `setup(sp)`.
- Keep all battle state per battle instance; use seeded `battle.rng`, deterministic `sp.math`, and battle timers.
- **Never** call engine internals (e.g. `battle._ev(...)`, internal array mutations, undocumented fields).
- Verify execution in **both** trusted mode and SES sandbox (`WorkerSimHost`, `SP_PLUGIN_SCRIPTS=sandbox`).

### Tier 3 — Approved Core Engine Extension or Built-in Kit

- Check the current task for explicit approval before core simulation or UI changes. Reuse approval already given for the applicable scope. If missing, describe the specific gap and continue independent plugin work.
- Before editing `server/sim/`, read [server/sim/AGENTS.md](../../../../server/sim/AGENTS.md) and
  [docs/SIM.md#4-damage--heal-pipeline](../../../../docs/SIM.md#4-damage--heal-pipeline).
- Run `npm run golden` after any core simulation edit and confirm zero unintended golden moves.

### Reusable Patterns from Past HSR Reviews

- **Non-killable companion tokens** (e.g., Hyacine's Little Ica): apply full protection flags (`invulnerable`,
  `untargetable`, `noHpLoss`, `noBlock`, `isolated`, `noHeal`, `healFree`), bind summon lifetime strictly to the
  owner's deploy/retreat/redeploy cycle, and decouple owner aura maintenance from `token?.alive`.
- **Independent targetable summons** (e.g., Aglaea's Garmentmaker): handle summon tile bounds (`inRect`), zero-ATK
  scaling edge cases, defeat + resummon on skill cast, and clean removal when the owner retreats.
- **Multi-copy aura / debuff stacking**: default to **strongest source wins (non-stacking)** across normal/elite
  copies using shared buff keys and [strongestAura.js](../../../../server/sim/content/hsr/strongestAura.js)
  (`strongestSourceBuff`), smoothly falling back to the lower tier when the higher copy leaves.
- **Live targeting & Boss takeover**: when selecting targets dynamically during hit/deploy hooks, query live enemy
  state rather than stale cached indices; respect `hpRemoved` vs `dealt` (`CreditPool`) semantics on Boss fields.
- **No core UI/i18n coupling**: keep core `public/i18n/*.json` untouched for single-character text.

## 3. Release Wiring Checklist (Mandatory for Every First-Party HSR Plugin)

Complete every step of [docs/PLUGINS.md#plugin-release-checklist](../../../../docs/PLUGINS.md#plugin-release-checklist):

1. **[.gitignore](../../../../.gitignore)**: Add unignore + media-ignore rules for the plugin:
   ```gitignore
   !plugins/hsr-<char>/
   plugins/hsr-<char>/.*
   plugins/hsr-<char>/assets/
   plugins/hsr-<char>/fx/
   plugins/hsr-<char>/voice/
   ```
   (Include only the media subdirectories used, or all three for safety.)
2. **[tools/package.mjs](../../../../tools/package.mjs)**:
   - Define `<CHAR>_FILES` listing `README.md`, `plugin.json`, `plugin.lock.json`, and every tracked data, script, i18n,
     and test file under `plugins/hsr-<char>/`.
   - Connect `<CHAR>_FILES` to both `isPluginResource` and `PLAYER_MARKDOWN`.
3. **[test/plugin-package.test.js](../../../../test/plugin-package.test.js)**:
   - Add every shipped tracked file to `REQUIRED`.
   - Add representative media paths (art, Spine, voice, fx) to `PRIVATE`.
4. **`plugins/hsr-<char>/README.md`**:
   - Document mechanics, `[ASSUMED]` points, BWIKI/Fandom/Spine sources, and the unified hash-verified asset install
     command:
     `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path/to/miHoYo-Stronghold-Protocol-assets.zip>`
     (or `<zip-or-directory>`; never document manual unverified `unzip` or custom per-plugin setup flags).
5. **Sibling assets repository (`../miHoYo-Stronghold-Protocol-assets`)**:
   - Store canonical runtime media under `assets/hsr-<char>/`, move any retired `currency-roster-test` placeholder
     files to `archive/currency-roster-test/`, update `manifests/`, and rebuild + verify
     `dist/miHoYo-Stronghold-Protocol-assets.zip` (see [media and assets](media-and-assets.md#5-locking-migrating-to-the-assets-repo--round-trip-verification)).

## 4. CI-Runnable Tests & Sharding (Critical)

`tools/ci.mjs` only collects `test/**/*.test.js` and `plugins/_template/**/*.test.js` — files in
`plugins/<id>/test/*.test.js` are **skipped in GitHub Actions CI**.

1. Create a media-free CI suite at `test/plugins/<char>.test.js` (modeled on
   [test/plugins/aglaea.test.js](../../../../test/plugins/aglaea.test.js) and
   [test/plugins/evernight.test.js](../../../../test/plugins/evernight.test.js)):
   - Copy `currency-protocol` and `hsr-<char>` into a temp directory with `assets` and `assets.add` stripped so the test
     runs in clean CI checkouts without Git-ignored media.
   - Verify manifest composition, English `i18n/en.json` overlays (normal + elite + trait/stacks), normal & elite combat
     mechanics, edge cases (redeploy, death, multi-copy, zero/clamped stats), and for `class: "script"` plugins, full
     execution inside `WorkerSimHost` (`scriptMode: 'sandbox'`).
2. Register `test/plugins/<char>.test.js` in [ci-shards.json](../../../../ci-shards.json) and run
   `node --test test/ci-shards.test.js` so CI shard coverage checks pass.

## 5. Real Chrome Verification & Studio Smoke Test

Run [browser-smoke.mjs](../scripts/browser-smoke.mjs) from the checkout root. Set `CHROME_PATH` if necessary.
It starts a temporary loopback server in sandbox mode, records errors and screenshots in a unique ignored
`.work/hsr-smoke/` directory and closes its browser and server. Use real installed plugins with local media.

```bash
node .agents/skills/hsr-character-plugin/scripts/browser-smoke.mjs hsr-aglaea
node .agents/skills/hsr-character-plugin/scripts/browser-smoke.mjs --room hsr-trailblazer hsr-imbibitor-lunae
```

- The default checks each plugin separately in Studio against a dummy and a wave. It checks the selected
  operator, frames, wave spawns, replay canvases and errors. Compare attack, skill, FX and damage observations
  in `report.json` against expectations. A support can legitimately deal zero damage.
- `--room` loads all listed plugins together on the default test version. It uses the first compact operator
  per plugin, normal form, and a solo test shop. Use a small group within the starting deployment cap.
  It selects each available room card, captures loadout, shop and detail views, exercises the last offered style
  via the facing wheel, deploys the first available hand token per owner and checks for the requested units
  and an enemy in battle metadata. Scripted rooms must use a Worker. Inspect screenshots, console results and
  the card availability flags. A fallback card is not evidence of a correctly cropped portrait.
  Check `combat.renderer` and the actual scene. DOM fallback leaves Spine and effects unverified.
  A joint launch does not prove thresholds,
  event counts or timing. Assert those in a battle fixture. For other forms, scripted companions,
  interactions and exact visual timing, inspect the relevant screens directly.
- Manual verification or fallback when a test fixture does not fit the kit:

1. Start the local server (Bash):

   ```bash
   HOST=127.0.0.1 PORT=3000 SP_TEST_MODE=1 SP_PLUGIN_SCRIPTS=sandbox npm start
   ```

   PowerShell equivalent:

   ```powershell
   $env:HOST='127.0.0.1'; $env:PORT='3000'; $env:SP_TEST_MODE='1'; $env:SP_PLUGIN_SCRIPTS='sandbox'; npm start
   ```

2. Using headless Chrome (or `agent-browser` / Puppeteer), open the game on the default version (`act3autochess@V3_1`),
   enable `currency-protocol` + `hsr-<char>` in a solo room, and verify:
   - **Visual framing**: capture and inspect `avatar` (Loadout), `portrait` (1:2 Shop Card), and `illust` (Room Card +
     Detail Card).
   - **Combat runtime**: enter `COMBAT`, confirm enemy waves spawn (`spawnCount > 0`), the character and any summon
     deploy and act according to their kit (including non-attacking blockers), skill/FX trigger without console or SES errors.
3. Also verify `/studio/` Trial Battle (single operator vs dummy) when iterating on Spine clips or FX.
4. If Chrome is unavailable in the current environment, state that clearly, inspect the cropped PNG files directly, and
   give the user the exact `/studio/` and room test commands.

## 6. Verification Command Bundle & PR Hygiene

After [packing and migrating media to the assets repo](media-and-assets.md#5-locking-migrating-to-the-assets-repo--round-trip-verification),
run the helper from the root, passing all affected IDs. Use `--author` only for reviewed local author tests,
`--bundle` to verify installation and `assets:pull --local --dry-run` against the built V5 bundle in
`../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip`, or `--media` for legacy single-plugin
ZIP verification when the sibling assets repo is unavailable. All options are explicit.

```bash
node .agents/skills/hsr-character-plugin/scripts/verify-plugin.mjs --author --bundle hsr-aglaea
npm run format:check
npx eslint <touched js/mjs files>
npm run typecheck
node tools/i18n.mjs check --all --strict
```

The helper checks roster drift when relevant, runs matching media-free suites, release and media guards, shard
and docs tests, then verifies strict plugin checks. It does not rewrite source or refresh locks. Use `--base <ref>`
for earlier commits. Review detected tests and add repeatable `--test test/path.test.js` arguments for uncovered
areas such as match placement, protocol and UI. Missing installed media must be restored before strict verification.
A successful test run alone does not confirm media completeness. Keep full CI on GitHub unless investigating a
failure. Follow the Tier 3 golden rule for simulation edits.

When the user asks to commit/push/PR:

- Verify branch naming matches `AGENTS.md` (and never leave `package-lock.json` dirty unless dependencies intentionally
  changed).
- Follow `.github/pull_request_template.md`, list all `[ASSUMED]` points, separate local vs GitHub Actions check results
  with the head commit SHA, and attach before/after screenshots for visual changes.
- When first-party media changed, push a matching branch and open a cross-linked PR in
  `../miHoYo-Stronghold-Protocol-assets`; leave root `assets.lock.json` pinned to `main` until the assets PR merges,
  then sync it via `npm run assets:pull -- --local` (or `--tag <tag>`).
- When addressing PR review comments, verify every comment (inline + top-level) against the latest commit, re-run
  affected tests, and offer a concise reviewer reply summary.
