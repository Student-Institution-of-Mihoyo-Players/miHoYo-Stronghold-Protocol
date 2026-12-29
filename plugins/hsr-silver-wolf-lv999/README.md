# HSR · Silver Wolf LV.999 (`hsr-silver-wolf-lv999`)

Standalone character plugin for 银狼LV.999. It requires `currency-protocol` 0.1.21 or later.

## Kit

- **Tier 3**, high ground tiles. Bonds: `bond_x_currency_protocol_elation`, `bond_x_currency_protocol_phantasmoon_games`, `bond_x_currency_protocol_stellaron_hunters`.
- **Basic attack and talent**: Deals Physical damage equal to 100% ATK. Talent: When the team gains Punchline, she recovers the same amount of Energy.
- **Skill, Invincible Player, Start! (`无敌玩家，启动！`)**: Attack interval -40%. Each attack deals Elation DMG equal to 40% ATK, or 100% during Aha Instant. For every 10 Punchline the team gains, the duration extends by 1s and she attacks once more. Costs 99 SP, starts with 60, with a 9s cooldown after it ends.
- **Trait** <On promotion> Gain one extra character choice. (`<精英化时>额外获得一次角色选择机会。`)

## Assumptions

- [ASSUMED] RES and deployment cost use the project defaults. The archive lists neither.
- [ASSUMED] The Spine model is the ordinary Silver Wolf rig, used as a stand-in at the maintainer's request.
- [ASSUMED] Skill hits are tagged `elation`, so an active Elation bond replaces them with its fixed formula, which ignores ATK. The archive's 40% and 100% ATK multipliers therefore apply only without an active bond.
- [ASSUMED] Every 0.2s she reads the running total of Punchline gains, so the end of Aha Instant never hides one. Energy recovered by the talent adds Punchline once and does not trigger the talent again.
- [ASSUMED] Energy from Punchline applies outside the skill. During the skill, every 10 Punchline extends it by 1s and adds one attack.
- [ASSUMED] Block is empty in the archive and set to 0.
- [ASSUMED] The extra character choice is queued beside the normal promotion reward, only for merges.

## Media

Art, Spine and effects stay out of Git. `local-art/hsr-party-spine-4.2/` holds the scripts that build the models and effects. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. No voice lines are included. Install a received ZIP with:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <ZIP>
```

Tests: `test/plugins/hsr-party-characters.test.js`.
