# 群攻 / AoE ATK

[Claude design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs14fb470e) · `bond_x_currency_protocol_area_attack`

Members are Welt, The Herta, Jiaoqiu, Cipher, 千冶•刃, Acheron and Jade. Character kits own their layer grants. The roster fixture uses a gain template for Jiaoqiu until his own kit ships.

| Members | Effect at L layers                                                                                                                                                            | Example at 30 layers |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 2       | All deployed characters gain 20% + 0.7 percentage points × L ATK.                                                                                                             | 41%                  |
| 3       | Each damaging Basic ATK or Skill hit by a member has a 20% chance to spread one random debuff to one enemy and deal 300 + 2 × L True DMG. DoT and True DMG cannot trigger it. | 360                  |
| 5       | Increase initial debuff durations by 25%. Add 30 True DMG per distinct debuff on the recipient after spreading.                                                               | 420 with two kinds   |

Pick a kind first. Prefer recipients without it within one tile of the original target. Bosses can receive it at any distance. Keep the original source, strength and remaining time. Resolve immunities and application hooks again. The attacking character receives damage and kill credit. Fixed True DMG ignores shields, hit barriers and damage bonuses but can be prevented.

The battle module recognizes native harmful statuses, stat penalties, character-applied enemy effects and periodic damage. Authors can tag neutral marks `notDebuff` or set `debuff: false` on a buff. DoT takes precedence. Native statuses use `statusApplied`. While this bond is active, `debuffApplied` also reports custom effects and DoTs with their target, source, buff and spread flag. Persistent damage zones stay on the map. Only effects carried by the enemy can be copied.

[ASSUMED] Joint defense uses the strongest field ATK bonus once and a single duration bonus. The attacker uses its own team's spread tier and layers. Repeated instances with one status or buff key count once. Choose the first active instance of a rolled kind. A failed application deals no bonus damage. For timed DoTs, extend the normal span after any flat bonus, keep the tick interval and copy the next unpaid tick. A partial final interval does not grant a free tick.
