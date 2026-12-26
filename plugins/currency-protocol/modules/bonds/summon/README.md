# Summon (召唤)

[Design](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bmwt26t1ieanjz) · `bond_x_currency_protocol_summon`

Two distinct deployed members activate the stat bonus. At three members the enemy debuff also applies. The roster contains 景元、长夜月、托帕&账账、知更鸟•晴歌、遐蝶、风堇、昔涟. Characters own their layer gains.

- Only allied tokens explicitly declared with `kind: "summon"` receive their owner's bonus, including summons deployed mid-battle. Membership of the summoner is irrelevant. ATK and Max HP each gain 20% plus 0.8 percentage points per live layer. Updating the bonus preserves HP percentage.
- Each enemy counts distinct allied attackers. Each attacker reduces its damage dealt by 1% and DEF by 3%, up to 6 attackers plus one per 30 layers. Starskiff and train effects are excluded.
- [ASSUMED] Count successful direct basic and skill damage by source unit, excluding periodic damage. The first hit applies the reduction after damage. A new summon instance counts separately. In joint defense all allies contribute to one list per enemy with the highest active cap. Increasing the cap counts previously seen attackers immediately.

Run `node --test --test-name-pattern=Summon test/plugins/currency-roster-test.test.js` to check membership, the Garmentmaker token, changing layers, independent targets and shared fields.
