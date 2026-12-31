# HSR · Robin • Summeretto (`hsr-summeretto-robin`)

Standalone character plugin for 知更鸟•晴歌. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2**, high ground. Bonds: `bond_x_currency_protocol_energy`, `bond_x_currency_protocol_summon`, `bond_x_currency_protocol_ten_thousand_stars`.
- **Basic attack**: Deals Arts damage equal to 100% ATK to one enemy.
- **Talent, Ambience (`气氛值`)**: Each allied unit in range that makes a basic attack / casts a skill adds 1 / 2 layers, up to 2 per second from each unit and 300 in total. Every 30 layers gained restore 3 SP and, with fewer than 3 Clear Sky Musicians, deploy one on her tile. Halving the current value does not touch the progress towards the next 30.
- **Clear Sky Musician (`晴空乐手`)**: HP 345 / 444, ATK 48 / 59, DEF 48 / 60, attack interval 1.8s, Block 1, up to 3. It flies inside her range at 0.3 tiles per second, looks for enemies nobody blocks yet, attacks its own tile and the enemy it blocks for 100% ATK, and patrols when there is no enemy. It can be attacked and defeated, and it leaves with her.
- **Skill, Leap Into This Azure Rhapsody (`跃入这片蔚蓝狂想`)**: 9s without attacking. Allied characters in range gain 0.5 SP each second. Enemies in range lose 0.1% DEF per layer of Ambience, updated live. Ambience is halved when it ends. Costs 20 SP, starts with 4, with a 5s cooldown after it ends.
- **Trait** Normal: <On refresh> On the first manual refresh this round, the active bond with the most layers gains +2 layers. Also works on the bench. (`<刷新时>若为本回合首次主动刷新，使当前已激活且层数最多的羁绊层数+2（此角色在备战席也生效）。`)
- **Trait** Elite: the same with +4 layers. (`<刷新时>若为本回合首次主动刷新，使当前已激活且层数最多的羁绊层数+4（此角色在备战席也生效）。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults, also for the musicians (0 / 0). The archive lists neither.
- [ASSUMED] Her damage and the musicians' damage is Arts, as for Sunday and Ruan Mei. The archive gives no type. The musicians' 100% ATK is also assumed.
- [ASSUMED] Robin herself, her musicians, other summons and the units of other players in range all count for Ambience. An attack during a timed skill is a basic attack. The attack of an instant skill belongs to its cast. The second of a unit starts with its first counted action.
- [ASSUMED] The skill starts as soon as SP is full, without an enemy in range. SP goes to characters, not to summons. Units with a running timed skill gain none (engine rule), which includes Robin.
- [ASSUMED] The DEF reduction adds to other percentages and stops at -100%. Several Robins do not add up: the strongest one applies. Their SP does add up. Halving rounds down.
- [ASSUMED] Actions at 300 layers gain nothing, so they add no progress towards the next 30 either.
- [ASSUMED] A redeployed Robin starts with 0 Ambience. The limit of 3 musicians is counted for each Robin.
- [ASSUMED] The musicians hit aerial units but block ground enemies only. Enemies that cannot attack aerial units cannot attack them. A musician stops while it blocks.
- [ASSUMED] The archive's move speed 0.3 means tiles per second. On the game's own scale (0.5 tiles per second at 1) it would be 0.15.
- The trait counts refreshes like the official 拉普兰德: each copy counts the manual refreshes it saw this round, free ones included. If the shop was refreshed before she was acquired, the next manual refresh is her first and triggers the trait. A tie goes to the first bond in the game's order.

## Media

The battle model comes from the roster test set (`local-art/currency-roster-art/`). There are no voice lines. The musicians have a picture only and no Spine model, so the board shows the standard token marker with that picture. Art and Spine stay out of Git. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

The Japanese skill name and the Japanese name of the musicians are project translations. The other names follow the localized game or its published names as far as they could be found.

Tests: `test/plugins/summeretto-robin.test.js`.
