# HSR · Luocha (`hsr-luocha`)

Standalone character plugin for 罗刹. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 3** healer, ranged placement, Block 1. Bonds: `bond_x_currency_protocol_healing`, `bond_x_currency_protocol_stellar_travelers`.
- **Stats** Normal / Elite: HP 1300 / 1640, ATK 300 / 370, DEF 100 / 125.
- **Basic attack**: Heals one injured ally in range for 50% ATK every 2s, lowest HP percentage first.
- **Talent**: When an operator in range (himself included) loses HP and is left below 50%, he heals it at once for 100% ATK, removes 1 debuff and recovers 10 SP. One trigger per battle in total. Each cast of his skill makes it available again.
- **Skill, Prayer of Abyss Flower (`白花的祈望`)**: For 16s, each attack of a friendly unit in range heals the attacker for 10% ATK, once per attack and at most once every 0.4s for each unit. Costs 26 SP, starts with 10, recovers over time, with a 10s cooldown after it ends. His basic attacks go on.
- **Trait** Normal: <At the start of battle> Grants the character 1 tile in front the trait "<When the skill is activated> This character's own active bonds gain +1 layer (up to 6 per round)". (`<战斗开始时>使身前1格角色获得特质“<开启技能时>使自身已激活的羁绊层数+1（每回合至多叠加6层）”。`)
- **Trait** Elite: the same with +2 layers, up to 12 per round.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The basic attack and the automatic cast need an injured ally in range, like every healer here.
- [ASSUMED] The talent reacts to every HP decrease that leaves the operator below 50%, HP loss included, also when it was below 50% before. Falling to exactly 50%, walking into range or being low when the talent resets does not trigger it. A lethal hit is not prevented.
- [ASSUMED] A redeployment does not reset the talent. An operator that cannot be healed by others does not use it up.
- [ASSUMED] The latest debuff is removed. Debuffs are control statuses, DoT and any effect an enemy applied that is not marked as harmless. Drawbacks from the operator's own kit stay.
- [ASSUMED] The 10 SP are lost while his own skill runs (engine rule: no SP during a timed skill).
- [ASSUMED] Every performed attack counts for the skill: skill strikes, summons' attacks, healers' basic attacks and his own. The heal comes when the attack is made, not when its projectile lands. Damage a skill deals without an attack does not count. Each copy of Luocha has its own 0.4s limits.
- [ASSUMED] The trait goes to the operator on the tile in front when the battle starts and stays with it until the battle ends, also after Luocha leaves or it redeploys. Summons cannot receive it. Another player's operator can, and its own player gets the layers.
- [ASSUMED] Every skill start of that operator after the start of battle counts, extra casts included. The cap is counted for each bond separately. A round is one battle. Two copies of Luocha facing the same operator grant two traits with their own caps.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/luocha.test.js`.
