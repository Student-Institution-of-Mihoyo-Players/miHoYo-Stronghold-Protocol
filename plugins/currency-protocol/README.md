# 货币协议 | Currency Protocol

This is the shared bond/system plugin for the Currency Protocol project. It owns reusable bond definitions and, as those systems are implemented, their preparation and battle rules.

## Development packaging

During development, keep each character in a separate content plugin so different contributors can work and exchange one character package at a time. A character plugin declares the shared bond ID and should depend on `currency-protocol` (`requires`) so the bond record is present during testing. Enable the bond plugin and the character plugin together for development matches.

Do not move character records or art into this plugin yet. After the roster and systems are stable, consolidate the character records and their media into this integration plugin for the intended single-plugin player experience. Preserve character IDs and bond IDs during that packaging step.

## Current modules

- [The Grand Restaurant (黄金大饭店)](modules/bonds/grand-restaurant/README.md) counts the bench, repeats On Obtain traits and tracks pending Bond Recruitment Letters.

- [Summon (召唤)](modules/bonds/summon/README.md) boosts explicitly tagged summons at 2 members and weakens each enemy per distinct allied attacker at 3.

- [Stellaron Hunters (星核猎手)](modules/bonds/stellaron-hunters/README.md) grants consumable bounties at 2 and 3 deployed members.

- Combo (连击) uses the 2/3/5 member thresholds in roster-bonds.json and assets/bonds/combo.webp. At 5 members, successful repeats remove 40% of Combo Rate stacks.

- `modules/bonds/xianzhou-fleet/`: Xianzhou Fleet (仙舟舰队) and the Starskiff shared by Feixiao and roster members.
- `modules/bonds/stellar-travelers/` and `modules/bonds/break/`: [Galactic Voyager (星间旅人)](modules/bonds/stellar-travelers/README.md) and Break (击破).
- `modules/bonds/healing/`: Heal (治疗), a 2/3-member style bond with scaling maximum HP and healing within each healer’s range.
- `modules/bonds/beast-garden/`: Beast Garden (奇兽花园) bond definition and development notes.
- `modules/bonds/elation/`: Elation (欢愉), a 3/5-member style bond. The shared battle clock starts on first contact. Each ordinary shop refresh has a 25% chance to offer one Miracle above a character card.
- `modules/bonds/trailblaze-silver-rail/`: Trailblaze Silver Rail (开拓银轨) 3/5-member bond and Space Anchor placement, referenced by March 7th's character plugin. Train combat effects remain in development.
- [Follow-Up (追击)](modules/bonds/follow-up/README.md) grants adjacent ATK SPD at 2 members, accumulates KO at 3 and adds damage-based KO at 5.
- [Girls Band (少女乐队)](modules/bonds/girls-band/README.md) performs a solo with exactly one member or a full ensemble with four.
- [Little Giants (小小巨人)](modules/bonds/little-giants/README.md) grants nearby allies DMG and Shelter. Three members extend coverage to diagonals.
- [Dreamweave (梦境交织)](modules/bonds/dreamweave/README.md) links living members to share ATK and slow and damage enemies on contact. At five members they also gain ATK SPD.
- [Defender (守护)](modules/bonds/guard/README.md) grants allied DEF at 2 members and protects each squad character on their first knock-out at 3.
- `modules/bonds/area-attack/`: [AoE ATK (群攻)](modules/bonds/area-attack/README.md) grants field ATK, spreads debuffs and extends their duration at 2/3/5 members.
- `assets/bonds/elation.png`: Elation bond and Miracle Log icon.
- `assets/ui/elation-miracle.png` and `assets/ui/elation-coin.png`: text-free shop frame and price token extracted from the supplied Miracle card. The shop renders localized effects, titles and prices separately.
- `assets/bonds/damage-over-time.png`: DoT icon (local, Git-ignored runtime media).
- `assets/bonds/beast-garden.png`: Beast Garden icon (local, Git-ignored runtime media).
- `assets/bonds/trailblaze-silver-rail.png`: Trailblaze Silver Rail icon (local, Git-ignored runtime media).
- `assets/ui/trailblaze-path.png`: Trailblaze emblem behind the seven-segment departure clock. Prep shows the projected first interval. Combat uses the player’s battle clock and shows chevrons until the tail clears.
- `assets/ui/space-anchor-256.png`: transparent Space Anchor board marker extracted at 2.05 s from the user-provided video. Only the image floats. The facing arrow and pointer target stay fixed.
- `assets/ui/silver-rail-gangway.png`: shared connector for the arched up/down train modules. Horizontal trains use their original side views.

## DoT · 持续伤害

The 21 December design update specifies thresholds of 2, 3 and 5. The shared bond uses `bond_x_currency_protocol_damage_over_time`. Black Swan, Guinaifen, Hysilens and Natasha apply their own periodic damage effects. The Fleet definition also lives in this plugin so standalone characters do not need the test roster.

- At 2, after a Damage Over Time member casts a Skill, trigger each active DoT on every enemy in the caster's attack range or blocked by the caster once. The Bond applies no DoT of its own. The extra hit uses `1 + 0.01 × layers` of one tick before mitigation. It preserves the original source, damage type, tick schedule and duration.
- At 3, each active application adds `2% + 0.02% × layers` DMG taken and reduces movement speed by 4%. Repeated applications by one character count separately. Only the first 10 count for these modifiers, while detonation triggers all of them. [ASSUMED] Joint defense uses the highest eligible layer count once.
- At 5, when the player's team inflicts DoT, extend its duration by 2s. A three-second DoT ticks at seconds 1 through 5. Use `battle.applyDot` for new scripts. Interval damage in the DSL uses the same clock. On defeat, remaining ticks transfer to the nearest enemy within one tile without resetting their clocks or extending again. [ASSUMED] Transfer follows the source team and breaks distance ties by spawn order. A cast can detonate each instance only once.

2 人口引爆倍率为单跳伤害的 100% + 1% × 层数。3 人口每个实例增伤 2% + 0.02% × 层数，减速固定 4%，最多计入 10 个。5 人口新施加的效果延长 2 秒。敌人倒下时，剩余效果转移到 1 格内最近的敌人，保留原来源、剩余跳数和下一跳时间。

Mydei belongs to Beast Garden, The Grand Restaurant and Follow-Up. Beast Garden's shop covers, collection, bond layers and first battle effect are implemented; see the module README for the current rules and assumptions.

Sunday belongs to Trailblaze Silver Rail and Phantasmoon Games (faction bonds) and Energy (a combat style bond).

### Phantasmoon Games (幻月游戏)

The [design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs02fb4702) lists 火花, 真珠, 星期日, 绯英, 银狼LV.999, 千冶•刃 and 不死途. Two distinct members on the board or regular Bench (excluding the temporary Bench) activate the bond. Every 10 layers award 1 Fund, once per milestone, with unpaid milestones from inactive periods paid once on activation. At three or more members, the bond also gains 1 layer per distinct actual member on the board or regular Bench at the start of preparation. Virtual member bonuses (including Harmony) contribute to activation and tier thresholds, but not to layer generation, and characters on the temporary Bench remain excluded.

Temporary layers reach milestones as well: when a battle starts, the layers it starts with count, including the floor from a four-member Girls Band. Reaching the same milestone again later pays nothing.

[ASSUMED] As with 远见, normal and elite copies count together. A milestone reached at the preparation deadline or by temporary layers pays at the start of the next round.

### Thousand Stars Guild (千星商会)

The [design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs05fb4705) lists 托帕&账账, 真珠, 知更鸟•晴歌, 爻光, 砂金•戏浪 and 翡翠. The shared ID is `bond_x_currency_protocol_ten_thousand_stars`. The roster uses the existing character traits for layers.

- Two distinct members on the board or regular Bench activate the Guild. After each refresh, gain one free refresh with probability `min(100%, 20% + 0.4% × layers)`.
- At three members, upgrading any character also grants one free refresh.
- At five members, count each player's starting Elite operators once, including Elite command reserves. Summons and other Bench units do not count. Elites gain ATK and Max HP when they enter combat. Defeat, withdrawal and redeployment never change the count. Guild Elites receive 1.5 times the bonus.

[ASSUMED] Normal and Elite copies count once for activation, and temporary Bench overflow does not count. Manual refreshes qualify even when free or when other free charges remain (the 200-layer self-sustaining loop is intentional). Upgrades include merges and direct promotions, checked against bond activation after recalculating the board and Bench.

Each counted Elite is worth `4% + 0.1% × layers` of both ATK and Max HP ([bond record](modules/bonds/thousand-stars-guild/bond.json)). With two starting Elites, one Elite command reserve and 10 layers, Guild Elites gain 22.5% and other Elites gain 15%.

### Energy (能量)

The [design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs20fb4714) lists 星期日, 绯英, 知更鸟·晴歌, 姬子·启行 and 藿藿. Two distinct deployed members activate Energy. Each member recovers a random fraction of their skill's SP cost when it ends. At three members the refund extends to the whole squad. Operators earn layers through their own traits.

At 40 or more layers, even at the two-member tier, all deployed operators on the owner's squad start battle with full SP, subject to normal SP locks. [ASSUMED] This fills every charge. Skills still wait for their usual triggers, spend SP and qualify for refunds normally. Crossing 40 layers during combat does not refill SP. The [roster workbook](https://docs.google.com/spreadsheets/d/1oAxuy8g87s_nw8ooxBD2AmjiHlkugRjj/edit) excludes extra casts from refunds. On shared fields each player's squad resolves independently.

The refund uses the SP spent at activation and a random percentage up to `10% + 0.2% × layers` at skill end. Energy Regeneration Rate does not affect it. At 40 layers a cast that spent 20 SP can recover up to 3.6 SP, even if the cost changes during the skill. [ASSUMED] The refund cannot exceed the SP spent. See [the simulation reference](../../docs/SIM.md) for timing.

Run `node tools/plugin.mjs check currency-protocol --json` when iterating on the plugin manifest and data. Runtime media is kept out of Git and distributed separately under the project's plugin-media policy.

The combined `currency-protocol-0.1.21-assets.zip` contains 34 locked media files, the same media as version 0.1.20. That version added the Elation icon, Miracle card frame and coin to the 31 files in version 0.1.19.

Run `npm run package:currency-protocol` (or `npm run package:plugin-assets -- currency-protocol`) to write the icons ZIP to `.cache/plugin-assets/`. Install a received ZIP with hash verification via `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>`.

Each player may deploy one copy of each plugin-created character, including characters supplied by other plugins. Normal and elite forms count as the same character.

The [High-Cloud Quintet (云上五骁)](modules/bonds/high-cloud-quintet/README.md) activates at 2, 3 and 5 deployed members.
Imbibitor Lunae uses this faction alongside Trailblaze Silver Rail and a style selected at deployment.

## 角色语音待办

后续以风堇、赛飞儿为参考，补齐中、日、英、韩配音及选中、部署、开战、首次接敌、普攻、技能、倒下、胜利八类事件。

- 那刻夏、海瑟音、三月七、万敌、瓦尔特缺日英韩配音，长夜月缺日韩配音，桂乃芬缺韩语配音。
- 那刻夏缺开战、首次接敌和胜利。阿格莱雅、瓦尔特缺首次接敌。万敌缺首次接敌和胜利。海瑟音、三月七缺胜利。
- 漏怪胜利和失败语音可参考长夜月，另行评估。
