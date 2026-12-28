# Guinaifen · 桂乃芬

Select `hsr-guinaifen` with script plugins enabled in sandbox mode. The required Currency Protocol plugin supplies Xianzhou Fleet and Damage Over Time. This standalone character is distinct from the roster test placeholder.

The live design specifies a tier 1 ranged sniper with one block. Her instant Skill starts at 0 SP, stores up to three charges at 8 SP each and has a 2s cooldown. Preparation ends grant each active native bond one layer (two for elite). The approved placeholder panels are 1850/230/180 and 2960/368/288 HP/ATK/DEF, both with a 1.2s base interval. [ASSUMED] Artilleryman, 10 deployment cost, physical direct hit and Arts DoT.

Firecrackers deal 100% physical damage to the primary target and 50% to other targets within one tile. Each victim loses 20% DEF for three seconds after impact. Basic attacks never apply DoT. Each cast deals 100% ATK as Physical DMG to one target and applies DoT before the bond detonates. It ticks 1s and 2s after impact, never on application. Splash hits neither apply nor refresh it. As in Black Swan in PR #52, each tick uses 100% live ATK, falling back to the last deployed value. At five Damage Over Time members a fresh application ticks four times. Each cast starts an independent timer. Detonation triggers every active instance, and each counts separately toward the ten-effect cap. DoT cannot reapply either effect.

桂乃芬为独立角色插件。启用脚本沙箱并选择本插件，测试阵容中的同名占位角色仍用于对照。普通和精英分别在休整期结束时为自身已激活的羁绊增加 1 和 2 层。鞭炮主目标与溅射目标均减防，普攻不施加持续伤害。技能初始技力为0，每8点技力充能一次，最多3次，冷却2秒。瞬发技能对主目标造成100%攻击力的物理伤害，再施加持续伤害，参与本次羁绊引爆。主目标在命中后第 1、2 秒各受到一次持续伤害。自然结算和引爆暂按法术伤害计算。每次施放施加的持续伤害独立计时，互不覆盖。引爆时逐个结算，3 人口时每次施加分别计数。

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. The supplied 1210 anniversary Spine rig provides the mesh and idle motion. Combat clips are authored on that skeleton. The manifest and lock reference 42 recordings across three languages. These files ship in the separate media archive and are absent from Git. Both forms cover their own tile.

## Chinese, Japanese and English voice selection

[Chinese voice reference](https://honkai-star-rail.fandom.com/wiki/Guinaifen/Voice-Overs/Chinese) · [14 active lines](voice-catalog.json)

Import supplied OGG or MP3 files with `node tools/import-guinaifen-voices.mjs <folder> cn`. Repeat with `jp` or `en` for each additional dub. Original VO_ZH_Guinaifen_, VO_JA_Guinaifen_ and VO_Guinaifen_ file names can share a folder. For short catalog keys, use a separate folder per language. Chinese also accepts the line text as a filename. Each bank needs 14 recordings. Run `node tools/plugin.mjs pack hsr-guinaifen --zip` after importing.

沿用长夜月的语音规则。点击商店卡片、整备区或场上的角色时，随机播放三条选中语音之一。购买和晋升不额外播放角色台词。战斗部署使用原有的开战和部署语音调度。普攻尝试播放普攻语音，释放技能时尝试播放技能语音，各自随机二选一。两者分别冷却 10 秒，共用 1.2 秒的战斗语音间隔。普通与高难胜利共用两条候选语音。

## 素材安装

用完整素材生成哈希校验包，运行 `npm run package:plugin-assets -- hsr-guinaifen`。安装时运行 `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <zip|dir>`，将占位符替换为对应版本的压缩包或目录。
