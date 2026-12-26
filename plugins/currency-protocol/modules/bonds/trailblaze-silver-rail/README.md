# Trailblaze Silver Rail (开拓银轨)

`currency-protocol` owns the stable bond ID `bond_x_currency_protocol_express_rail`. Character records remain in separate development plugins and depend on this shared plugin. March 7th already references the ID. The free Space Anchor, moving train, collision, Attack buff, and five-member Silver Rail ground are implemented. Pam King and his shop unlock remain placeholders.

## Initial design

- This is a faction bond with 3- and 5-member `BOARD` thresholds. The seven-character roster is extracted below from the current character design.
- At 3 deployed members, each side receives one free, movable Space Anchor (界域定锚), initially at board row 10, column 6, facing right [ASSUMED default placement]. It keeps its location and direction across rounds while the bond remains active. During every preparation phase, the player may move or rotate it for free using the direction wheel; the last position and facing at battle start determine that battle's future train path. There is only one _placeable_ anchor per side, so choosing a new location replaces the old one. If the deployed Trailblaze Silver Rail member count falls below 3, remove the placeable anchor immediately; returning to 3 during preparation gives a new anchor at the default placement.
- The anchor only marks the train's travel direction and one row or column. It may overlap a member and does not occupy a deployment tile. The implemented placement area is the player's board rectangle (rows 9–12, columns 2–10), including non-deployable terrain [ASSUMED until the allowed area is finalized]. Its position selects the row/column; its facing selects travel direction. It does not mark where the train spawns, stops, or first hits. It has no blocking or damage role in this design.
- During battle, the Astral Express periodically enters from one screen edge, traverses the entire marked row or column in the anchor's direction, and exits the opposite edge. The collision lane is exactly one full tile wide. Right and left use the anchor's row; up and down use its column. A right-facing anchor on row 10 sends the train left-to-right across row 10 regardless of the anchor's column. A down-facing anchor on column 5 sends it top-to-bottom across column 5 regardless of the anchor's row.
- Each distinct deployed base character contributes one vehicle, including the engine. Duplicate copies and elite versions of the same character count once. With fewer than three distinct members there is no anchor or train. Three members give an engine, carriage one and carriage two. Each further member inserts another carriage one before carriage two.
- All active anchors dispatch trains together after a cooldown of `25 / (1 + 0.002 × L)` game seconds. The first cooldown starts at battle start. Each subsequent cooldown starts after the last carriage clears the lane. [ASSUMED] A player's anchors wait for the last train in their group and use the layer count at that moment for the new cooldown.
- All trains travel at 5.5 tiles per game second in every direction. The engine front crosses 11 tiles in 2 seconds or 4 tiles in about 0.73 seconds. With five vehicles on an 11 × 4 board, the entire train takes about 10.87 seconds to clear a row or 9.6 seconds to clear a column. This travel time is in addition to the cooldown.
- The engine deals `4000 + 10 × L` physical damage, stuns for 1 second and pushes enemies up to 2 tiles along its direction, subject to terrain and displacement immunity [ASSUMED interaction]. Each following carriage deals only `20% × (4000 + 10 × L)` physical damage. Each vehicle hits an enemy once per pass, including when the enemy walks into a tile already covered by that vehicle. Leaving and re-entering the same vehicle's area does not repeat the hit. At the overlapping coupler, the arriving carriage owns the tile [ASSUMED]. A target hit by all `N` vehicles takes `(4000 + 10 × L) × (1 + 0.2 × (N − 1))` damage before defenses and damage modifiers.
- When the front of the engine exits the lane [ASSUMED timing], Trailblaze Silver Rail members gain `10% + 0.1% × L` Attack for 10 seconds. This is the provisional Attack value retained from the earlier test design [ASSUMED]. It triggers even when the crossing hit no enemy; another crossing replaces the value and refreshes the duration, without stacking.
- At five deployed members, the same trigger also permanently marks its entire path as Silver Rail ground. Enemies occupying a marked tile take `10% + 0.5% × L` increased damage and have `10% + 0.1% × L` reduced movement speed. The `0.5` and `0.1` are percentage points per layer [ASSUMED]. Tracks persist for the rest of that battle; overlapping crossings keep the stronger values rather than stacking [ASSUMED]. Following carriages benefit from the vulnerability while the enemy stays on the track. Leaving all marked tiles removes the effects. Damage increase applies to ordinary physical, Arts and true damage through the normal damage-taken multiplier; elemental damage follows the engine's existing exception.
- At 100 layers, Pam King enters the shop pool only while at least 3 Trailblaze Silver Rail members are deployed. If activation is lost, he stops appearing in future rolls, but any Pam King card already visible in the shop remains purchasable.
- Pam King himself counts as an additional Space Anchor while deployed. His own tile and facing select that anchor's lane and direction; he does not grant another placeable marker. Thus the normal placeable anchor may coexist with Pam King's built-in anchor. If Pam King is downed, his anchor pauses until he redeploys or revives in the next round. With multiple deployed Pam Kings, only the one placed earliest functions as an anchor; later Pam Kings do not add train lanes. Whether a later Pam King takes over if the selected one is downed remains undecided.
- All active anchors dispatch their trains at the same time. Each train follows the row or column and direction marked by its own anchor. Pam King's additional anchor is not yet implemented.
- Members responsible for granting layers: Welt, March 7th, Sunday, and Trailblazer. Their own trait definitions must own their layer triggers and amounts; the bond reads the accumulated layers. March 7th's existing character record does not yet grant them.

## Combat numbers for this playable test

Use the Trailblaze Silver Rail layer count `L` at cooldown start for the timer and at departure for combat effects. The Attack bonus is provisional. All values below are implemented except Pam King's unlock.

| Layers | Cooldown | Engine | Per carriage | Attack (10 s) | Silver Rail damage taken | Silver Rail slow |
| -----: | -------: | -----: | -----------: | ------------: | -----------------------: | ---------------: |
|      0 |     25 s |  4,000 |          800 |          +10% |                     +10% |              10% |
|     50 |  22.73 s |  4,500 |          900 |          +15% |                     +35% |              15% |
|    100 |  20.83 s |  5,000 |        1,000 |          +20% |                     +60% |              20% |

## Current character roster

| Character   | Cost | Other faction | Style bonds                    | Profession / block | Skill role                                                                                          | Trait from the character design                                                                |
| ----------- | ---: | ------------- | ------------------------------ | ------------------ | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 瓦尔特      |    1 | —             | 群攻                           | 术士 / 1           | Slow, pull, early damage                                                                            | `<获得时>使自身羁绊层数+2。`                                                                   |
| 三月七·存护 |    1 | —             | 追击、守护                     | 重装 / 3           | Attack-speed reduction, front-line blocking                                                         | `<备战期结束时>使自身已激活的羁绊层数+1。`                                                     |
| 星期日      |    2 | 幻月游戏      | 能量                           | 辅助 / 1           | Damage and Energy support                                                                           | `<进入备战期时>使自身和身前一格角色已激活的羁绊层数+1。`                                       |
| 开拓者      |    3 | 星核猎手      | 欢愉                           | 辅助 / 1           | Grant extra skill casts                                                                             | `<战斗中>每次触发星穹列车撞击，或阿哈时刻后，使自身已激活的羁绊层数+1（每回合至多10层）。`     |
| 姬子·启行   |    4 | —             | 能量                           | 狙击 / 1           | Follow-up attacks after skill casts                                                                 | `<战斗中>自身羁绊每叠加1层，技能造成的伤害+0.4%。`                                             |
| 丹恒·饮月   |    5 | 云上五骁      | 反击、连击、召唤、守护（选一） | 术士＋重装 / 1或3  | Front-line survival and late damage                                                                 | `<备战期部署时>可以选择“反击／连击／召唤／守护”其中一个羁绊加入，并为该羁绊提供20层临时层数。` |
| 帕姆王      |    5 | —             | —                              | 医疗 / 2           | His deployed body is an additional Space Anchor; obtained through the Trailblaze Silver Rail unlock | No trait specified yet.                                                                        |

## Team roles from the initial design

| Role             | Members                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| Layer generation | Welt, March 7th, Sunday, Trailblazer                                                              |
| Blocking         | March 7th (3), Dan Heng (1 or 3), Pam King (2)                                                    |
| Survival         | Pam King; another source is needed before his shop unlock                                         |
| Early damage     | Welt                                                                                              |
| Late damage      | Himeko, Dan Heng                                                                                  |
| Secondary bonds  | Energy (Sunday, Himeko), Combo (Dan Heng if selected), Defender (March 7th; Dan Heng if selected) |

## Open design values and rules

The final Attack balance, train travel speed, allowed placeable-anchor area, and Pam King's shop-pool odds are still open. Also clarify whether another Pam King takes over while the earliest placed one is downed, and whether Himeko's per-layer skill bonus counts only Trailblaze Silver Rail layers or layers in each of her own bonds.

## Train audio

The source takes are in `hsr多视图/帕姆/列车音效/` from the [reference video](https://www.bilibili.com/video/BV1mog66XEHR/). The plugin packages Vorbis copies of `04-express-whistle-and-pass.wav` and `03-express-impact.wav` under `assets/audio/`. The 5.253-second approach starts 2.1 real seconds before entry, leaving 0.233 seconds of whistle as the engine appears. The 2.86-second impact overlays the approach on the first enemy contact per train. Later hits still deal damage silently. A train that misses plays only the approach.

## Local art references

The source images live in the sibling workspace folder `hsr多视图/帕姆/`. The first three provide side textures for the 3D model. All directions use pre-rendered PNGs distributed in the plugin media package. The three 1200×384 horizontal frames share the same 120 pixels per tile as the vertical frames. Rightward trains mirror the leftward frames.

| Source file                             | Size      | Intended use                                                               |
| --------------------------------------- | --------- | -------------------------------------------------------------------------- |
| `Mimo_s Trailblaze Guide Express 1.png` | 3413×758  | Engine / head of the moving train                                          |
| `Mimo_s Trailblaze Guide Express 2.png` | 3413×758  | First carriage                                                             |
| `Mimo_s Trailblaze Guide Express 3.png` | 3413×758  | Second carriage                                                            |
| `AR AstralExpress.png`                  | 1024×1024 | Visual reference containing travel cloud effects and a composition example |

In battle, join source image 1, then one copy of image 2 for every member beyond the first two, then image 3, maintaining a common wheel baseline and visually continuous connections. Keep the moving train separate from the one-tile-wide collision lane: the sprite may extend beyond the lane, but only enemies in the selected row or column qualify for hits. Each horizontal image spans ten camera-reference tiles at its native aspect ratio. Leading edges are 9.7 tiles apart, so each carriage front reaches a given tile `9.7 / 5.5` (about 1.76) game seconds after the previous vehicle. The source art faces left: rightward travel mirrors it horizontally without turning the train upside down. Vertical travel uses separate up and down PNGs pre-rendered from the 3D model. The engine, middle and tail use 384 × 1440 frames at 120 pixels per tile with a 9.7-tile step. UP increases board row and moves toward the screen top, while DOWN decreases row and moves toward the screen bottom. The sprite uses one camera-relative size across every lane, instead of changing with the anchor tile or growing with perspective.

The three transparent clouds from `AR AstralExpress.png` retain their original colors and proportions. Large pale plumes rise near the engine, low white trails follow the carriages and slender blue wisps appear among both. The engine and carriages emit independently every 0.15–0.30 game seconds after the opening burst. Each puff varies in position, size, angle, speed and lifetime. Its narrow tip faces forward while the smoke drifts backward. These variations affect visuals only.

The bond icon (`assets/bonds/trailblaze-silver-rail.png`) and the transparent, reduced-size Space Anchor image (`assets/ui/space-anchor-256.png`) are local runtime media shipped in the separate Currency Protocol assets ZIP. The anchor image was cut out of the provided in-game screenshot; it was not regenerated.
