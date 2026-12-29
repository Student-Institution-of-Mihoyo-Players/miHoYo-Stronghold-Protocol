# High-Cloud Quintet (云上五骁)

[Claude design, Chinese and English](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs06fb4706) · `bond_x_currency_protocol_high_cloud_quintet`

The English title follows the design's bond heading. The extra cast is **Five Knights Synergy** (五骁连携).
The roster counts distinct deployed members — Jing Yuan, Bailu, Jingliu, Blade and Dan Heng • Imbibitor Lunae.
The stand-alone Imbibitor Lunae plugin supplies the last member.

- **2 members** — [ASSUMED] The provisional outgoing DMG bonus is 20% plus 0.4 percentage points per live layer.
  Count successful member Skill starts per player. Every tenth start gives each deployed member one extra cast.
  Only casts from Five Knights Synergy are excluded. The extra cast ignores SP and cooldown requirements.
  Each member can hold one unused cast. Further triggers cannot stack it while the member waits for a valid target.
  A gold sword marks a pending cast. Spending it leaves the normal cooldown and next automatic cast time unchanged.
  Timed Skills and pending attacks finish first. Only successful starts spend a banked cast.
  Unused casts expire when that deployment or battle ends.
- **3 members** — Each trigger also grants one layer per deployed member through the normal battle layer rules.
- **5 members** — Check live attack ranges on each hit. A covered ally receives the same bonus once.
  [ASSUMED] On shared fields, only the strongest applicable bonus applies.

The simulation stores the remainder (0–9) in the player's field result. Normal combat, allied defense and boss
settlement feed it into the next battle. Inactive battles preserve progress. The counter is independent of layers.

Run `node --test --test-name-pattern "High-Cloud" test/plugins/currency-roster-core.test.js` to check the match and battle integration.
