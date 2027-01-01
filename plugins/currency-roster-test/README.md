# Currency Protocol roster test

All 60 characters now have standalone plugins. Enable `currency-roster-test` in a sandbox-enabled room for `act3autochess@V3_1` (规程·序列Ⅰ). The seven fixed reward plugins and `currency-protocol` are required. For the full shop also enable `hsr-kafka`, `hsr-imbibitor-lunae`, `hsr-aglaea`, `hsr-serval`, `hsr-blade`, `hsr-hanya`, `hsr-huohuo`, `hsr-acheron`, `hsr-tribbie`, `hsr-hyacine`, `hsr-cyrene`, `hsr-mortenax-blade`, `hsr-himeko-departure`, `hsr-waveflair-aventurine`, `hsr-aventurine`, `hsr-luocha`, `hsr-fu-xuan`, `hsr-jingliu`, `hsr-jiaoqiu`, `hsr-feixiao`, `hsr-rappa`, `hsr-the-dahlia`, `hsr-cipher`, `hsr-castorice`, `hsr-yao-guang`, `hsr-silver-wolf-lv999`, `hsr-trailblazer`, `hsr-natasha`, `hsr-bailu`, `hsr-yunli`, `hsr-sparkle`, `hsr-robin`, `hsr-firefly`, `hsr-sunday`, `hsr-the-herta`, `hsr-mydei`, `hsr-hysilens`, `hsr-evanescia`, `hsr-summeretto-robin`, `hsr-welt`, `hsr-topaz`, `hsr-jing-yuan`, `hsr-guinaifen`, `hsr-lingsha`, `hsr-march-test`, `hsr-fugue`, `hsr-black-swan`, `hsr-boothill`, `hsr-anaxa-test`, `hsr-cerydra`, `hsr-evernight-test`, `hsr-sparxie`, `hsr-pearl`.

[Xianzhou Fleet · 仙舟舰队](modules/bonds/xianzhou-fleet/README.md) deploys one Starskiff below the base for three distinct members. Drag equipment onto the dock during preparation. Losing the fifth member returns slot four, and deactivation returns all remaining equipment. The ship fires from off-board during combat. See `shared/starskiff.js` for provisional balancing.

In a test room, the host's test console has **赢得当前回合** (`winRound`) to settle the current round and proceed. This command is part of the shared test-room system, so it also works without this plugin.

`roster.json` is the reviewable source, transcribed from the **角色** and **羁绊** sheets of `崩坏：卫戍协议.xlsx`. The obsolete 工作表1 is excluded. LingSha (灵砂) is **2 cost**. Some rows follow the newer design archive instead of the workbook: 千冶•刃 is **3 cost**, Thousand Stars Guild (千星商会) has thresholds of 2, 3 and 5, and Counter (反击) has no members left. March 7th in the bond sheet maps to 三月七·存护. The source keeps the original IDs and 20/20/20 trait allocation for workbook validation. The standalone plugins supply their own stats, bonds and skills, including the four deployment choices for Imbibitor Lunae. 桂乃芬 and 三月七·存护 have their matching prep-end traits recorded in `traitDesc`, using the current `<休整期结束时>` terminology. Each character's `id` is stable across roster reorderings.

[Stellaron Hunters](../currency-protocol/modules/bonds/stellaron-hunters/README.md) follows the updated five-member design. Blade replaces Trailblazer in this faction. He is no longer a Counter (反击) member, in line with `hsr-blade`.

All character media comes from the standalone plugins. The Starskiff sprite comes from currency-protocol-0.1.21-assets.zip. All twenty-three bonds come from `currency-protocol` and keep their current effects, with activation thresholds adjusted to the design sheet. [Stellaron Hunters](../currency-protocol/modules/bonds/stellaron-hunters/README.md), [Little Giants](../currency-protocol/modules/bonds/little-giants/README.md) and Girls Band have their full effects. [Thousand Stars Guild](../currency-protocol/README.md#thousand-stars-guild-千星商会) counts distinct characters on the board and regular Bench. The test plugin supplies its own English description for 奇兽花园's five-member threshold; `currency-protocol` retains its six-member description when used alone.

The plugin hides both forms of all 141 original Arknights characters and redirects 15 fixed grants to the standalone versions of the same seven Tier V characters used by the previous test roster. The original data remains available to other mechanics.

Select a specific form by its full chess ID in the test console.

After changing `roster.json` in a source checkout, rebuild and verify:

```sh
node tools/build-currency-roster-test.mjs
node tools/build-currency-roster-test.mjs --check
node tools/plugin.mjs check currency-roster-test --strict
node --test test/plugins/currency-roster-core.test.js test/plugins/currency-roster-test.test.js
node tools/plugin.mjs pack currency-roster-test --zip
```
