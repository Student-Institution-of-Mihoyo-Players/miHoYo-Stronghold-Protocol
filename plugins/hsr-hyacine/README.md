# HSR · Hyacine

Enable Currency Protocol 0.1.6 or later and this plugin in the room. Both forms are tier 4 ranged Medics with one block. Heal the injured ally with the lowest HP percentage. Little Ica follows Hyacine without occupying a tile.

On acquisition, fill one empty shop slot with a random Chimera (two when elite). Once per battle, prevent lethal damage to a character in range and heal each character in range for half their own Max HP. Casting After Rain refreshes this protection.

During After Rain, when an ally in range survives enemy damage, Little Ica heals them for 5% of Hyacine's Max HP, once per ally every 2s. After Rain raises Max HP in range by 20% for 8s and immediately heals all allies in range for 8% of Hyacine's Max HP. Little Ica's rescue also grants +30 ASPD for 4s during After Rain. (elite values). The normal and elite skill descriptions give the values for each form. [ASSUMED] Base stats and deployment costs are prototype balance values.

The battle rig comes from the supplied 1409 model. The avatar, portrait, illustration and complete four-language voice catalogue come from [BWIKI](https://wiki.biligame.com/sr/风堇) and its [voice index](https://wiki.biligame.com/sr/风堇/语音). Match the event title and dub to its local file in [voice-catalog.json](voice-catalog.json). The Korean Treasure Opening 01 audio comes from the [Fandom file archive](https://honkai-star-rail.fandom.com/wiki/File:VO_KO_Hyacine_Treasure_Opening_01.ogg), since the BWIKI entry returned HTTP 404. Combat events select from the corresponding voice bank.

Install the matching media ZIP with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <zip-or-directory>`. Package local media with `npm run package:plugin-assets -- hsr-hyacine`.
