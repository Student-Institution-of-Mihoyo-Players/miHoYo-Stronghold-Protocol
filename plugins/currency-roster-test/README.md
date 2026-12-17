# Currency Protocol roster test

[Xianzhou Fleet · 仙舟舰队](modules/bonds/xianzhou-fleet/README.md) deploys one Starskiff below the base for three distinct members. Drag equipment onto the dock during preparation. Losing the fifth member returns slot four, and deactivation returns all remaining equipment. The ship fires from off-board during combat. See `shared/starskiff.js` for provisional balancing.

An independent room content plugin for the 60-character design roster. Select `currency-roster-test` in a room; its required `currency-protocol` plugin is included automatically. It currently supports the lobby's `act3autochess@V3_1` version (规程·序列Ⅰ).

In a test room, the host's test console has **赢得当前回合** (`winRound`) to settle the current round and proceed. This command is part of the shared test-room system, so it also works without this plugin.

`roster.json` is the reviewable source, transcribed from the **角色** and **羁绊** sheets of `崩坏：卫戍协议.xlsx`. The obsolete 工作表1 is excluded. LingSha (灵砂) is **2 cost**. March 7th in the bond sheet maps to 三月七·存护. The four styles listed for 丹恒•饮月 are recorded as optional design choices but are not assigned until a selection mechanic exists. Character traits use the agreed 20/20/20 template allocation. 桂乃芬 and 三月七·存护 have their matching prep-end traits recorded in `traitDesc`, using the current `<休整期结束时>` terminology. Each character's `id` is stable across roster reorderings.

All 60 characters borrow normal Lappland (`char_140_whitew`) avatar, portrait and Spine art through `art.ref`; the Starskiff sprite comes from the required `currency-protocol` plugin. Install `currency-protocol-0.1.16-assets.zip` with the shared plugin asset installer for this release. Their stats and automatically cast skill are shared test values, not final character kits. The skill exists to exercise the `<释放技能时>` trait. Eight other bonds without existing `currency-protocol` definitions have placeholder effects. The fourteen existing bonds keep their current effects, with activation thresholds adjusted to the design sheet. The test plugin supplies its own English description for 奇兽花园's five-member threshold; `currency-protocol` retains its six-member description when used alone.

The test plugin hides both forms of the 141 original Arknights characters for this version and redirects 15 fixed character-grant references in strategies, choices and effects to test pieces of the same cost. The original records remain in the content data because the engine still references them in other mechanics; this plugin does not shrink the base `data/*.json` or the site's asset manifest. A production asset reduction needs a separate dependency audit and build profile.

Standalone character plugins can be enabled alongside this roster for individual kit tests. They have separate character IDs, so a character such as 长夜月 appears twice in the shop and can occupy two deployment slots; the one-per-character rule treats the two IDs independently. Where a standalone plugin and `roster.json` specify different professions, each copy keeps its own profession (for example, roster 海瑟音 is 近卫 while the standalone copy is 术士; roster 三月七·存护 is 重装 while the standalone copy is 近卫). Select the desired copy by its full chess ID in the test console. Disable the standalone plugin for roster-only balance tests.

After changing `roster.json` in a source checkout, rebuild and verify:

```sh
node tools/build-currency-roster-test.mjs
node tools/build-currency-roster-test.mjs --check
node tools/plugin.mjs check currency-roster-test --strict
node --test test/plugins/currency-roster-test.test.js
node tools/plugin.mjs pack currency-roster-test --zip
```
