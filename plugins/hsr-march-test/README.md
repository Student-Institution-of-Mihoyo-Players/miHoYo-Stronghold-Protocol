# HSR - March 7th Test

March blocks two enemies and fires arrows up to two tiles ahead. Taking damage has a 20% chance to counter for 20% ATK and inflict Cold for 3s. Ice Rain deals 50% ATK to all enemies in range and freezes them for 2s (7 initial SP, 25 hit-recovery SP, 7s cooldown). At preparation end, each active bond gains one layer (two for elite).

Ask the project developers for the matching March 7th assets ZIP. From the project root, run `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>` to verify and install the art, Spine model, effects, and Chinese battle voices.

The normal and elite forms share March's avatar, shop portrait, and full illustration from `assets/art/march7/`. The battle model in `assets/spine/march7/` uses the seated rig for `Idle`, all six emotes, `Attack`, Ice Rain (`Skill_1`), and the knockdown (`Die`). The attack release is marked by `OnAttack` at frame 8. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`. Her three bonds are provided by `currency-protocol`.

Open the Studio URL from the server terminal and use **试一场** to check basic attacks. In a solo room, enable the plugin from the room's **插件** panel before starting. If the room already had this plugin enabled, click **重新应用** to load the latest files. Refresh the shop for March. Deploy her facing incoming enemies so she can take hits and freeze targets in range.

Keep the converted idle rig in `local-art/march7-spine-3.8/` with the combat keyframes script. From the repository root, run `node local-art/march7-spine-3.8/build-combat-clips.mjs` to rebuild the installed model after editing the keyframes. Run `node tools/plugin.mjs pack hsr-march-test` after changing the art or Spine files to refresh the lock, then run `node tools/plugin.mjs check hsr-march-test --strict`.

## Replacing the Chinese battle voices locally

Save the published [March 7th (Preservation) Chinese lines](https://honkai-star-rail.fandom.com/wiki/March_7th/Voice-Overs/Chinese) as Ogg files, keeping the filenames listed in the installer. From the repository root, run `node local-art/march7-spine-3.8/install-voices.mjs <directory-of-local-ogg-files>` to install them into the Git-ignored `voice/` folder inside this plugin.

Enable or reapply **March 7th Test** in the room and choose Chinese in the voice settings. The installer updates the local manifest and lock and keeps the previous plugin folder in its printed backup path. Keep the locally generated manifest and lock with your local audio. The pack maps introduction lines to selection and placement, battle-opening lines to starting and engaging, the basic-attack line to `attack`, and the two Preservation skill lines to Ice Rain. The knocked-down line uses the Chinese die voice slot and follows voice volume.
