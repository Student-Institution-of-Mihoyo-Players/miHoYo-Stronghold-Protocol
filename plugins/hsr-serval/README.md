# HSR · Serval (`hsr-serval`)

Standalone character plugin for 希露瓦. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 4**, high tiles, block 1. Bonds: `bond_x_currency_protocol_combo`, `bond_x_currency_protocol_damage_over_time`, `bond_x_currency_protocol_girls_band`.
- **Stats**: HP 1300 / ATK 420 / DEF 95 (elite 1650 / 520 / 120), one attack every 1.8s.
- **Basic attack**: Arts damage equal to 100% ATK to one enemy, air or ground, and 50% of that to other enemies within 1 tile of it.
- **Talent**: Every enemy hit by a basic attack gets a DoT of 20% ATK per second for 2s. Every enemy hit by the skill gets one of 100% ATK per second for 3s. Each application is a separate instance with its own clock.
- **Skill, Here Comes the Mechanical Fever (`机械热潮登场！`)**: Deals 50% ATK to all enemies in range, applies 1 stack of Palsy and extends every DoT on them by 1s, whoever applied it, up to 10s remaining. A DoT that already has more than 10s left keeps its time. Costs 20 SP, starts with 10, with a 12s cooldown.
- **Trait** Normal: `<战斗中>身前1格角色提升羁绊层数时，每次提升的层数额外+1（不受叠层上限影响）。`
- **Trait** Elite: `<战斗中>身前1格角色提升羁绊层数时，每次提升的层数额外+2（不受叠层上限影响）。`

The trait raises the gain itself, once per gain and bond. The extra layers do not use up the cap of the operator in front, and they cannot trigger another gain. Two Servals facing the same operator both add theirs. It is checked live, so moving or redeploying either one changes who benefits.

## Bond interplay

- **Damage over Time**: the bond's trigger follows her cast and includes the DoT the cast just applied. At five members her DoTs last 2s longer (4s and 5s).
- **Combo**: a repeated cast does everything again, the extension included.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The basic attack, the skill and the DoTs deal Arts damage. The archive only says damage.
- [ASSUMED] The talent applies the full DoT to enemies hit by the splash as well as to the main target.
- [ASSUMED] Order of the cast, per enemy: damage, Palsy, extension, then her own new DoT. The new DoT is not extended by the same cast.
- [ASSUMED] The trait counts gains during battle whose source is an operator of the same player standing on the tile in front, whatever effect caused them. Layers gained in prep and temporary layers do not count.
- [ASSUMED] The trait works only while Serval is on the field.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/serval.test.js`.
