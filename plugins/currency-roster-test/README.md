# Currency Protocol roster test

An independent room content plugin for the 60-character design roster. Select `currency-roster-test` in a room; its required `currency-protocol` plugin is included automatically. It currently supports the lobby's `act3autochess@V3_1` version (规程·序列Ⅰ).

In a test room, the host's test console has **赢得当前回合** (`winRound`) to settle the current round and proceed. This command is part of the shared test-room system, so it also works without this plugin.

`roster.json` is the reviewable source, transcribed from the **角色** and **羁绊** sheets of `崩坏：卫戍协议.xlsx`. The obsolete 工作表1 is excluded. LingSha (灵砂) is **2 cost**. March 7th in the bond sheet maps to 三月七·存护. The four styles listed for 丹恒•饮月 are recorded as optional design choices but are not assigned until a selection mechanic exists. Character traits use the agreed 20/20/20 template allocation. 桂乃芬 and 三月七·存护 retain their original matching prep-end trait text.

All 60 characters borrow normal Lappland (`char_140_whitew`) avatar, portrait and Spine art through `art.ref`; no art files are copied into this plugin. Their stats and automatically cast skill are shared test values, not final character kits. The skill exists to exercise the `<释放技能时>` trait. Eleven bonds without existing `currency-protocol` definitions have placeholder effects. The twelve existing bonds keep their current effects, with activation thresholds adjusted to the design sheet.

The test plugin hides the 141 original normal Arknights shop characters for this version and redirects 15 fixed character-grant references in strategies, choices and effects to test pieces of the same cost. The original records remain in the content data because the engine still references them in other mechanics; this plugin does not shrink the base `data/*.json` or the site's asset manifest. A production asset reduction needs a separate dependency audit and build profile.

After changing `roster.json` in a source checkout, rebuild and verify:

```sh
node tools/build-currency-roster-test.mjs
node tools/plugin.mjs check currency-roster-test --strict
node --test test/plugins/currency-roster-test.test.js
node tools/plugin.mjs pack currency-roster-test --zip
```
