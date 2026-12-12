# Visual Audit Checklist & PR Screenshot Upload Protocol

Use this checklist during both **Route A (Self-QA)** and **Route B (UI PR Visual Review)**. Every item below reflects
real regressions caught in prior Currency Wars overhaul PRs (#9–#41).

## 1. CSS & Theme Layer Static Audit

Before inspecting pixels, verify the stylesheet contract (see [docs/UI-STYLE.md](../../../../docs/UI-STYLE.md)):

- **Role tokens only**: No repeated hex/rgb literals that duplicate a `:root` role (`test/ui/theme-tokens.test.js`).
  Text roles paint text/marks only; surface roles paint backgrounds/panels only.
- **Channel twins**: Translucency uses `rgb(var(--<role>-rgb) / <alpha>)`, not hardcoded `rgba(...)` or ungated
  `color-mix()`.
- **`@supports` around `color-mix()`**: Every `color-mix()` must sit inside
  `@supports (color: color-mix(in srgb, red 50%, blue))` with a plain fallback above it (`ungatedColorMix()` in
  `test/helpers/astralLayer.js`).
- **Official-art gate**: Every rule in `public/css/screens/*-astral.css` must be prefixed with
  `html:not([data-sp-official]) ` so an official-art theme restores the original look cleanly.
- **No `!important` or `@keyframes`** inside `*-astral.css` (except documented inline-image exceptions).
- **Variant collision check**: Run `variantCollisions()` from `test/helpers/astralLayer.js` — the `html:not(...)` gate
  adds specificity and can silently clobber base modifiers (`.is-off`, `.is-ready:disabled`, `.btn--primary`, etc.).
- **No selector leaks into nested modals**: Scope top-bar bare-icon rules with direct-child combinators (e.g.
  `.rs-tools > .btn:not(:disabled):not(.btn--primary)` instead of `.rs-tools .btn`), otherwise a modal rendered inside
  the toolbar inherits transparent buttons.
- **No season specificity bloat**: Avoid stacking `[data-season='act3autochess']` on buttons in ways that outrank
  `:disabled` or `.is-ready:disabled`.
- **No `--text-dim` over translucent sky**: `--text-dim` regularly drops below WCAG 4.5:1 on the cosmic violet sky;
  lift muted labels to `--text-md` or `--text-lo` and verify in both Astral and Classic.

## 2. Real-Chrome Pixel & Layout Audit

Inspect rendered PNGs and live DOM measurements across the Tiered QA Matrix:

1. **Multi-language & `textSize: 'xl'` label fit**:
   - Check **English (`en`, first-visit default)**, **Chinese (`zh`)**, and — for tight buttons/tabs/pills with faceted
     or diamond edge art — **Korean (`ko`)** and **Japanese (`ja`)** at both `md` and `xl`.
   - Confirm text stays clear of left/right diamond ornaments (`::before` / `::after`), icons, and container borders
     (real regression caught on `.sbtn--primary` in PR #41 where English `< Back to Alliance` overlapped side diamonds).
2. **Classic preset (`preset:classic`) parity & WCAG 4.5:1 contrast**:
   - Inspect every restyled screen in `preset:classic`, not just Astral.
   - Check text contrast over composited surfaces (dark glass over cosmic sky bloom, accent gradient stops, tier badges,
     defeat crimson vs victory gold washes, disabled buttons, disconnected-player tags).
3. **Layout box stability (`html[data-sp-official]` toggle)**:
   - Compare matched element offset boxes (`left`, `top`, `width`, `height`) with `data-sp-official` ON vs OFF at
     desktop (`1280×720` / `1600×900`) and phone (`844×390`).
   - Flag any drift `> 2 px` unless intentionally documented in the PR description.
4. **Asset-backed vs No-assets (404 `/assets/`) parity**:
   - Run a pass with `--no-assets` (HTTP 404 for `/assets/` + service worker bypass).
   - Confirm fallback initials/glyphs, `NO INFO` placeholders, inactive bond chips, and fallback buttons remain readable
     in both Astral and Classic.
5. **Zero leftover official Arknights chrome in Astral look**:
   - Confirm official sprites, season logos, event ships/radars, and decorative captions like `RHODES ISLAND` are gated
     behind `useOfficialLook()` or hidden cleanly under Astral (while returning properly when `data-sp-official` is set).
6. **Currency Wars fidelity check**:
   - Place the `after/` screenshot beside the matching image in `reference/currency-wars/prydwen/` (or `wiki/`).
   - Ask whether a Currency Wars player would recognize the screen's field, glass/slab contrast, type weight, faceted
     pills/diamonds, and rarity/cost accents without being told.
7. **False-positive filter (mandatory for Route B reviews)**:
   - Never report a visual, overlap, or contrast defect based solely on reading CSS source.
   - Reproduce it in headless Chrome, inspect the rendered PNG and computed values, and drop any item that does not
     actually manifest on screen.

## 3. GitHub PR Screenshot Upload Protocol

Follow `AGENTS.md` strictly when preparing or uploading screenshots (only after explicit user approval):

### A. Uploading Before/After Screenshots to Your Own PR Body

1. **Check `gh` version first** (the repeatable `--attach` flag requires `gh >= 2.99.0` and works with `gh pr create`,
   `gh pr edit`, and `gh pr comment`; up to 50 files per invocation):

   ```bash
   gh --version
   ```

   - If `gh < 2.99.0`, tell the user `gh` needs an upgrade (e.g. `brew upgrade gh`) and provide the exact local paths
     under `.work/ui-qa/<run-id>/` instead of committing screenshots.

2. **Prepare the PR body file** (e.g. `.work/ui-qa/<run-id>/pr-body.md`) referencing local relative paths like
   `./.work/ui-qa/<run-id>/before/...png` and `./.work/ui-qa/<run-id>/after/...png` in a side-by-side table:

   ```markdown
   | Screen | Before (`main`) | After (Astral) | After (Classic) |
   | --- | --- | --- | --- |
   | Prep HUD (`1280×720`, `en`) | ![before](./.work/ui-qa/<run>/before/prep__astral__en__md__1280x720-desktop.png) | ![after](./.work/ui-qa/<run>/after/prep__astral__en__md__1280x720-desktop.png) | ![classic](./.work/ui-qa/<run>/after/prep__classic__en__md__1280x720-desktop.png) |
   ```

3. **Upload and rewrite references atomically**:

   ```bash
   gh pr edit <PR_NUMBER> \
     --body-file .work/ui-qa/<run-id>/pr-body.md \
     --attach ./.work/ui-qa/<run-id>/before/prep__astral__en__md__1280x720-desktop.png \
     --attach ./.work/ui-qa/<run-id>/after/prep__astral__en__md__1280x720-desktop.png \
     --attach ./.work/ui-qa/<run-id>/after/prep__classic__en__md__1280x720-desktop.png
   ```

   `--attach` is available at PR creation too, so first-time UI PRs can carry before/after screenshots from the start:

   ```bash
   gh pr create --title "<type>: <summary>" --body-file ./.work/ui-qa/<run-id>/pr-body.md \
     --attach ./.work/ui-qa/<run-id>/before/prep__astral__en__md__1280x720-desktop.png \
     --attach ./.work/ui-qa/<run-id>/after/prep__astral__en__md__1280x720-desktop.png
   ```

4. **Revising screenshots after review**:
   - When the UI changes after review feedback, **replace** the previous `after` URLs in the PR body with the new
     captures — never leave outdated screenshots alongside new ones.

### B. Attaching Evidence Images to a PR Review (Route B)

- `gh pr edit --attach` edits a PR's description body; `gh pr comment --attach` posts a session comment with
  attachments. Neither attaches to inline review comments.
- Present findings and local PNG paths under `.work/ui-qa/<run-id>/` to the user for approval first.
- If the user asks to upload screenshots into a GitHub review body:
  - Either use the user's already-authenticated browser session on GitHub's PR review UI to upload attachments into
    `github.com/user-attachments/assets/...` (pause and ask the user to log in if unauthenticated — never touch or bypass
    auth/CAPTCHA gates), or
  - Hand the user the exact local paths and ready-to-paste Markdown if browser upload is unavailable.
- Never commit PNGs or upload any image from `reference/currency-wars/` to GitHub.
