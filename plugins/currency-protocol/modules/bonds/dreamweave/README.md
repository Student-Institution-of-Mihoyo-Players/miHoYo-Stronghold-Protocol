# Dreamweave (梦境交织)

[Design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs09fb4709) · `bond_x_currency_protocol_dreamweave`

Black Swan, Evernight, Sparkle, The Dahlia and Acheron count toward this faction. In the test roster, enable
`hsr-black-swan` for the fifth character. The other four have roster entries. Character traits own layer grants.

- At two distinct deployed members, each pair of living members in the squad forms a Thread. Five living members
  form ten Threads. A knock-out or retreat breaks the affected links. Redeployment restores them.
- Each member grants every other linked member 20% of their ATK, increasing with layers. At the five-member
  board tier they also grant 10% of their ATK SPD. The board tier survives a knock-out.
- Enemies touching a Thread move 20% slower and take a separate hit from each endpoint every second.

## Implementation choices

[ASSUMED] The design leaves damage type, multiplier and layer growth open. The current tuning uses Arts DMG
equal to 100% of each endpoint's current ATK and +0.1 percentage points of ATK share per layer. At 50 layers
two characters with 100 and 200 ATK share 25% and strike for 150 and 225 before mitigation.
The coefficients live in `bond.json`. The current-effect tooltip uses the same layer formula.

[ASSUMED] Other buffs contribute to the shared stats. Dreamweave itself is excluded from donor stats to
avoid feedback. Summons and command reserves cannot form links. Squads in joint defense form separate networks.

[ASSUMED] The recipient adds shared ATK (`atkFinal`) after percentage bonuses (`atkPct`) and before ATK
multipliers (`atkMul` and cultivation). For example, a recipient with 100 base ATK, +50% ATK and a 2×
multiplier who receives 40 ATK ends up with (100 × 1.5 + 40) × 2 = 380 ATK. The share contributes 80 ATK.

[ASSUMED] The first contact hits immediately. Each intact Thread keeps a one-second cooldown per enemy,
even on brief re-entry. Redeploying a member resets the cooldowns of the rebuilt Threads. They can hit the
same enemy again on the next tick, even within one second of the previous hit. Other Threads keep their timers.

[ASSUMED] Crossing Threads deal independent damage and apply the slow only once. The slow ends on leaving the last
Thread and cannot spread. A normal enemy uses its circular collider and a large enemy uses its full hit rectangle.
