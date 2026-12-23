# Currency Protocol roster test

This room plugin supplies 55 test characters from the 60-character design roster. Enable `hsr-trailblazer`, `hsr-imbibitor-lunae`, `hsr-feixiao`, `hsr-castorice` and `hsr-black-swan` in a sandbox-enabled room for the five remaining characters. Select `currency-roster-test` in a room; its required `currency-protocol` plugin is included automatically. It currently supports the lobby's `act3autochess@V3_1` version (规程·序列Ⅰ).

[Xianzhou Fleet · 仙舟舰队](modules/bonds/xianzhou-fleet/README.md) deploys one Starskiff below the base for three distinct members. Drag equipment onto the dock during preparation. Losing the fifth member returns slot four, and deactivation returns all remaining equipment. The ship fires from off-board during combat. See `shared/starskiff.js` for provisional balancing.

In a test room, the host's test console has **赢得当前回合** (`winRound`) to settle the current round and proceed. This command is part of the shared test-room system, so it also works without this plugin.

`roster.json` is the reviewable source, transcribed from the **角色** and **羁绊** sheets of `崩坏：卫戍协议.xlsx`. The obsolete 工作表1 is excluded. LingSha (灵砂) is **2 cost**. March 7th in the bond sheet maps to 三月七·存护. The source keeps the original IDs  for workbook validation. Rows with `standalonePlugin` (003, 027, 031, 034 and 054) produce no test operators, traits or fixed rewards. The standalone plugins supply their own stats, bonds and skills, including the four deployment choices for Imbibitor Lunae. The template forms use separate normal and elite trait descriptions. Each character's `id` is stable across roster reorderings.

The 55 templates borrow normal Lappland (`char_140_whitew`) avatar, portrait and Spine art through `art.ref`; the Starskiff sprite comes from the required currency-protocol-0.1.17-assets.zip. Their stats and automatically cast skill are shared test values, not final character kits. The skill exists to exercise the `<释放技能时>` trait. The roster defines four additional bonds and patches the shared thresholds. The server handles the roster economy and stacking effects. The test plugin supplies its own English description for 奇兽花园's five-member threshold; `currency-protocol` retains its six-member description when used alone.

The test plugin hides both forms of the 141 original Arknights characters for this version and redirects 15 fixed character-grant references in strategies, choices and effects to test pieces of the same cost. The original records remain in the content data because the engine still references them in other mechanics; this plugin does not shrink the base `data/*.json` or the site's asset manifest. A production asset reduction needs a separate dependency audit and build profile.

Other standalone character plugins can be enabled alongside this roster for individual kit tests. They have separate character IDs, so a character such as 长夜月 appears twice in the shop and can occupy two deployment slots; the one-per-character rule treats the two IDs independently. Combat roles come from the test roster combat settings or the standalone plugin. The legacy roster job only provides a fallback deployment position. Select the desired copy by its full chess ID in the test console. Disable the standalone plugin for roster-only balance tests.

## 特质测试说明

本轮阵容由 55 个测试角色和 5 个独立角色组成。请使用配套的游戏代码。仅复制插件文件夹可以显示文案，但旧版服务端没有对应的结算逻辑。

- 在项目根目录运行 `npm start`，浏览器打开 http://localhost:3000 。进入规程·序列Ⅰ的测试房，启用「崩坏：卫戍协议 · 阵容测试」。要凑齐 60 人，请同时启用开拓者、饮月、飞霄、遐蝶和黑天鹅的独立插件。
- 用测试控制台给自己发角色、调羁绊人数和层数。先测试三月七·存护。开拓银轨、追击和守护三个所属羁绊都激活后，整备区等待一轮应当不加层。上场后备战期结束，三个羁绊各加 1，精锐各加 2。验证战斗中事件时让战斗正常进行。
- 普通和精锐共用 roster.json 的 traitDesc。花括号只显示普通内容，方括号只显示精锐内容。修改文案不会自动调整数值。备战结算见 server/match/rosterTraits.js，战斗结算见 public/js/battle/operatorTraits.js。更改数据后需要重新生成并打包。
- 备战阶段默认要求在场。知更鸟、知更鸟•晴歌、火花、精锐爻光和满足奇兽花园条件的赛飞儿可在整备区结算。临时区不算整备区。同名角色优先场上，在整备区优先精锐，至多一份。获得、出售和合成按对应事件处理。
- 身前按朝向，周围四格按上下左右。自身总层数按各所属羁绊求和。最高层并列取数据顺序第一，最多人数并列随机。娜塔莎按备战结束时在场人数计算。那刻夏按玩家本局触发次数递增。希露瓦额外层数不消耗特质上限，仍遵守游戏总上限。
- 饮月使用独立插件的部署选择界面。下场移除临时层数。将队友拖到白厄所在格，确认才会消耗队友，按其基础属性折算薪火并退还装备。取消按普通换位处理。

本次按 Notion 同步克拉拉、不死途、刃、符玄、开拓者、云璃、万敌、绯英和灵砂的所属羁绊。反击没有固定成员。激活人数按 Notion 表校正。千星商会为 2/3 人，云上五骁和群攻为 2/3/5 人。云上五骁只校正人数。仙舟舰队、开拓银轨和欢愉的效果不变。

### 运营羁绊测试

以下概率、加成、道具来源和奖励是测试暂定值。此功能依赖本分支的游戏逻辑与插件数据，单独复制插件不能运行全部效果。

- 克拉拉普通形态要求同一行至少 3 名角色，包含自己。精锐免除人数要求。进入备战期时从当前人数最多的羁绊中按共享卡池库存随机招募，费用不超过当前本数。招募正常结算获得时特质，不计为购买。最多人数并列时随机选择，缺货不越级补发。
- 幻月游戏、千星商会和黄金大饭店计入备战席，同名只算一次。幻月每 10 层给 1 资金，3 人时每次进入备战期按成员数加层。饭店 3 人时获得时特质额外触发一次，和万敌的额外次数相加。每 50 层给 1 张羁绊聘请书。拖给角色，从共享其任一羁绊且不超过当前本数的在库角色中免费选一，最多 3 选 1。无候选时保留道具。两种里程碑只看永久层数，重新激活补发未领档位。
- 星间旅人 2 人时备战结束所有激活羁绊各 +2。首次达到 3 人发一件旅人标记，装备给想重复触发的角色。保持 3 人才会重复其备战结束特质，仍遵守上场要求和回合上限。
- 千星商会 2 人时角色升级给 1 次免费刷新。主动刷新含免费刷新，返还概率为 10% 加每层 0.1 个百分点，最多 50%。3 人时每名场上精锐给所有场上精锐 +5% 攻击和生命，商会精锐获得 1.5 倍。
- 奇兽花园激活时购买成员 +2 层。5 人时领取商店随机刷出的奇美拉也 +2 层。首次激活、每 40 层和风堇送的奇美拉不计购买。
- 少女乐队只在恰好 1 或 4 人时激活。1 人时进入备战期给层数最高的激活羁绊 +2。4 人时仅把战斗中的激活羁绊补到乐队层数，已有更高层数不降低，临时补层不计收益。
- 星核猎手 2 人进入备战期给一张悬赏，3 人多一张，第二张有 20% 概率为特殊悬赏。普通回合将悬赏拖给角色，三选一，选完可再用第二张。下场完美作战时，普通悬赏按战术特训给资金，特殊悬赏追加小首领，三张卡依次奖励随机一阶装备、本局全队攻击力 +5%、本局全队生命值 +5%。属性可累加，可在效果栏查看。测试房模拟胜利按完美作战结算。

### 暂定与未接入的内容

- 星神阿哈记录特殊刷新次数及品质，帕姆王累计列车改装组件。效果栏显示库存。尚无神迹商品池、概率或组件用途，不能消费。
- 羁绊之币暂用原版盟约之币。简易装备箱暂用一阶装备三选一，云璃的基础装备按一阶随机。装备受库存限制。
- 测试房用临时事件验证技能依赖。卡芙卡只引爆自己的测试持续伤害，雪衣按当前攻击范围施加 3 秒易伤。流萤、波提欧和雪衣在攻击事件削韧，测试韧性为 100，击破后 5 秒恢复。大丽花监听范围内击破。波提欧测试技能标记范围内第一名目标 20 秒。开拓者由独立插件处理，模拟胜利时将发车和阿哈时刻触发次数合并填写，两种形态均按该插件每次 +1、上限 10 结算。正式技能、敌人韧性配置、列车和阿哈时刻接入后应移除这些模拟事件。普通房没有这些模拟事件。
- 55 人模板自动测试覆盖两种形态的加载、部署、备战和战斗初始化，另有部分数值断言。尚未逐人手工实战验收。

After changing `roster.json` in a source checkout, rebuild and verify:

```sh
node tools/build-currency-roster-test.mjs
node tools/plugin.mjs pack currency-roster-test
node tools/build-currency-roster-test.mjs --check
node tools/plugin.mjs check currency-roster-test --strict
node --test test/plugins/currency-roster-test.test.js
node tools/plugin.mjs pack currency-roster-test --zip
```
