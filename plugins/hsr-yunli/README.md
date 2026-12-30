# HSR · Yunli (`hsr-yunli`)

Standalone character plugin for 云璃. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 2**, ground tiles, Block 2, own tile only. Bonds: `bond_x_currency_protocol_guard`, `bond_x_currency_protocol_xianzhou_fleet`.
- **Basic attack and talent**: Deals Physical damage equal to 100% ATK every 1.1s. Talent: enemies are more likely to attack her (taunt level +1).
- **Skill, Earthbind, Etherbreak (`剑为地纪，刃惊天宗`)**: For 5s she stops attacking, gains 30% Sanctuary and records 50% of the non-True DMG she takes. Lethal damage is prevented, makes her invincible for 1s and ends the skill early. Whenever the skill ends, Old Iron sweeps 3 tiles along her deployed facing: 100% ATK Physical damage, True DMG equal to the record and 1s of Stun. She stays on her tile. Costs 20 SP (one per hit taken), starts with 10, with a 5s cooldown after it ends. Being knocked out or retreating does not trigger the sweep.
- **Trait** Normal: <On acquisition> Gain 1 random basic item. (`<获得时>获得1件随机基础装备。`)
- **Trait** Elite: <On acquisition> Gain 2 random basic items. (`<获得时>获得2件随机基础装备。`)
- **Trait** Both: <In battle> Block +1 for every 1 item held. (`<战斗中>每持有1件装备，使阻挡数+1。`)

The straight line of 3 tiles is the maintainer's decision. The archive gives no direction or distance.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] Damage without a type is Physical.
- [ASSUMED] "More likely to be attacked" is taunt level +1. Every normal character has 0.
- [ASSUMED] With full SP, the skill starts on the next hit she takes. That hit is not recorded.
- [ASSUMED] The prevented hit takes no HP and is not recorded. She keeps the HP she had before it, at least 1. Lethal HP loss is prevented too.
- [ASSUMED] The record counts the HP she really lost, after DEF, Sanctuary and shields.
- [ASSUMED] The sweep lands at once, also covers her own tile as the start of the path, and hits ground enemies only.
- [ASSUMED] The sweep happens whenever the skill ends while she is on the field, also when another effect stops it.
- [ASSUMED] Basic equipment means tier 1, as in the Xianzhou Fleet milestone. It uses the normal stock, so nothing is granted once tier 1 is sold out.
- [ASSUMED] Sanctuary uses the shared strongest-wins `protect` effect and is refreshed every 0.25s.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). No voice lines and no custom effects are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/yunli.test.js`.
