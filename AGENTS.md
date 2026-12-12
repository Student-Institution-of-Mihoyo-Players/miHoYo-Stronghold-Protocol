# AGENTS.md

Entry point for AI coding assistants (Codex, Claude Code, Cursor, Copilot …) working on this repository. It only
indexes the existing documents and their hard rules; when this file and a linked document disagree, the document wins.
Human contributors: [CONTRIBUTING.md](CONTRIBUTING.md) is the same material in full.

## What this is

A non-commercial browser remake originally built for Arknights「卫戍协议：盟约」(_Stronghold Protocol: Alliance_): a Node.js server (economy, rounds, rooms) and a deterministic battle sim shared by the server and the browser.

This fork (`MiHoYo-Stronghold-Protocol`) is evolving into a **MiHoYo / Honkai: Star Rail** edition of Stronghold Protocol — reusing most of the deterministic battle simulation engine and match/economy backend while adding Honkai: Star Rail characters, abilities, effects, and related content. Existing Arknights modes and mechanics aim to stay faithful to the official mode unless intentionally adapted for the fork.

**The interface** is being overhauled in a series of focused PRs ([docs/UI-STYLE.md](docs/UI-STYLE.md) §4). It keeps
Stronghold Protocol's proven layout and information, and it looks like Honkai: Star Rail's Currency Wars. The built-in
look _Astral Terminal_ is native, not a skin. The original look survives as the colour-only _Classic_ preset. Menus
for the new version are not final, so every UI change has to stay easy to change: colours through role tokens, shapes
through shape tokens, screens through the shared components.

## Read first

1. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — the code map: where things live, data flow, golden results,
   import boundaries, where common changes start.
2. The design team owns Honkai character kits, balance, and gameplay design. Use its approved specs when implementing plugin content.
   Start with the [plugin guide](docs/PLUGIN-GUIDE.md), [plugin reference](docs/PLUGINS.md), and [March 7th example](plugins/hsr-march-test/README.md).
3. The reference for the part you touch: [docs/SIM.md](docs/SIM.md) (battle engine API, hooks, test harness),
   [docs/META.md](docs/META.md) (match flow and economy), [docs/PROTOCOL.md](docs/PROTOCOL.md) (network and client combat),
   [docs/RENDER.md](docs/RENDER.md) (rendering and asset integration), [docs/DATA.md](docs/DATA.md) (generated data),
   [docs/I18N.md](docs/I18N.md) (interface strings), [docs/UI-STYLE.md](docs/UI-STYLE.md) (the look: colour roles, presets), `server/sim/content/kits/README.md` (operator kits).
4. Before editing battle simulation code, read [server/sim/AGENTS.md](server/sim/AGENTS.md) for a short settlement API usage guide.
5. [docs/CI.md](docs/CI.md) — the CI jobs, the test-sharding contract (`ci-shards.json`), how to re-weigh it, the
   timeout policy, and the ways a CI measurement lies.

## Hard rules

- **Formatting.** Use two spaces for JavaScript indentation; do not introduce Tab indentation. Code and repository files are formatted with Prettier (`npm run format` / `npm run format:check`, configured by `.prettierrc.json` and `.prettierignore`).
- **Official first.** For the existing Arknights modes, rules come from the official data tables (`.cache/gamedata/excel/` after setup) and
  [PRTS](https://prts.wiki/). A detail no source settles is implemented the simplest way and marked `[ASSUMED]` in the
  code and the PR. Deliberate deviations from the official mode are the maintainer's decision only.
- **Determinism.** `server/sim/` is plain ESM that runs in Node and in browsers: no Node APIs, no `Math.random`, no
  clocks, and no engine-approximated Math functions (use `server/sim/detmath.js`; ESLint and
  `test/sim/detmath.test.js` enforce it).
- **Golden results.** A refactor must not change `test/golden/*.json`. An intended gameplay change runs
  `npm run golden:update` in the same commit, and the commit / PR names every moved scenario and why
  ([test/golden/README.md](test/golden/README.md)).
- **Generated data.** Never hand-edit `data/*.json`: change `tools/build-data.mjs` and regenerate.
- **No game art in git.** `public/assets/` is ignored; never commit extracted or downloaded game files.
- **Plugin media.** Before creating or updating a plugin, read [the plugin author instructions](plugins/AGENTS.md)
  and [plugin asset locations](docs/PLUGINS.md#plugin-asset-locations). Keep plugin-owned runtime media inside its
  plugin folder. For first-party plugins, keep the media Git-ignored, package it as `<id>-<version>-assets.zip`
  matching `plugin.lock.json` (`npm run package:plugin-assets -- <id>`), and install it via the unified hash-verified
  flag `npm run setup -- --plugin-assets <zip|dir>` (never document manual `unzip` without hash verification or add new
  per-plugin `--<name>-assets` flags).
- **Language.** Repository documentation, PRs, and agent defaults use **English** while **preserving full Chinese support** (both in-game UI/data packs and for Chinese-speaking contributors and agents).
- **Interface look.** Follow [docs/UI-STYLE.md](docs/UI-STYLE.md):
  - A colour is a role token on `:root`, never a literal that repeats one.
  - A text role never paints a surface, and a surface role never paints text.
  - A new role gets a Classic value and goes in `THEME_TOKENS` and in `schemas/plugin.schema.json`.
  - A restyle changes colour, material and type, not the sizes that tests pin, unless the PR says why.
  - `test/ui/theme-tokens.test.js` checks all of this.
  - No gameplay or balance change rides on a UI PR.
- **Interface strings** go through `t('…')` (using Chinese msgids as source keys), with entries in every pack under `public/i18n/`
  (`node tools/i18n.mjs check --all --strict`). The UI defaults to English on first visit and prompts players to choose a language via the startup language picker.
- **Docs follow the code.** Update the engineering reference when implementation contracts change. The design team records gameplay decisions separately. Run `node --test test/docs-consistency.test.js test/docs-paths.test.js`.
- **Branch names and PR titles.** Name branches `[author]/[work-done-by-branch]` using the current user's chosen ID as
  the author. Ask once per user if their ID is unknown. Keep the ID in conversation context or in the Git-ignored
  `.work/branch-author` file for that user. Never commit the ID as a branching preference or use the agent or harness
  name as the author. Use `[PR-type]: [work done by PR]` for PR titles, for example `feat: add March7th plugin`.
- **Git identity.** If GitHub refuses a push with GH007 (email privacy), commit with the account's
  `<id>+<login>@users.noreply.github.com` address as author _and_ committer:
  `GIT_COMMITTER_EMAIL=<noreply> git -c user.email=<noreply> commit …`. A rebase rewrites the committer, so rebase with
  the same variables and `--force-rebase`. Push a rebased branch with `--force-with-lease=<branch>:<old sha>`.
- **Commits and PRs**: one topic per PR; a one-line message of what changed (Chinese or English) with the issue number;
  no attribution trailers (`Co-Authored-By:`, `Generated with …`). Follow the [PR template](.github/pull_request_template.md)
  for every PR description, including drafts prepared in chat. The PR description states what, why, the sources,
  the `[ASSUMED]` points, the tests you ran (paste the summary lines) and the golden moves. No ads, payments or other
  monetisation — the project stays non-commercial.
- **Screenshots in UI PRs.** Every PR that changes what players see carries before (`main`) and after screenshots in
  the PR description itself, at the same viewport and screens. A comment in chat is not enough, because reviewers
  can't see it. Where a preset is affected, add the Classic look too.
  - Upload with `gh pr edit <n> --body-file pr.md --attach ./after/x.png …` (gh ≥ 2.99.0; `--attach` also works on
    `gh pr create` and `gh pr comment`). It rewrites each image reference to `./after/x.png` in the body file to the
    uploaded asset.
  - If uploading is impossible, give the maintainer the local paths.
  - Never commit screenshots, or reference images of other games.
  - When a PR's look changes after review, replace its after images in the body; don't leave the old ones there.
- **Look like the real Currency Wars.** Before restyling a screen, run `node tools/fetch-references.mjs` and open the
  gitignored `reference/currency-wars/` (its README indexes the screens). Compare your screen side by side with the
  nearest Currency Wars screen and ask whether a Currency Wars player would recognise it without being told. Colour
  tweaks on Stronghold Protocol's chrome are not enough: match the field, the type weight, the shapes and the controls.
  - Repeatable shots: `/dev/uikit.html` (every component, built-in look only) and `/dev/game-mock.html?shot=1&phase=PREP`
    (the match HUD). For "before", serve a temporary `origin/main` worktree, with the ignored `public/` assets
    symlinked in, on another port.
- **Merging is the maintainer's.** Never merge, enable auto-merge or bypass branch protection. Keep an open PR
  mergeable when `main` moves: rebase and run the targeted tests again.

## Verify

Locally, run the targeted tests of what you touched and the quick static checks. GitHub Actions runs the full CI and
golden suites on the PR; don't repeat them locally unless a failure needs it.

```bash
node --test test/<area>/<file>.test.js      # targeted
npm run format:check; npx eslint <touched files>; npm run typecheck; node tools/i18n.mjs check --all --strict
node --test test/docs-consistency.test.js test/docs-paths.test.js
# a stylesheet change: every test that reads a stylesheet (many pin exact CSS text)
node --test $(grep -rlE "public/css|css/screens|components\.css|theme\.css|ui-theme\.css|devices\.css" test | grep -v e2e)
```

Then push and watch the checks with `gh pr checks <n> --watch`.

- **A check fails.** Read the job log with `gh run view --job <id> --log-failed`, or `--log` when that comes back empty.
  Reproduce the failure with a targeted test, and push the fix.
- **A shard's job hits its time limit after its tests passed.** Compare its timings with an earlier passing run, then
  re-run only that job (`gh run rerun <run> --failed`).
- **Never** weaken a test, raise a limit, or regenerate golden results to make a check pass.

In the PR description, keep local results and GitHub Actions results apart, and name the head commit each one ran on.
`npm run ci` (tools/ci.mjs) and `npm run golden` remain the local equivalents, for investigating a failure.

Browser suites are off by default and need Chrome: `SP_E2E=1` (UI), `SP_REAL_E2E=1` (real match, needs assets),
`RENDER_E2E=1`, `SIM_E2E=1` — see CONTRIBUTING.md §2. Battle tests are easiest with the helpers described in
docs/SIM.md (the test harness section) and the patterns in `test/content/op_siege.test.js`.
