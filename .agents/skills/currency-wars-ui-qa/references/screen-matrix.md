# Screen Matrix, References & Browser Seeding

## 1. Stronghold Protocol Screens to Harness, References & Tests

Run `node tools/fetch-references.mjs` to populate the gitignored `reference/currency-wars/prydwen/` directory (never
commit or upload these files). Use this map to pick the right capture targets, reference images, and browser tests:

| Area / PR Scope               | `capture.mjs` Screen IDs                                                          | Harness / Route                                                                      | Nearest Currency Wars Reference (`reference/currency-wars/`)                                         | Existing `RENDER_E2E=1` Browser Tests        |
| ----------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Shared design system / tokens | `uikit`                                                                           | `/dev/uikit.html`                                                                    | `prydwen/curr_2.webp`, `curr_4.webp`, `curr_7.webp`, `curr_22.webp`                                  | `test/ui/theme-tokens.test.js` (static)      |
| Match HUD (prep & layout)     | `prep`, `prep-reg`, `prep-shop`, `combat`                                         | `/dev/game-mock.html?shot=1&phase=PREP\|COMBAT`                                      | `prydwen/curr_2.webp`, `curr_8.webp`, `curr_10.webp`, `curr_18.webp`, `curr_19.webp`, `curr_21.webp` | `test/ui/hud-layout.browser.test.js`         |
| Match panels & popups         | `prep-detail`, `prep-bond`, `prep-drawer`, `settle`                               | `/dev/game-mock.html?shot=1&phase=PREP&variant=detail\|bond\|drawer`, `phase=SETTLE` | `prydwen/curr_7.webp`, `curr_11.webp`, `curr_16.webp`, `wiki/` (combat win rules, bond tiers)        | `test/ui/match-panels.browser.test.js`       |
| Pre-match flow & drafts       | `info-check`, `band-draft`, `sp-draft`                                            | `/dev/game-mock.html?shot=1&phase=INFO_CHECK\|BAND_DRAFT\|SP_DRAFT`                  | `prydwen/curr_14.webp`, `curr_15.webp`, `curr_17.webp`                                               | `test/ui/prematch.browser.test.js`           |
| Title & Lobby                 | `title`, `lobby`                                                                  | `/`                                                                                  | `prydwen/curr_4.webp`                                                                                | `test/ui/lobby-astral.browser.test.js`       |
| Lobby menus & dialogs         | `settings`, `version`, `media`, `achievements`, `guide`, `sweep`, `solo`, `team`  | `/` (lobby modals)                                                                   | `prydwen/curr_5.webp`, `curr_7.webp`, `curr_14.webp`, `curr_15.webp`, `curr_22.webp`                 | `test/ui/menus-astral.browser.test.js`       |
| Loadout & Statistics          | `loadout`, `loadout-deck`, `stats`                                                | `/` (loadout & stats views)                                                          | `prydwen/curr_5.webp`, `curr_7.webp`, `curr_8.webp`                                                  | `test/ui/loadout-astral.browser.test.js`     |
| Waiting Room & Settlement     | `room`, `result-intro`, `result`, `result-team`, `result-detail`, `result-defeat` | `/` (`room.create`), `/dev/game-mock.html?shot=1&phase=RESULT`                       | `prydwen/curr_4.webp`, `curr_14.webp`, `wiki/` (combat win rules, bond tiers)                        | `test/ui/room-settle-astral.browser.test.js` |

## 2. `/dev/game-mock.html` Query Parameters

Use `/dev/game-mock.html` whenever an in-match state is needed without playing a live match:

- `shot=1` — hides the floating dev switcher bar (always include for screenshots).
- `phase=` — `PREP`, `INFO_CHECK`, `BAND_DRAFT`, `BATTLE_CHECK`, `SP_DRAFT`, `COMBAT`, `UNITE`, `SETTLE`,
  `FINAL_ASSAULT`, `HIDDEN_CORE`, `RESULT`.
- `variant=` (comma-separated) — `reward`, `bounty`, `supply`, `shop`, `tactic`, `temp`, `frozen`, `dead`, `defeat`,
  `late`, `solo`, `popup`, `detail`, `drawer`, `info`, `pen`, `emote`, `settings`, `collapsed`, `bond`, `drag`,
  `leaker`, `unite`, `through`, `helper`, `overtime`, `drain`, `paused`, `funny`, `morph`, `harmony`.
- `version=` — omit for Covenant (`act2autochess`), or pass `regulation` / `act3autochess@V3_1` for Regulation.
- `stage=` — e.g. `act3autochess_m01` or `act2autochess_m01`.
- `render=` — `engine` (Pixi, default) or `fallback` (DOM board fallback when WebGL is unavailable).

Pass arbitrary combinations to `capture.mjs` via `--screens "url:/dev/game-mock.html?shot=1&phase=UNITE&variant=leaker"`.

## 3. Deterministic Browser Seeding Recipe

When driving `/` or `/dev/*.html` directly (in custom Puppeteer scripts or `agent-browser`), seed these values before
first paint so startup overlays and audio never interfere with screenshots:

```js
// Before navigation (page.evaluateOnNewDocument):
globalThis.__SP_ENTRY_FILM__ = 'off';
// Replace <APP_VERSION> with APP_VERSION from shared/constants.js
localStorage.setItem('sp.pref.release-seen.<APP_VERSION>', '1');
localStorage.setItem('sp.pref.lang', JSON.stringify('en')); // 'en' | 'zh' | 'ko' | 'ja' | 'zh-TW'
localStorage.setItem(
  'sp.pref.settings',
  JSON.stringify({
    muted: true,
    uiTheme: '', // '' = Astral (built-in), 'preset:classic' = Classic preset
    textSize: 'md', // 'sm' | 'md' | 'lg' | 'xl'
  }),
);
// Optional: jump straight past Title into Lobby
localStorage.setItem('sp.name', 'Doctor');
sessionStorage.setItem('sp.entered', '1');
```

- **Standalone `/dev/uikit.html`**: `uikit.js` does not load `settings.js`. To preview Classic or Official on
  `/dev/uikit.html`, apply the pack in-page via `applyThemeTo` from `/shared/uiTheme.js` with `CLASSIC_PACK` from
  `/shared/uiThemePresets.js` (`capture.mjs` handles this automatically).
- **No-assets 404 simulation**: Always call `await page.setBypassServiceWorker(true)` before intercepting `/assets/`
  with HTTP 404 — otherwise the service worker can serve cached `/assets/~hash/` responses past request interception.
- **Freeze animations before screenshotting**: Inject
  `*, *::before, *::after { animation: none !important; transition: none !important; }` and await `document.fonts.ready`
  so before/after frames are pixel-comparable.

## 4. Safe Interactive Sessions with `agent-browser`

Use `scripts/capture.mjs` first for repeatable matrix screenshots. When you need interactive clicks/drags with
`agent-browser`, follow these mandatory audio and teardown guards:

1. **Always mute Chrome audio** and use a unique session name:

   ```bash
   agent-browser --session ui-qa-after --args "--mute-audio" open "http://127.0.0.1:3000/?lang=en"
   agent-browser --session ui-qa-after set viewport 1280 720
   ```

2. **Always close every session explicitly** before finishing (do **not** rely on closing the shell — `agent-browser`
   daemons stay alive under PID 1 and will keep playing BGM indefinitely):

   ```bash
   agent-browser --session ui-qa-after close
   ```

3. **Verify zero lingering processes** after every QA session (Bash; PowerShell equivalent below):

   ```bash
   ps -eo pid,ppid,command | grep -E "agent-browser|Chrome for Testing|server/index\.js" | grep -v grep || true
   ```

   ```powershell
   Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'agent-browser|Chrome for Testing|server/index\.js' } | Select-Object ProcessId, CommandLine
   ```

## 5. Temporary `origin/main` Worktree Pattern

When capturing `before` manually (outside `capture.mjs`), mirror `.gitignore`'s symlink rules. The recipe below is
Bash-only (`ln -s`); on Windows/PowerShell prefer `capture.mjs --before origin/main`, which creates the worktree,
symlinks, and cleanup cross-platform:

```bash
git worktree add --detach .work/ui-qa-before origin/main
for p in node_modules public/vendor public/assets public/fonts .cache; do
  [ -e "$p" ] && ln -s "$PWD/$p" ".work/ui-qa-before/$p"
done
# Serve on a separate port, capture, then ALWAYS clean up:
git worktree remove --force .work/ui-qa-before
```

All five symlink paths (`/node_modules`, `/public/vendor`, `/public/assets`, `/public/fonts`, `/.cache`) are explicitly
ignored by `.gitignore` so the temporary worktree stays clean.
