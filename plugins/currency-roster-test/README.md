# Currency Protocol roster test

This room plugin supplies 55 test characters from the 60-character design roster. Enable `hsr-trailblazer`, `hsr-imbibitor-lunae`, `hsr-feixiao`, `hsr-castorice` and `hsr-black-swan` in a sandbox-enabled room for the five remaining characters. Select `currency-roster-test` in a room; its required `currency-protocol` plugin is included automatically. It currently supports the lobby's `act3autochess@V3_1` version (规程·序列Ⅰ).

[Xianzhou Fleet · 仙舟舰队](modules/bonds/xianzhou-fleet/README.md) deploys one Starskiff below the base for three distinct members. Drag equipment onto the dock during preparation. Losing the fifth member returns slot four, and deactivation returns all remaining equipment. The ship fires from off-board during combat. See `shared/starskiff.js` for provisional balancing.

In a test room, the host's test console has **赢得当前回合** (`winRound`) to settle the current round and proceed. This command is part of the shared test-room system, so it also works without this plugin.

`roster.json` is the reviewable source, transcribed from the **角色** and **羁绊** sheets of `崩坏：卫戍协议.xlsx`. The obsolete 工作表1 is excluded. LingSha (灵砂) is **2 cost**. March 7th in the bond sheet maps to 三月七·存护. The source keeps the original IDs and 20/20/20 trait allocation for workbook validation. Rows with `standalonePlugin` (003, 027, 031, 034 and 054) produce no test operators, traits or fixed rewards. The standalone plugins supply their own stats, bonds and skills, including the four deployment choices for Imbibitor Lunae. 桂乃芬 and 三月七·存护 have their matching prep-end traits recorded in `traitDesc`, using the current `<休整期结束时>` terminology. Each character's `id` is stable across roster reorderings.

[Stellaron Hunters](../currency-protocol/modules/bonds/stellaron-hunters/README.md) follows the updated five-member design. Blade replaces Trailblazer in this faction.

The 55 templates borrow normal Lappland (`char_140_whitew`) avatar, portrait and Spine art through `art.ref`; the Starskiff sprite comes from the required currency-protocol-0.1.17-assets.zip. Their stats and automatically cast skill are shared test values, not final character kits. The skill exists to exercise the `<释放技能时>` trait. All 23 bonds come from `currency-protocol`, with activation thresholds adjusted to the design sheet. [Thousand Stars Guild](../currency-protocol/README.md#thousand-stars-guild-千星商会) counts distinct characters on the board and regular Bench. The test plugin supplies its own English description for 奇兽花园's five-member threshold; `currency-protocol` retains its six-member description when used alone.

The test plugin hides both forms of the 141 original Arknights characters for this version and redirects 15 fixed character-grant references in strategies, choices and effects to test pieces of the same cost. The original records remain in the content data because the engine still references them in other mechanics; this plugin does not shrink the base `data/*.json` or the site's asset manifest. A production asset reduction needs a separate dependency audit and build profile.

Other standalone character plugins can be enabled alongside this roster for individual kit tests. They have separate character IDs, so a character such as 长夜月 appears twice in the shop and can occupy two deployment slots; the one-per-character rule treats the two IDs independently. Combat roles come from the test roster combat settings or the standalone plugin. The legacy roster job only provides a fallback deployment position. Select the desired copy by its full chess ID in the test console. Disable the standalone plugin for roster-only balance tests.

After changing `roster.json` in a source checkout, rebuild and verify:

```sh
node tools/build-currency-roster-test.mjs
node tools/build-currency-roster-test.mjs --check
node tools/plugin.mjs check currency-roster-test --strict
node --test test/plugins/currency-roster-core.test.js test/plugins/currency-roster-test.test.js
node tools/plugin.mjs pack currency-roster-test --zip
```
