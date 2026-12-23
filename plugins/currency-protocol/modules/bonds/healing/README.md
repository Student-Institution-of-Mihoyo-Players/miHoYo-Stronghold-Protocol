# Healing (治疗)

The shared Currency Protocol plugin owns the stable ID `bond_x_currency_protocol_healing`. Character contributors keep their Healing membership in their own character records. No duplicate bond record is needed in the test roster.

## Design

- Healing is a style bond with board thresholds of 2 and 3 members.
- At 2 members, all deployed characters owned by the player (not summons or another player’s characters) gain maximum HP by `25% + 1.2 percentage points × layers`.
- At 3 members, each deployed Healing character restores HP to all healable allied units in its own range once per game second, including summons and another player’s units during joint defense. The amount per recipient is the healer's current ATK multiplied by `16% + 0.12 percentage points × layers`.
- At 30 layers, the two values are 61% maximum HP and 19.60% ATK as healing per second.
- The bond record's blackboard supplies both layer-scaling values to the combat implementation and the existing current-effect tooltip. The regular description explains the two activation tiers.

Members: Lingsha (灵砂), Natasha (娜塔莎), Bailu (白露), Luocha (罗刹), Hyacine (风堇), and Huohuo (藿藿). Character-specific abilities and layer-granting traits remain owned by the corresponding character records.

## Presentation and packaging

The bond card, team strip and shop use the supplied 80 × 80 transparent white cross at `assets/bonds/healing.webp`. The original WebP bytes ship in the separately hash-locked Currency Protocol media ZIP, not in Git. The module, its translations and this README ship with the game package.
