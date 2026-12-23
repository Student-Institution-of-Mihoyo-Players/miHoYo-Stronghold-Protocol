> [!IMPORTANT]
> Select a change type and fill out the sections below. Write "None" if empty or "N/A" if not applicable. Chinese PRs and issues remain welcome (`欢迎使用中文或英文提交 PR`).

## Change Type

- [ ] fix: bug fix
- [ ] feature: new feature
- [ ] docs: documentation
- [ ] refactor: refactoring
- [ ] test: tests
- [ ] chore: maintenance

## Summary

> [!NOTE]
> Clearly state the problem, motivation, and scope.

- Description:
- Expected effect:
- Related Issue / PR:

## Asset Packages / 素材包

> [!IMPORTANT]
> Complete both lists for every PR. Write `None` in each empty list. A new version of an existing package counts as an update.
> 每个 PR 必须填写以下两项。某项没有变动时填写 `None`。已有素材包升级版本归入「更新」。

### Updated packages / 更新的素材包

<!-- List each existing package, old → new version, ZIP filename and what changed. 逐项列出已有素材包、旧版本 → 新版本、ZIP 文件名及改动内容。 -->

-

### New packages / 新增的素材包

<!-- List each new package, initial version, ZIP filename and contents. 逐项列出新增素材包、初始版本、ZIP 文件名及包含的素材。 -->

-

## Sources & Assumptions

> [!NOTE]
> For gameplay/rule changes, cite official data fields, PRTS / official game wikis, or in-game verification; list any unconfirmed details and how they were handled under `[ASSUMED]` here and in code comments.

- Sources:
- `[ASSUMED]`:

## Verification

> [!NOTE]
> Run targeted tests, `npm run ci`, and `npm run golden`, and record exact results (and why anything was skipped or not run). Explain any golden changes and scenarios; refactors must not change golden results, and intentional gameplay changes must run `npm run golden:update` in the same commit. Attach screenshots for UI changes.

- Verification method:
- Targeted tests:
- `npm run ci`:
- `npm run golden`:
- Golden changes:
- Screenshots / recordings:

## Applicability

- Not applicable:
- Reason:

## Checklist

> [!IMPORTANT]
> Final check: review your changes and only tick completed items.

- [ ] This PR covers a single topic
- [ ] I listed updated and new asset packages separately and wrote `None` for each empty list.
- [ ] Ran targeted tests, `npm run ci`, and `npm run golden`, and recorded exact results
- [ ] Updated docs alongside any rule changes and ran docs checks
- [ ] If touching an operator/character kit, only one character is changed and a checked Fidelity checklist is included
