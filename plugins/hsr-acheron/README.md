# HSR · Acheron (`hsr-acheron`)

Standalone character plugin for 黄泉. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 4**, ground tiles, block 2. Bonds: `bond_x_currency_protocol_area_attack`, `bond_x_currency_protocol_dreamweave`. HP 2000 / ATK 800 / DEF 280 (elite 2550 / 1000 / 345), one attack every 1.25s, range: her own tile and the 2 columns in front of her across 3 rows.
- **Basic attack**: Deals Physical damage equal to 50% ATK to one enemy. Other enemies within 1 tile of it take 50% of that damage.
- **Talent**: Whenever an enemy in range is inflicted with a debuff, by anyone and also by a spread of the AoE ATK bond, it gains 1 stack of Crimson Knot (`集真赤`) and she regenerates 2 Energy. When a marked enemy is defeated, its stacks move to a random enemy within 1 tile. Crimson Knot is no debuff: it does not trigger the talent and is not spread.
- **Skill, Slashed Dream Cries in Red (`残梦尽染，一刀缭断`)**: Her next 4 attacks hit every enemy in range for 50% ATK as Physical damage, then remove all Crimson Knot from the most marked enemy among them and deal 20% ATK per stack to it as one more hit of the same attack. Costs 49 SP, starts with 9, with a 9s cooldown after it ends.
- **Trait** Normal: `<战斗中>每击杀1名敌人，使自身已激活的羁绊层数+1（每回合至多叠加16层）。`
- **Trait** Elite: `<战斗中>每击杀1名敌人，使自身已激活的羁绊层数+2（每回合至多叠加32层）。`

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Her damage is Physical. The archive names no type.
- [ASSUMED] The enhanced attacks also hit aerial enemies, as the archive says "all enemy units". Her basic attack hits ground enemies only. The talent counts aerial enemies.
- [ASSUMED] Crimson Knot has no time limit and no cap. All copies of Acheron share the stacks on an enemy: each copy in range adds 1 stack per debuff, and each spends the stacks only with her own attacks.
- [ASSUMED] A DoT counts as a debuff. Every application counts, also one that refreshes a running effect. An aura (Sparkle's DEF reduction, Evernight's Vulnerability) counts once until it lapses: a debuff shorter than 1s that the same source applies again before it runs out. Two short debuffs with a gap between them count twice. DoTs, Paralysis and spread effects always count.
- [ASSUMED] The most marked enemy is chosen after the hit on all enemies. On a tie the first one in target order is taken.
- [ASSUMED] The extra hit is attack damage, so it can roll the spread of the AoE ATK bond once more. It cannot loop, because the stacks are removed before the hit and each attack spends only once.
- [ASSUMED] Stacks are lost if no enemy stands within 1 tile of the defeated one, or if the marked enemy leaks. They move wherever the enemy falls, also outside her range and while she is off the field.
- She gains no Energy while her own skill runs (engine rule), but still applies stacks.
- [ASSUMED] A round is one battle. The cap counts per bond and survives a redeployment. Any kill credited to her counts, whatever dealt the damage.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/acheron.test.js`.
