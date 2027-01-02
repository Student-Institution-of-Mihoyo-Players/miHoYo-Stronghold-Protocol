# HSR · Cipher

Enable Currency Protocol 0.1.6 or later and this plugin in the room. Both forms are tier 3 melee operators with two block. They target their own tile and the tile directly ahead. Basic attacks deal Arts damage at 50% ATK and splash for the same damage within one tile.

At prep start, Cipher grants one Bond Coin (two when elite). With Beast Garden active, this also works from the bench.

Cipher records 10% of the non-True HP damage that enemies in her attack range take, from any source. Her instant skill (30 SP, 10 initial, 10s cooldown) needs an enemy on her own tile or one of the eight tiles around it. It deals 100% ATK Arts damage to that enemy, pays out the whole record as True damage, which ignores shields and damage modifiers, and applies 20% Vulnerability and 20% Weaken (the engine's ATK reduction) for 10s. Both forms use the same numbers.

- [ASSUMED] The skill's own hit joins the record before the payout when the target is also in her attack range. The debuffs follow the payout, so they do not raise it.
- [ASSUMED] If the hit defeats the target, the record stays for the next cast.
- [ASSUMED] The skill deals Arts damage like her basic attack. The archive names no type.

The battle rig comes from the supplied 1406 model. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. The four-language combat voice clips come from [BWIKI](https://wiki.biligame.com/sr/赛飞儿) and its [voice index](https://wiki.biligame.com/sr/赛飞儿/语音). Match the event title and dub to its local file in [voice-catalog.json](voice-catalog.json). The plugin ships only the clips its combat events use.

Install the matching media ZIP with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <zip-or-directory>`. Package local media with `npm run package:plugin-assets -- hsr-cipher`.
