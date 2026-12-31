# HSR · Rappa (`hsr-rappa`)

Standalone character plugin for 乱破. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 3**, ground tiles, block 0. Bonds: `bond_x_currency_protocol_break`, `bond_x_currency_protocol_girls_band`. HP 1500 / ATK 480 / DEF 200 (elite 1900 / 600 / 250), one attack every 1.1s, range: her own tile and the eight around it.
- **Basic attack**: Deals Physical damage equal to 50% ATK and 5 Toughness Reduction to one enemy. Other enemies within 1 tile of it take 50% of that damage.
- **Talent**: When an enemy in range is Weakness Broken, by anyone, she regenerates 3 Energy and the Enhanced Basic ATKs of her next cast deal 10% more damage and Toughness Reduction. While the skill is active, the Energy is banked and paid when it ends.
- **Skill, Nindo Supreme: Aishiteru (`忍道•极•爱死天流`)**: Her next 3 attacks hit every enemy in range for 50% ATK as Physical damage and 50 Toughness Reduction, deal 50% Super Break DMG to Weakness Broken enemies and add 1 stack of Paralysis (at most 3 stacks, each interrupts one normal attack). Costs 30 SP, starts with 10, with a 10s cooldown after it ends.
- **Trait**, both forms: `<售出时>随机获得一名当前人数最多羁绊的角色（不高于当前商店等级；无法获得自身）。` It uses the game's own `SERVER_MOST_BOND` effect, so the plugin needs no prep script.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Her damage is Physical. The archive only says damage. Both attacks hit ground enemies only, as she is a melee character.
- [ASSUMED] Enemies hit by the splash of a basic attack also take the full 5 Toughness Reduction, as in the roster test set.
- [ASSUMED] The +10% per Break adds up without a limit and the next cast spends it all. Breaks during a cast count for the cast after it.
- [ASSUMED] Banked Energy and the bonus are lost when she leaves the field.
- [ASSUMED] Super Break follows the shared rules: the hit that Breaks an enemy deals no Super Break of its own.
- [ASSUMED] Member counts are those shown at the moment of the sale, so a copy sold from the board still counts. Ties are broken at random. If the chosen bond has no available character, the next tied bond is tried. Without any member on the board, or with no copy left in the shop pool, nothing is granted.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/rappa.test.js`.
