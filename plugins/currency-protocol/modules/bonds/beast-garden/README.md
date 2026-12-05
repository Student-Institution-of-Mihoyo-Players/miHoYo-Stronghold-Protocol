# Beast Garden (奇兽花园)

The shared `currency-protocol` plugin declares this bond and its Chimera species. Keep the stable bond ID `bond_x_currency_protocol_chimera_garden` when adding species or moving content.

## Development boundary

Character contributors keep each character in a separate content plugin during development. Each character declares `bond_x_currency_protocol_chimera_garden` and depends on the shared `currency-protocol` plugin for match testing. Do not merge the character files or their art into this folder yet. Consolidation into one player-facing plugin is a later packaging step.

## Implemented rules

- Count deployed members (`BOARD`) at 3 and 6. First activation grants one free pick once per player and match.
- Each Beast Garden character currently grants 2 bond layers when acquired, through its own `gain` trait. Every 40 cumulative layers queues another free pick.
- Free picks cover every slot of the regular shop. The underlying cards are never changed; taking one Chimera reveals them. The first tap opens a Chimera detail card with its configured skill numbers; a second tap on the same shop card claims it. At 6, each slot of a rolled shop independently has a 10% cover chance, and landed covers can each be claimed. Roll covers are stored separately while a full-shop pick is pending, then restored after that pick; shop level-ups shift covers with their underlying item slots, and combat clears roll covers on cleared slots.
- Chimeras stay in their own match-long inventory. While the bond is active, they roam cosmetically on the prep board and enter battle as effect agents. Neither mode gives them a deployment tile, blocking, HP, or targeting. The render body depth-sorts with units; its ground shadow stays under them.
- `garden.species[]` declares each kind, its shop weight, artwork key, target side, priority, movement speed, area, cadence, and effect. The shared shop and route code has no species ID branch. An `independent` buff may set `maxStacks` (1–32, default 32); `refresh` uses one replaceable instance. The first kind, 说怪话, refreshes a 12-second +10 ASPD buff over a centred 3×3 every 8 seconds. Its `preferDistinctTargets` option makes companions prefer targets not already reserved by the same owner's same species, then allies without its effect; if no other reachable target exists, they may share one.
- The inventory panel lists each held species, count, and skill description. Its header shows only the total held; the bond strip shows the actual layer count. `visual.facing` declares the source sprite's head direction; prep and battle renderers face each moving Chimera along its projected travel direction. Optional `visual.turnInterval` and `visual.turnDuration` let an idle species turn at staggered times.
- `roam` configures prep movement and speech chance. 说怪话 rolls its idle pool every random 10–12 seconds at 30% probability, with a random localized line; it also rolls 20% before a new prep path and 10% after a regular shop purchase. Speech bubbles follow their companion's rendered position. Battle's `idleRoam` lets companions move independently while waiting for their next effect, and their starting tiles avoid one another. Battle emits idle, moving, and battle-end lines; a true treasure-opening event can use that pool if one is added. Seven Chinese lines match [published in-game examples](https://www.sohu.com/a/939974769_121124833); the Chinese treasure line was supplied by the user.
- Prep and battle paths may cross any passable low tile in the board area. Preferred starting and stopping tiles avoid raised-block occlusion, so a few sheltered tiles do not trap a companion in a tiny connected patch.

The four transparent walk frames are the first version of the battle animation. They come from the local Spine 3.8 preview but play as frame sprites; the sim publishes world positions independently of animation frames. Runtime PNGs live under `assets/chimeras/shuoguaihua/` and are distributed in the separate media ZIP.

[ASSUMED] Layers belong to each player and can be earned before the bond activates; reached reward thresholds are claimed when the bond activates. A free pick queued while another reward offer is open waits behind that offer. Battle companions prefer an unoccupied low tile beside an ally, then search the rest of the field; if the whole field has no passable low tile, they wait and retry. Candidate pool, duplicates, and future effect kinds still need design review.

Anaxa and Mydei reference Beast Garden as a core faction bond from their respective character plugins.
