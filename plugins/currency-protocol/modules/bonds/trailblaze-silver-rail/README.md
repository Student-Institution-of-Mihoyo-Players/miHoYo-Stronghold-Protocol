# Trailblaze Silver Rail (开拓银轨)

`currency-protocol` owns the stable bond ID `bond_x_currency_protocol_express_rail`. Character records remain in separate development plugins and depend on this shared plugin. March 7th already references the ID. The 3- and 5-member thresholds and the free Space Anchor are implemented. Train movement, collisions, damage, buffs, Pam King and his built-in anchor remain design-only.

## Initial design

- This is a faction bond with 3- and 5-member `BOARD` thresholds. The seven-character roster is extracted below from the current character design.
- At 3 deployed members, each side receives one free, movable Space Anchor (界域定锚), initially at board row 10, column 6, facing right [ASSUMED default placement]. It keeps its location and direction across rounds while the bond remains active. During every preparation phase, the player may move or rotate it for free using the direction wheel; the last position and facing at battle start determine that battle's future train path. There is only one _placeable_ anchor per side, so choosing a new location replaces the old one. If the deployed Trailblaze Silver Rail member count falls below 3, remove the placeable anchor immediately; returning to 3 during preparation gives a new anchor at the default placement.
- The anchor only marks the train's travel direction and one row or column. It may overlap a member and does not occupy a deployment tile. The implemented placement area is the player's board rectangle (rows 9–12, columns 2–10), including non-deployable terrain [ASSUMED until the allowed area is finalized]. Its position selects the row/column; its facing selects travel direction. It does not mark where the train spawns, stops, or first hits. It has no blocking or damage role in this design.
- During battle, the Astral Express periodically enters from one screen edge, traverses the entire marked row or column in the anchor's direction, and exits the opposite edge. The collision lane is exactly one full tile wide. Right and left use the anchor's row; up and down use its column. A right-facing anchor on row 10 sends the train left-to-right across row 10 regardless of the anchor's column. A down-facing anchor on column 5 sends it top-to-bottom across column 5 regardless of the anchor's row.
- Enemies actually crossed by the moving train take damage that scales with bond layers, are stunned for 2 seconds, and are knocked back along the train's travel direction. Each enemy can be hit at most once by each crossing. Each hit occurs when the train reaches that enemy, rather than all targets in the lane being hit at departure.
- At 100 layers, Pam King enters the shop pool only while at least 3 Trailblaze Silver Rail members are deployed. If activation is lost, he stops appearing in future rolls, but any Pam King card already visible in the shop remains purchasable.
- Pam King himself counts as an additional Space Anchor while deployed. His own tile and facing select that anchor's lane and direction; he does not grant another placeable marker. Thus the normal placeable anchor may coexist with Pam King's built-in anchor. If Pam King is downed, his anchor pauses until he redeploys or revives in the next round. With multiple deployed Pam Kings, only the one placed earliest functions as an anchor; later Pam Kings do not add train lanes. Whether a later Pam King takes over if the selected one is downed remains undecided.
- All active anchors dispatch their trains at the same time. Each train follows the row or column and direction marked by its own anchor. The current illustrative departure times are 15%, 30%, 45%, 60%, 75%, and 90% of the battle duration for every active anchor. This is a provisional example, not a finalized cadence.
- At 5 deployed members, after every train crossing, Trailblaze Silver Rail members gain an Attack increase that scales with bond layers for 10 seconds. This triggers even if the train hit no enemy. A later crossing refreshes the duration; the increase does not stack.
- Members responsible for granting layers: Welt, March 7th, Sunday, and Trailblazer. Their own trait definitions must own their layer triggers and amounts; the bond reads the accumulated layers. March 7th's existing character record does not yet grant them.

## Provisional combat numbers for testing

These numbers are placeholders for a first playable test, not approved balance values. Let `L` be the current Trailblaze Silver Rail layer count at the moment an effect resolves.

- Each train hit deals `300 + 5 × L` physical damage to that enemy. Damage is calculated separately for each hit.
- At the 5-member tier, each completed crossing grants Trailblaze Silver Rail members `10% + 0.1% × L` Attack for 10 seconds. A later crossing replaces the previous value with one recalculated from the then-current layer count and refreshes the 10-second duration; it does not add a second stack.
- Examples: at 0 layers, 300 damage and +10% Attack; at 50 layers, 550 damage and +15% Attack; at 100 layers, 800 damage and +20% Attack.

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

| Role             | Members                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| Layer generation | Welt, March 7th, Sunday, Trailblazer                                                           |
| Blocking         | March 7th (3), Dan Heng (1 or 3), Pam King (2)                                                 |
| Survival         | Pam King; another source is needed before his shop unlock                                      |
| Early damage     | Welt                                                                                           |
| Late damage      | Himeko, Dan Heng                                                                               |
| Secondary bonds  | Energy (Sunday, Himeko), Combo (Dan Heng if selected), Guard (March 7th; Dan Heng if selected) |

## Open design values and rules

The final train departure percentages, travel speed, damage and Attack balance, knockback force/distance, allowed placeable-anchor area, and Pam King's shop-pool odds are still open. Also clarify whether an enemy crossed by two simultaneous trains can be hit once by each train, whether another Pam King takes over while the earliest placed one is downed, and whether Himeko's per-layer skill bonus counts only Trailblaze Silver Rail layers or layers in each of her own bonds.

## Local art references

The source images currently live in the sibling workspace folder `hsr多视图/帕姆/` and have not been copied into the plugin's runtime asset package.

| Source file                             | Size      | Intended use                                                               |
| --------------------------------------- | --------- | -------------------------------------------------------------------------- |
| `Mimo_s Trailblaze Guide Express 1.png` | 2048×758  | Engine / head of the moving train                                          |
| `Mimo_s Trailblaze Guide Express 2.png` | 2048×758  | First carriage                                                             |
| `Mimo_s Trailblaze Guide Express 3.png` | 2048×758  | Second carriage                                                            |
| `AR AstralExpress.png`                  | 1024×1024 | Visual reference containing travel cloud effects and a composition example |

In battle, join the engine and the two carriages into one moving train in the order 1 → 2 → 3, maintaining a common wheel baseline and visually continuous connections. Keep the moving train separate from the one-tile-wide collision lane: the sprite may extend beyond the lane, but only enemies in the selected row or column qualify for hits. The art faces left in the source images; the visual treatment for rightward and vertical travel needs a direction-specific layout decision. Cloud shapes in `AR AstralExpress.png` are reference material for the travel effect, not a finalized runtime animation.

The bond icon (`assets/bonds/trailblaze-silver-rail.png`) and the transparent, reduced-size Space Anchor image (`assets/ui/space-anchor-256.png`) are local runtime media shipped in the separate Currency Protocol assets ZIP. The anchor image was cut out of the provided in-game screenshot; it was not regenerated.
