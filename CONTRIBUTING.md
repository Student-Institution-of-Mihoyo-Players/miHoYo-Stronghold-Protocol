# Contributing

Issues are welcome for bug reports, rule corrections, and suggestions. The project is temporarily not accepting unsolicited external Pull Requests. This guide describes the workflow for the project team and invited contributors. Before editing code, skim [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the code map showing where each rule lives.

> [!NOTE]
> **Fork & Language Policy**: This fork adds _Honkai: Star Rail_ content through plugins on the engine and match backend inherited from [upstream Stronghold Protocol](https://github.com/sganggs/Stronghold-Protocol). Repository docs, code, comments, and agent workflows default to **English**, while **preserving full Chinese support** (both in-game UI/data and for Chinese-speaking contributors and PRs).

## 1. Development Setup

Requires Node.js 22 or 24 (the versions tested in CI).

```bash
git clone https://github.com/Student-Institution-of-Mihoyo-Players/MiHoYo-Stronghold-Protocol.git
cd MiHoYo-Stronghold-Protocol
npm ci             # postinstall copies pixi / preact / three to public/vendor
npm run setup      # downloads art / audio (optional for running unit/sim tests)
npm run dev        # starts server with node --watch at http://localhost:3000
```

`npm run doctor` checks your Node version, assets, and ports. Official game tables download into `.cache/gamedata/` via `tools/build-data.mjs` (only needed when rebuilding `data/*.json`).

## 2. Running Tests

Run the relevant tests while iterating. GitHub Actions runs the full CI and Golden comparisons on every PR (watch them with `gh pr checks <n> --watch`); run them locally to investigate a failure, or when you have no CI.

```bash
node --test test/content/op_siege.test.js
node --test test/docs-consistency.test.js test/docs-paths.test.js
npm run ci
npm run golden
```

Use `npm run ci -- --list` to see the steps, `--only lint,test` to select steps, or `--keep-going` to collect all failures. The CI guide covers GitHub workflows, Python checks, and running or reweighing shards. [CI guide](docs/CI.md)

Browser tests are off by default and require local Chrome (`CHROME_PATH` if non-standard):

```bash
SP_E2E=1 node --test test/ui/mock.e2e.test.js               # UI E2E (no art assets needed)
SP_REAL_E2E=1 node --test test/ui/real.e2e.test.js          # Full match E2E (requires downloaded assets)
RENDER_E2E=1 node --test 'test/render/*.browser.test.js'    # Renderer tests
SIM_E2E=1 node --test 'test/sim/*.browser.test.js'          # In-browser combat determinism tests
```

After modifying `server/sim/`, verify bit-exact parity across browser engines: `node tools/sim-check.mjs` traces the golden battle corpus in Node, and `/dev/sim-check.html` replays it in any browser (or `--engines chromium,firefox,webkit` headless). Mismatches pinpoint the first diverging window and state/snapshot field (`--diff`). Remember to regenerate the reference manifest when changing engine code, data, or scenarios; empty filters, incomplete runs, or errors count as failures. See `docs/SIM.md` §11 ("Tools").

**Golden Results** ([test/golden/README.md](test/golden/README.md)): refactors must never alter `test/golden/*.json`; intentional gameplay changes must run `npm run golden:update` in the same commit and document every moved scenario and why.

## 3. Fidelity Rules

Implement Honkai characters and gameplay from the design team’s approved specs. Keep the existing _Arknights_ modes faithful to their official sources:

- **Sources**: official data tables (`.cache/gamedata/excel/`: `character_table`, `skill_table`, `uniequip_table` / `battle_equip_table`, `activity_table`'s `act2autochess`, `enemy_database`, stage files) and [PRTS](https://prts.wiki/) (operator pages, skill/talent notes, Stronghold Protocol pages). Pull numbers from `blackboard` fields rather than memory, and attach official screenshots or recordings in Issues/PRs when helpful.
- **`[ASSUMED]`**: details not settled by any source should take the simplest faithful approach and be marked `[ASSUMED]` in both code comments and the PR description. Maintainer rulings are noted as `"the owner's decision of YYYY-MM-DD"`. Intentional deviations from official behavior require maintainer sign-off and are recorded by the design team.
- **Copyright**: never paste long copyrighted skill/story text into code, docs, or PRs — quote briefly and cite the source. Never commit game art/audio files (`public/assets/` is gitignored).
- **Data**: never hand-edit `data/*.json`. Modify `tools/build-data.mjs`, regenerate with `node tools/build-data.mjs --offline`, and diff the JSON to confirm only the intended fields changed.

For host integration, see [the network protocol](docs/PROTOCOL.md), [rendering](docs/RENDER.md), and [the extracted VFX format](docs/VFX-FORMAT.md).
The [March 7th plugin](plugins/hsr-march-test/README.md) shows the content plugin layout.

Keep implementation contracts in the engineering guides and approved gameplay specs with the design team.
Keep machine-readable Arknights host inputs in [sources/arknights/](sources/arknights/README.md).
Cite the exact historical revision when an older design decision or measurement explains current code.

## 4. Commits & Pull Requests

- Use `[author]/[work-done-by-branch]` for branch names, with your chosen user ID as the author. For AI-assisted work,
  give the assistant your ID once. It can remember the ID in context or in the Git-ignored `.work/branch-author` file.
- PR titles use `type: description`, for example `feat: add March7th plugin`. Accepted types are `fix`, `docs`,
  `feat`, `refactor`, `test`, and `chore`. The check also accepts `bug` and `feature`, optional scopes
  such as `fix(ui)`, and the Chinese colon `：`. The description must contain text.
- Keep one topic per PR, and one operator/character per kit PR for clean review.
- Commit messages: a single concise line describing what changed (English or Chinese) with any issue number, e.g. `Yu S2 casts with an enemy on its x-1 (#32)`. Do not add `Co-Authored-By:` or `Generated with …` trailers. Merged PRs are credited in `CHANGELOG.md`.
- Fill out the [PR template](.github/pull_request_template.md) for every PR description (including drafts prepared in chat): select one change type, keep all sections, write `None` or `N/A` where inapplicable, and only tick completed boxes. UI changes carry before/after screenshots in the PR description itself (`gh pr edit <n> --body-file pr.md --attach ./x.png`); never commit them. Keep local and GitHub Actions results apart.
- Keep docs synced with rule changes: `docs/SIM.md`, `docs/META.md`, `docs/DATA.md`, etc. Run `node --test test/docs-consistency.test.js test/docs-paths.test.js` afterward.
- JavaScript uses **two-space indentation** — no Tabs. Repository files are checked with Prettier (`npm run format:check`, auto-fix with `npm run format`).
- Battle settlement: content kits call settlement operations directly on `battle` (`dealDamage`, `dealElementDamage`, `dealHPLose`, `heal`, `healElement`) and import shared helpers only from `server/sim/attack.js`, never from internal `server/sim/attack/` files (enforced by ESLint). See [server/sim/AGENTS.md](server/sim/AGENTS.md) and `docs/SIM.md` §4.
- **Language & i18n**: code, comments, and primary documentation use English; contributor notes and PRs may also use Chinese. Player-facing strings use Chinese msgids wrapped in `t('…')` so `public/i18n/en.json` and all shipped packs (`zh`, `en`, `ja`, `ko`, `zh-TW`) stay compatible ([docs/I18N.md](docs/I18N.md)).
- Adding a new UI language requires only adding a file under `public/i18n/` (`node tools/i18n.mjs template <code>`, translate, `node tools/i18n.mjs check <code>` — see [docs/I18N.md](docs/I18N.md) "Adding a language" and [docs/PACKS.md](docs/PACKS.md)).
- Submitted code is licensed under `GPL-3.0-or-later`. Keep the project strictly non-commercial — no ads, paid features, or monetization.

## 5. Adding an Operator / Character Kit

An operator kit is a generic `charId` skill library: the normal and elite shop chess of that operator use it, and a plugin that opts into `officialKit()` can use it too (see `"How to add an operator kit"` in [server/sim/content/kits/README.md](server/sim/content/kits/README.md)):

1. Check the operator's generated records in `data/chess.json` (normal and elite) against official tables and PRTS.
2. Create `server/sim/content/kits/ops/op-<codename>.js` (`codename` = `charId` without `char_<n>_`), default-exporting `{ [charId]: … }`.
3. Register the filename in `OPERATOR_KIT_FILES` in `server/sim/content/kits/index.js`.
4. Add unit tests in `test/content/op_<codename>.test.js` (matching `test/content/op_siege.test.js` across forms, modules, and skills); `test/fixtures/operator-kits-data.json` holds the frozen forms the kit tests compose. Run `node --test test/content/kits_layout.test.js` and `npm run golden:update` (only the scenarios that field the operator should change).
5. Include the checked Fidelity checklist from `server/sim/content/kits/README.md` in your PR.

The 75 `ops/op-*.js` kit files remain the generic operator skill library; improvements follow the same checklist (see GitHub issue #136).

---

## 中文说明

欢迎使用中文或英文提交 Issue，报告问题、规则差异或提出建议。项目暂时不接受未经邀请的外部 Pull Request。本指南供项目团队和受邀贡献者使用。

- 修改代码前请先阅读 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)；JavaScript 使用 2 空格缩进，不得改变非玩法重构的 Golden 结果。
- 本项目主文档已切换为英文默认，但**完整保留简体中文支持**（UI 语言包 `zh`、官方中文数据及中文 Issue / PR 贡献流程）。界面字符串仍使用中文原文作为 `t('…')` 的 msgid 键，并同步维护 `public/i18n/en.json`。
- 代码以 `GPL-3.0-or-later` 发布，严禁任何商业变现功能，亦不得提交游戏美术/音频素材（`public/assets/`）。
