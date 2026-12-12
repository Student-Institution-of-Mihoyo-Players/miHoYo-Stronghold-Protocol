---
name: currency-wars-ui-qa
description: >-
  End-to-end visual QA, before/after screenshot comparison, and UI PR review runbook for MiHoYo-Stronghold-Protocol's
  Currency Wars / Astral Terminal interface. Use when verifying or reviewing UI restyles, CSS layers (`*-astral.css`),
  theme presets (`preset:classic` / `data-sp-official`), multi-language or mobile layouts, WCAG contrast, 404 asset
  fallbacks, Currency Wars reference fidelity, or preparing before/after PR screenshots.
---

# Currency Wars UI Visual QA & Review Workflow

Use this skill for both **UI authoring self-QA** (before `origin/main` vs after screenshots + Currency Wars reference
comparison) and **UI PR visual audits** (multi-language overflow, Classic preset contrast, `data-sp-official` layout
stability, no-assets fallback, and pixel-confirmed review findings).

Always follow [docs/UI-STYLE.md](../../../docs/UI-STYLE.md) for colour roles, presets, and layer contracts. Load the
detailed references on demand instead of guessing:

- Screen-to-harness mapping, Currency Wars reference index, seeding recipes, and safe `agent-browser` usage:
  [references/screen-matrix.md](./references/screen-matrix.md)
- CSS/token audit rules, multi-language/WCAG/404 failure checklist, and GitHub PR screenshot upload protocol:
  [references/visual-audit-checklist.md](./references/visual-audit-checklist.md)
- Reusable muted-Chrome capture & before/after worktree script:
  [scripts/capture.mjs](./scripts/capture.mjs)

> **Shell convention**: commands are written in Bash syntax. PowerShell equivalents are given inline where a command
> does not port (command substitution, `VAR=value` prefixes, `\` line continuations). `&&` chains require Bash or
> PowerShell 7+ (run them one by one under Windows PowerShell 5.1).

## 1. Workflow Router

### Route A — UI Authoring & PR Before/After QA

Use when you are implementing or revising UI/CSS/component changes on a branch.

1. **Sync Currency Wars reference screenshots (local only)**:
   - Run `node tools/fetch-references.mjs` to populate the gitignored `reference/currency-wars/prydwen/` folder and its
     `README.md` index.
   - Consult [references/screen-matrix.md](./references/screen-matrix.md) to match the screen you touched to its nearest
     `curr_*.webp` reference, then open both the reference and your capture to check field, type weight, shapes, and
     controls side by side.
2. **Run static CSS/token guards first** (fast failure before launching Chrome):
   - `node --test test/ui/theme-tokens.test.js`
   - Run every test that reads a stylesheet (Bash):
     `node --test $(grep -rlE "public/css|css/screens|components\.css|theme\.css|ui-theme\.css|devices\.css" test | grep -v e2e)`
   - PowerShell equivalent:
     ```powershell
     node --test (Get-ChildItem test -Recurse -File |
       Where-Object { $_.FullName -notmatch 'e2e' } |
       Select-String -List -Pattern 'public/css|css/screens|components\.css|theme\.css|ui-theme\.css|devices\.css' |
       ForEach-Object Path)
     ```
   - Run the screen's dedicated Astral unit test (if any), e.g. `test/ui/room-settle-astral.test.js`,
     `test/ui/loadout-astral.test.js`, `test/ui/menus-astral.test.js`, `test/ui/lobby-astral.test.js`,
     `test/ui/hud-astral.test.js`, `test/ui/prematch-astral.test.js`.
3. **Capture paired Before (`origin/main`) vs After screenshots**:
   - Use [scripts/capture.mjs](./scripts/capture.mjs) with `--before origin/main` so both builds render at the exact
     same viewport, locale, theme, and state while automatically symlinking gitignored assets into a temporary detached
     worktree and cleaning everything up on exit.
   - Apply the **Tiered QA Matrix** (Section 2).
4. **Inspect rendered PNGs visually**:
   - Open every key `before/` and `after/` PNG (and the matching `reference/currency-wars/` file) directly with
     `read_file`. Never rely on exit codes alone.
   - Verify zero console/page errors, zero clipped/overlapping labels, readable contrast in both Astral and Classic, and
     clean official-art gating.
5. **Run relevant `RENDER_E2E=1` browser test suite(s)** and deliver local artifacts (Section 5). PowerShell form:
   `$env:RENDER_E2E='1'; node --test test/ui/<suite>.browser.test.js; Remove-Item Env:RENDER_E2E`.

### Route B — UI PR Visual Audit & Review

Use when reviewing someone else's UI/restyle PR (for example, Astral screen layers, HUD changes, or modal updates).

1. **Read the diff, static tests, and PR screenshots first**:
   - Check CSS selectors against [references/visual-audit-checklist.md](./references/visual-audit-checklist.md)
     (`html:not([data-sp-official])` gate, `@supports` around `color-mix()`, `variantCollisions`, direct-child scoping
     against modal leaks, no `--text-dim` over translucent sky, no `!important` or `@keyframes`).
2. **Run targeted static + real-Chrome browser suites**:
   - Run the PR's Astral tests (`node --test ...`) and its `RENDER_E2E=1` browser suite (PowerShell:
     `$env:RENDER_E2E='1'; node --test test/ui/<suite>.browser.test.js; Remove-Item Env:RENDER_E2E`) when Chrome is
     installed.
   - Run [scripts/capture.mjs](./scripts/capture.mjs) across the Tiered QA Matrix (always including **English `en`** —
     the repo's first-visit default — plus **Classic** and **mobile `844×390`**, expanding to `ko`/`ja` + `xl`,
     `official`, and `--no-assets` where relevant).
3. **Pixel-confirm every candidate finding before reporting**:
   - Open the captured PNGs and measure real computed styles/bounding rects in Chrome.
   - **Drop any unconfirmed suspicion or false positive** before summarizing findings to the user.
4. **Local-first review handoff**:
   - Present concise severity-ranked findings (`P0`/`P1`/`P2` or `High`/`Medium`/`Low`), exact code references, and
     local PNG evidence paths under `.work/ui-qa/<run-id>/` to the user first.
   - Wait for explicit user approval before posting review comments or uploading attachments to GitHub.

## 2. Tiered QA Matrix

Run the **Core** combinations on every UI QA pass, and automatically add **Triggered Expansions** whenever the diff
touches the matching risk surface:

| Tier      | Trigger                                                   | Matrix                                                                                                                                            |
| --------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core      | Every UI change or UI PR review                           | `before` (`origin/main`) vs `after` (Route A); `astral` + `classic`; `en` + `zh`; `1280×720` (or `1600×900` for wide HUD/menus) + `844×390` phone |
| Expansion | Compact buttons, tabs, pills, or faceted diamond edges    | Add `--langs en,zh,ko,ja --text-sizes md,xl --check-overflow`                                                                                     |
| Expansion | `*-astral.css` layer, official-sprite gating, or layout   | Add `--themes astral,classic,official` and `--check-boxes <selectors>` (offset diff `<= 2 px`)                                                    |
| Expansion | Portrait/icon/button sprites, fallbacks, or `OfficialImg` | Run an extra pass with `--no-assets` (404 `/assets/` + service-worker bypass)                                                                     |
| Expansion | Both seasons affected (`act2autochess` & `act3autochess`) | Include both Covenant (`prep`) and Regulation (`prep-reg`, `info-check`, `room`) captures                                                         |

## 3. Automated Capture Script (`scripts/capture.mjs`)

Run from the repository root (reuses the repo's `puppeteer-core` with zero extra dependencies). The blocks below use
Bash line continuations (`\`); in PowerShell replace `\` with a backtick or write each invocation on one line:

```bash
# Paired before (origin/main) vs after on UI Kit and Prep HUD (Astral + Classic, en + zh, desktop + phone)
node .agents/skills/currency-wars-ui-qa/scripts/capture.mjs \
  --before origin/main \
  --screens uikit,prep,prep-reg \
  --themes astral,classic \
  --langs en,zh \
  --viewports 1280x720,844x390

# Multi-language + xl text overflow & no-assets 404 audit on Settlement / Result
node .agents/skills/currency-wars-ui-qa/scripts/capture.mjs \
  --screens settle,result,result-defeat \
  --themes astral,classic,official \
  --langs en,zh,ko,ja \
  --text-sizes md,xl \
  --viewports 1280x720,844x390 \
  --no-assets \
  --check-overflow

# Live app screens (Title, Lobby, Settings, Loadout, Stats, Room) with Official-vs-Astral box drift check
node .agents/skills/currency-wars-ui-qa/scripts/capture.mjs \
  --screens title,lobby,settings,loadout,stats,room \
  --themes astral,classic \
  --langs en,zh \
  --viewports 1600x900,844x390 \
  --check-boxes ".rs-top,.rs-exit,.rs-loadout,.rs-key,.rseat,.rs-foot,.rs-go.proto-start"
```

Outputs land in `.work/ui-qa/<timestamp>/` (Git-ignored and Prettier-ignored) with:

- `before/` and `after/` PNGs (matching filenames for side-by-side comparison),
- `manifest.json` (captured files, console/page errors, overflow hits, official-box diffs),
- `summary.md` (ready-to-review Markdown table formatted for PR descriptions).

For custom interactive flows (hover states, drag-and-drop, nested dialogs, multi-step modals), either pass
`--screens url:/dev/game-mock.html?...` or use `agent-browser` following the muted + strict-cleanup recipe in
[references/screen-matrix.md](./references/screen-matrix.md#4-safe-interactive-sessions-with-agent-browser).

## 4. Hard Guardrails

- **Always mute audio and tear down every process**: Headless Chrome MUST pass `--mute-audio` (and `muted: true` in
  `sp.pref.settings`). When using `agent-browser`, always pass `--args "--mute-audio"` and explicitly run
  `agent-browser --session <id> close` when finished — killing a shell does **not** kill detached `agent-browser`
  daemons. Verify no stray test servers, temporary git worktrees, or headless Chrome processes remain.
- **Never commit screenshots or reference images of other games**: Keep all QA captures under `.work/ui-qa/` (or `/tmp`)
  and keep Currency Wars references under gitignored `reference/currency-wars/`. Never attach `reference/currency-wars/`
  images to GitHub PRs or issues.
- **Never bypass anti-bot or CAPTCHA gates**: `tools/fetch-references.mjs` intentionally skips HSR Fandom wiki images
  behind bot protection. Never script around bot checks; if a wiki tutorial image is needed, let the user capture it
  manually into `reference/currency-wars/wiki/`.
- **No gameplay or balance changes on a UI PR**: Keep UI changes strictly scoped to presentation, tokens, and tests.
- **Never weaken tests or alter pinned layout boxes silently**: If a PR intentionally changes a pinned size, document
  why in the PR description and update tests only for that stated change.
- **Pixel-confirm findings before reporting**: Never file a visual or contrast bug from CSS inspection alone; verify it
  in rendered Chrome output (and drop false positives).
- **Local-first GitHub boundary**: Do **not** edit PR descriptions or post GitHub reviews automatically. Show local
  findings and screenshots first, then wait for explicit user approval.
- **PR screenshot upload contract** (when approved):
  - Check `gh --version` first — the repeatable `--attach` flag requires `gh >= 2.99.0` and works with `gh pr create`,
    `gh pr edit`, and `gh pr comment` (plus the `gh issue` equivalents). Local path references in the body (written as
    `./before/x.png`) are rewritten to the uploaded asset URLs; up to 50 files per invocation; `./x.png#caption` sets
    the alt text.
  - When updating a PR's visuals after review, replace the old `after` image references in the PR body instead of
    leaving stale screenshots behind.
  - If `gh < 2.99.0`, warn that `gh` needs an upgrade and provide exact local PNG paths. Inline review comments still
    cannot take attachments — evidence goes in a `gh pr comment --attach` session comment or a user-approved
    authenticated browser upload.

## 5. Verification Gate & Delivery Contract

Before reporting a UI QA pass complete:

1. **Static & contract checks** (run for any touched UI/CSS/doc files):
   - `node --test test/ui/theme-tokens.test.js`
   - Every stylesheet-reading test (Bash form; PowerShell form in Route A step 2):
     `node --test $(grep -rlE "public/css|css/screens|components\.css|theme\.css|ui-theme\.css|devices\.css" test | grep -v e2e)`
   - `npm run format:check && npx eslint <touched files> && npm run typecheck && node tools/i18n.mjs check --all --strict`
     (Bash / PowerShell 7+; under Windows PowerShell 5.1 run the four commands one by one)
   - `node --test test/docs-consistency.test.js test/docs-paths.test.js`
2. **Real-Chrome verification**:
   - Run relevant `RENDER_E2E=1 node --test test/ui/<suite>.browser.test.js` (when Chrome is present; PowerShell:
     `$env:RENDER_E2E='1'; node --test test/ui/<suite>.browser.test.js; Remove-Item Env:RENDER_E2E`).
   - Run `scripts/capture.mjs` for the affected screens and inspect the resulting PNGs directly.
   - Confirm `git status` is clean of untracked screenshots/worktrees and no background `node` / `agent-browser` /
     headless Chrome processes remain.
3. **Report structure**:
   - Exact screens, themes, locales, viewports, and flags checked.
   - Summary of visual comparison vs `origin/main` (Route A) and vs `reference/currency-wars/` (or severity-ranked
     pixel-verified findings for Route B).
   - Clickable paths to `.work/ui-qa/<run-id>/summary.md` and key PNGs.
   - Exact local test/check commands run and pass/fail summary (kept separate from GitHub Actions results with commit
     SHA when preparing PR updates following [.github/pull_request_template.md](../../../.github/pull_request_template.md)).
