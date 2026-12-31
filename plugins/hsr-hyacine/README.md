# HSR · Hyacine

Enable Currency Protocol 0.1.6 or later and this plugin in the room. Both forms are tier 4 ranged Medics with one block. Heal the injured ally with the lowest HP percentage.

On acquisition, fill one empty shop slot with a random Chimera (two when elite). When a lethal effect, HP loss included, hits a character in range, Hyacine prevents it and heals every character in range for half their own Max HP. This works once per battle. Casting After Rain refreshes it.

Little Ica is placed during prep inside her attack range. In battle it flies from character to character at 0.3 tiles per second, takes no tile, blocks one ground enemy and can be hit. When an ally in its nine tiles takes damage, it loses 1% of its Max HP and heals that ally for 400% of the loss. It leaves with Hyacine.

After Rain (40 SP, 20 initial, 16s, 14s cooldown) redeploys Little Ica at once and heals it for 10% of its Max HP every second. Allies in range gain +20% Max HP and +20 ATK SPD, summons another +10% and +10. The current HP stays the same when the bonus starts or ends. Both forms use the same numbers.

- [ASSUMED] Little Ica visits the player's deployed characters in deployment order and stays put while it blocks. Its own damage never triggers its healing.
- [ASSUMED] The skill returns it to its prep tile. If the player never placed it, it appears above Hyacine.
- [ASSUMED] Deployment costs and Arts Resistance are prototype balance values.

The battle rig comes from the supplied 1409 model. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. The four-language combat voice clips come from [BWIKI](https://wiki.biligame.com/sr/风堇) and its [voice index](https://wiki.biligame.com/sr/风堇/语音). Match the event title and dub to its local file in [voice-catalog.json](voice-catalog.json). The plugin ships only the clips its combat events use.

Install the matching media ZIP with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <zip-or-directory>`. Package local media with `npm run package:plugin-assets -- hsr-hyacine`.
