# Guinaifen · 桂乃芬

Select `hsr-guinaifen` with script plugins enabled in sandbox mode. The required Currency Protocol plugin supplies Xianzhou Fleet and Damage Over Time. This standalone character is distinct from the roster test placeholder.

The 17 December 2026 design archive specifies a tier 1 ranged sniper, one block, 16/32 automatic SP, a 10s skill and 10s end cooldown. Preparation ends grant each active native bond one layer (two for elite). The approved placeholder panels are 1850/230/180 and 2960/368/288 HP/ATK/DEF, both with a 1.2s base interval. [ASSUMED] Artilleryman, 10 deployment cost, Arts DoT and skill state checked on impact.

Firecrackers deal 100% physical damage to the primary target and 50% to other targets within one tile. Each victim loses 20% DEF for three seconds after impact. During the skill, only primary hits apply DoT. It ticks 1s and 2s after impact, never on application. Splash hits neither apply nor refresh it. As in Black Swan in PR #52, each tick uses 100% live ATK, falling back to the last deployed value. At five Damage Over Time members a fresh application ticks four times. Each hit starts an independent timer. Detonation triggers every active instance, and each counts separately toward the ten-effect cap. DoT cannot reapply either effect.

桂乃芬为独立角色插件。启用脚本沙箱并选择本插件，测试阵容中的同名占位角色仍用于对照。普通和精英分别在休整期结束时为自身已激活的羁绊增加 1 和 2 层。鞭炮主目标与溅射目标均减防，技能期间仅主目标在命中后第 1、2 秒各受到一次持续伤害。自然结算和引爆暂按法术伤害计算。每次主击施加的持续伤害独立计时，互不覆盖。引爆时逐个结算，3 人口时每次施加分别计数。

The supplied archive provides the card art, avatar and skill icon. The supplied 1210 anniversary Spine rig provides the mesh and idle motion. Combat clips are authored on that skeleton. No voice clips are bundled.

## Chinese, Japanese and English voice selection

[Chinese voice reference](https://honkai-star-rail.fandom.com/wiki/Guinaifen/Voice-Overs/Chinese) · [14 active lines](voice-catalog.json)

Import supplied OGG or MP3 files with `node tools/import-guinaifen-voices.mjs <folder> cn`. Repeat with `jp` or `en` for each additional dub. Original VO_ZH_Guinaifen_, VO_JA_Guinaifen_ and VO_Guinaifen_ file names can share a folder. For short catalog keys, use a separate folder per language. Chinese also accepts the line text as a filename. Each bank needs 14 recordings. Run `node tools/plugin.mjs pack hsr-guinaifen --zip` after importing. A checkout without the recordings has no audio references.

沿用长夜月的语音规则。点击商店卡片、整备区或场上的角色时，随机播放三条选中语音之一。购买和晋升不额外播放角色台词。战斗部署使用原有的开战和部署语音调度。技能未开启时，每次对敌普攻尝试播放普攻语音，技能开启时尝试播放技能语音，各自随机二选一。两者分别冷却 10 秒，共用 1.2 秒的战斗语音间隔。普通与高难胜利共用两条候选语音。
