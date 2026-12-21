# 货币协议 | Currency Protocol

This is the shared bond/system plugin for the Currency Protocol project. It owns reusable bond definitions and, as those systems are implemented, their preparation and battle rules.

## Development packaging

During development, keep each character in a separate content plugin so different contributors can work and exchange one character package at a time. A character plugin declares the shared bond ID and should depend on `currency-protocol` (`requires`) so the bond record is present during testing. Enable the bond plugin and the character plugin together for development matches.

Do not move character records or art into this plugin yet. After the roster and systems are stable, consolidate the character records and their media into this integration plugin for the intended single-plugin player experience. Preserve character IDs and bond IDs during that packaging step.

## Current modules

- `modules/bonds/xianzhou-fleet/`: Xianzhou Fleet (仙舟舰队) and the Starskiff shared by Feixiao and roster members.
- `modules/bonds/stellar-travelers/` and `modules/bonds/break/`: Stellar Travelers (星间旅人) and Break (击破).
- `modules/bonds/beast-garden/`: Beast Garden (奇兽花园) bond definition and development notes.
- `modules/bonds/elation/`: Elation (欢愉), a 3/5-member style bond. The Trailblazer script provides its combat trigger.
- `modules/bonds/trailblaze-silver-rail/`: Trailblaze Silver Rail (开拓银轨) 3/5-member bond and Space Anchor placement, referenced by March 7th's character plugin. Train combat effects remain in development.
- `modules/bonds/follow-up/` and `modules/bonds/guard/`: March’s Follow-Up and Guard styles. [ASSUMED] Each displays at one deployed member with no additional team bonus.
- `modules/bonds/area-attack/`: Area Attack (群攻), used by Welt. [ASSUMED] The style displays at one deployed member and grants no additional team bonus.
- `assets/bonds/damage-over-time.png`: DoT icon (local, Git-ignored runtime media).
- `assets/bonds/beast-garden.png`: Beast Garden icon (local, Git-ignored runtime media).
- `assets/bonds/trailblaze-silver-rail.png`: Trailblaze Silver Rail icon (local, Git-ignored runtime media).
- `assets/ui/trailblaze-path.png`: Trailblaze emblem behind the seven-segment departure clock. Prep shows the projected first interval. Combat uses the player’s battle clock and shows chevrons until the tail clears.
- `assets/ui/space-anchor-256.png`: transparent Space Anchor board marker extracted at 2.05 s from the user-provided video. Only the image floats. The facing arrow and pointer target stay fixed.
- `assets/ui/silver-rail-gangway.png`: shared connector for the arched up/down train modules. Horizontal trains use their original side views.

## DoT · 持续伤害

The 17 December design archive specifies thresholds of 2, 3 and 5. The shared bond uses `bond_x_currency_protocol_damage_over_time`. Guinaifen and Hysilens supply character effects. The Fleet definition also lives in this plugin so standalone characters do not need the test roster.

- At 2, after a Damage Over Time member casts a Skill, trigger each active DoT on every enemy in the caster's attack range or blocked by the caster once. The Bond applies no DoT of its own. [ASSUMED] The extra hit uses `0.5 + 0.01 × layers` of one tick before mitigation. It preserves the original source, damage type, tick schedule and duration.
- At 3, each active application adds 4% DMG taken and reduces movement speed by 4%. Repeated applications by one character count separately. Only the first 10 count for these modifiers, while detonation triggers all of them. The debuff applies once in joint defense.
- At 5, when the player's team inflicts DoT, extend its duration by 2s. A three-second DoT ticks at seconds 1 through 5. Use `battle.applyDot` for new scripts. Interval damage in the DSL uses the same clock. Black Swan uses the same clock with her configured ratio and duration.

2 人口时，仅【持续伤害】队员释放技能后引爆攻击范围内及自身阻挡的敌人已有的全部持续伤害，羁绊本身不施加持续伤害。引爆倍率暂定为单跳伤害的 50% 加每层 1 个百分点，不消耗跳数，也不重置计时。3 人口时，每次施加独立计数，桂乃芬 3 次、黑天鹅 2 次合计增伤 20%、减速 20%。最多计入 10 个，引爆数量不限。5 人口时，施加时延长 2 秒，桂乃芬和海瑟音的持续伤害均从 2 跳延长至 4 跳。

Mydei belongs to Beast Garden and The Grand Restaurant (faction bonds) and Counter (a combat style bond). The Grand Restaurant and Counter modules supply the icons, membership and board-count thresholds. Beast Garden's shop covers, collection, bond layers and first battle effect are implemented; see the module README for the current rules and assumptions.

Sunday belongs to Trailblaze Silver Rail and Phantasmoon Games (faction bonds) and Energy (a combat style bond). [ASSUMED] Phantasmoon Games (thresholds 2/3/4) and Energy (threshold 1) currently track deployed members without additional team bonuses.

Run `node tools/plugin.mjs check currency-protocol --json` when iterating on the plugin manifest and data. Runtime media is kept out of Git and distributed separately under the project's plugin-media policy.

Run `npm run package:currency-protocol` (or `npm run package:plugin-assets -- currency-protocol`) to write the icons ZIP to `.cache/plugin-assets/`. Install a received ZIP with hash verification via `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>`.

Each player may deploy one copy of each plugin-created character, including characters supplied by other plugins. Normal and elite forms count as the same character.

The High-Cloud Quintet (云上五骁) uses the 2/5 board thresholds from the design roster.
Imbibitor Lunae uses this faction alongside Trailblaze Silver Rail and a style selected at deployment.

## 角色语音待办

后续以风堇、赛飞儿为参考，补齐中、日、英、韩配音及选中、部署、开战、首次接敌、普攻、技能、倒下、胜利八类事件。

- 那刻夏、海瑟音、三月七、万敌、瓦尔特缺日英韩配音，长夜月缺日韩配音，桂乃芬缺韩语配音。
- 那刻夏缺开战、首次接敌和胜利。阿格莱雅、瓦尔特缺首次接敌。万敌缺首次接敌和胜利。海瑟音、三月七缺胜利。
- 漏怪胜利和失败语音可参考长夜月，另行评估。
