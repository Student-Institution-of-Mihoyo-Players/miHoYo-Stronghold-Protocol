# Currency Protocol roster test

This room plugin supplies placeholders for the 35 characters of the 60-character design roster that have no plugin yet. Their names end in `[未实现]`. The other 25 come from their own plugins. Enable these in a sandbox-enabled room for the full roster: `hsr-kafka`, `hsr-imbibitor-lunae`, `hsr-aglaea`, `hsr-blade`, `hsr-hyacine`, `hsr-aventurine`, `hsr-feixiao`, `hsr-cipher`, `hsr-castorice`, `hsr-yao-guang`, `hsr-silver-wolf-lv999`, `hsr-trailblazer`, `hsr-natasha`, `hsr-sparkle`, `hsr-firefly`, `hsr-sunday`, `hsr-mydei`, `hsr-hysilens`, `hsr-welt`, `hsr-guinaifen`, `hsr-march-test`, `hsr-black-swan`, `hsr-anaxa-test`, `hsr-evernight-test`, `hsr-sparxie`. Select `currency-roster-test` in a room; its required `currency-protocol` plugin is included automatically. It currently supports the lobby's `act3autochess@V3_1` version (规程·序列Ⅰ).

[Xianzhou Fleet · 仙舟舰队](modules/bonds/xianzhou-fleet/README.md) deploys one Starskiff below the base for three distinct members. Drag equipment onto the dock during preparation. Losing the fifth member returns slot four, and deactivation returns all remaining equipment. The ship fires from off-board during combat. See `shared/starskiff.js` for provisional balancing.

In a test room, the host's test console has **赢得当前回合** (`winRound`) to settle the current round and proceed. This command is part of the shared test-room system, so it also works without this plugin.

`roster.json` is the reviewable source, transcribed from the **角色** and **羁绊** sheets of `崩坏：卫戍协议.xlsx`. The obsolete 工作表1 is excluded. LingSha (灵砂) is **2 cost**. March 7th in the bond sheet maps to 三月七·存护. The source keeps the original IDs and 20/20/20 trait allocation for workbook validation. Rows with `standalonePlugin` produce no test operators, traits or fixed rewards. When a character gets its own plugin, set that field and remove its `assets.chars` entry. The standalone plugins supply their own stats, bonds and skills, including the four deployment choices for Imbibitor Lunae. 桂乃芬 and 三月七·存护 have their matching prep-end traits recorded in `traitDesc`, using the current `<休整期结束时>` terminology. Each character's `id` is stable across roster reorderings.

The 35 placeholders use Honkai: Star Rail avatars, portraits and illustrations from `assets/art/<roster id>/`, declared in `assets.chars`. On the board each one is a sticker: a two-picture Spine model that sways, bounces in, lunges and shakes on attacks, jumps for its skill and tips over when defeated. Casting swaps in a second sticker for the 2.5 second skill clip, which attacks do not cut short; the placeholder skill itself is still instant. Hit frames equal the Lappland model (`char_140_whitew`), whose attack effects, sounds and voice are still borrowed. King Pom-Pom (帕姆王) has no portrait or splash art, so those two use a Pom-Pom sticker. The pictures stay out of Git: install `currency-roster-test-1.2.1-assets.zip`, or rebuild them with `build-art.py`, `build-stickers.py` and `build-spine.mjs` in `local-art/currency-roster-art/`. The plugin does not load without them. The Starskiff sprite comes from the required currency-protocol-0.1.21-assets.zip. Their stats and automatically cast skill are shared test values, not final character kits. The skill exists to exercise the `<释放技能时>` trait. All twenty-three bonds come from `currency-protocol` and keep their current effects, with activation thresholds adjusted to the design sheet. Ten-Thousand Stars, Stellaron Hunters, Little Giants and Girls Band only count members so far. The test plugin supplies its own English description for 奇兽花园's five-member threshold; `currency-protocol` retains its six-member description when used alone.

The test plugin hides both forms of the 141 original Arknights characters for this version and redirects 15 fixed character-grant references in strategies, choices and effects to test pieces of the same cost. The original records remain in the content data because the engine still references them in other mechanics; this plugin does not shrink the base `data/*.json` or the site's asset manifest. A production asset reduction needs a separate dependency audit and build profile.

Standalone plugins have separate character IDs. A roster character with its own plugin no longer has a placeholder, so it appears once in the shop. Combat roles come from the test roster combat settings or the standalone plugin. The legacy roster job only provides a fallback deployment position. Select the desired copy by its full chess ID in the test console.

After changing `roster.json` in a source checkout, rebuild and verify:

```sh
node tools/build-currency-roster-test.mjs
node tools/build-currency-roster-test.mjs --check
node tools/plugin.mjs check currency-roster-test --strict
node --test test/plugins/currency-roster-test.test.js
node tools/plugin.mjs pack currency-roster-test --zip
```
