# HSR · Welt Yang

Welt is a tier-1 high-ground Core Caster with the Trailblaze Silver Rail and AoE ATK bonds. Both forms have the same ten-tile attack grid. Basic attacks deal 50% ATK as Arts damage to the target and 50% damage to all other enemies within one tile of it.

On skill activation, each of Welt’s active bonds gains one layer (two when elite), capped at that amount per round. Train impacts reduce weight by one, slow by 30% and reduce DEF by 10% for five seconds.

Simulated Black Hole starts at 10/20 SP with automatic recovery. When a targetable enemy is inside the field, it appears two tiles ahead for five seconds. Its radius is 1.5 tiles, which covers the centres of the 3×3 tiles around that point. The archive gives a diameter of 2.5. The larger field is kept on purpose (#81), and the skill waits for an enemy inside the same circle.5 tiles (diameter three tiles), covering all nine forward attack-grid tile centers but not the caster tile. The field draws enemies within that circle toward its center. Each second it inflicts Weightlessness and deals 50% ATK as Arts damage. Cooldown is five seconds after expiry. [ASSUMED] Pull speed is one tile per second and each pulse reduces weight for one second.

## Play

Enable **Currency Protocol** and **HSR · Welt Yang** in the room's Plugins panel. Refresh for Welt, then deploy him on high ground facing the approaching enemies. For a quick check, run the dummy scenario in Plugin Studio and replay the battle past eighteen seconds.

The battle model uses the supplied Spine 4.1 standing idle and a locally authored `Attack` clip. The `OnAttack` marker releases a yellow projectile with a row of glowing dots from the raised hand. Run `node local-art/welt-spine-4.1/build-attack.mjs <original-welt.skel>` from the repository root to rebuild the attack clip from the original rig.

The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

To restore the artwork, Spine model and Chinese voices to a clean checkout or release, install `hsr-welt-1.0.3-assets.zip` with SHA-256 verification from the project root using `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>` (or pass a directory containing multiple `*-assets.zip` files). Package the media ZIP with `npm run package:plugin-assets -- hsr-welt`. To install a complete standalone plugin ZIP, use `node tools/plugin.mjs install <path-to-zip>` with this fork's renderer and simulation changes present.

## Chinese battle voices

The local plugin uses nine clips from the [Fandom Chinese voice-over index](https://honkai-star-rail.fandom.com/wiki/Welt/Voice-Overs/Chinese) plus the downed line from BWIKI. Turn Begins 01 plays on selection (`select`) and Return to Battle 01 plays on deployment (`place`). The first operator to deploy speaks the opening line if it is Welt. Basic attacks randomly select between Basic ATK 01 and 02 on the voice channel (`attack`). On each black hole cast, the voice bank picks one of three variants: Ultimate Unleash at normal speed, Ultimate Unleash at 2×, or Ultimate Activate. The 2× clip is a voice variant. Perfect battle results use Battle Won if Welt is selected as the settlement speaker.

Choose **Chinese** in the voice settings and reapply the plugin in a room that already had it enabled. All battle lines use the voice channel and voice volume.

The media ZIP contains the Git-ignored files under `assets/art/welt/`, `assets/spine/welt/` and `voice/`. Run `node tools/plugin.mjs pack hsr-welt --zip` after replacing media to refresh the lock and local installation ZIP.

The Chinese downed line uses the die voice slot. [BWIKI voice source](https://wiki.biligame.com/sr/瓦尔特/语音)
