# HSR · Hanya (`hsr-hanya`)

Standalone character plugin for 寒鸦. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 4**, high ground tiles. Bonds: `bond_x_currency_protocol_combo`, `bond_x_currency_protocol_xianzhou_fleet`.
- **Basic attack**: Deals Physical damage equal to 100% ATK to one enemy every 1.9s.
- **Talent**: Each time a character on one of the four orthogonally neighbouring tiles starts a skill, Hanya gains 3 Energy. While her own skill runs, its duration grows by 1s instead.
- **Skill, Samsara, Locked (`生灭系缚`)**: For 10s allied units in range, Hanya included, gain +50 ATK Speed. They gain 2 Energy every 5s, so at 5s and 10s without extensions. Costs 30 SP, starts with 20, with a 10s cooldown after it ends.
- **Trait** Normal: `<战斗中>身前一格的角色视为装备着寒鸦的第一件装备，且其每释放1次技能，使寒鸦已激活的羁绊层数+1（每回合至多叠加12层）。`
- **Trait** Elite: The same with 2 layers, up to 24.

The layer cap counts per active bond and per copy for one battle and survives a redeployment.

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The archive names no damage type for the basic attack. It deals Physical damage.
- [ASSUMED] The skill starts when an enemy is in her range.
- [ASSUMED] The first equipment is the first entry of her own equipment. She shares it once, when the battle starts, with the operator then in front of her. That operator keeps it for the whole battle, also after a redeployment, a move or Hanya's departure. An item without a battle effect shares nothing, and the next item does not take its place.
- [ASSUMED] Only the battle effects are shared. They use no equipment slot and give no bond membership. Effects that happen on deployment count from the first deployment on.
- [ASSUMED] The tile in front and the neighbouring tiles are checked live for skill starts. A partner's operators count, summons and Hanya herself do not.
- [ASSUMED] Extra casts count for the talent and the trait.
- [ASSUMED] Extensions have no limit.
- [ASSUMED] Several copies do not stack the ATK Speed, but each running skill gives its own Energy.
- [ASSUMED] A unit whose own timed skill is running gains no Energy, as everywhere in the game. This includes Hanya during her skill.
- The archive's English text adds a second gain when the character in front has equipment. The Chinese text does not, and it is the one implemented.
- The Japanese skill name is a translation. The official name could not be confirmed.

## Media

Art and Spine stay out of Git. The battle model comes from the roster test set (`local-art/currency-roster-art/`). The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art). No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hanya.test.js`.
