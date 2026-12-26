# HSR - March 7th Test

A first HSR shop character for all five official Stronghold Protocol versions listed in `plugin.json`. March is a tier-1 ground Guard (Lord) who blocks two enemies. Her flying sword hits one enemy on her tile or up to four tiles straight ahead. Frostguard shields the injured ally with the lowest remaining HP percentage in her attack range for 30% of her max HP in normal form and 40% in elite form, for up to six seconds. She has the Trailblaze Silver Rail (开拓银轨), Follow-Up (追击), and Defender (守护) bonds. [ASSUMED] The Lord branch supplies her ranged physical strike. Frostguard retains its existing behavior pending a skill specification.

Ask the project developers for the matching March 7th assets ZIP. From the project root, run `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>` to verify and install the art, Spine model, effects, and Chinese battle voices.

Edit `data/operator.json` in VS Code. `forms` controls the two sets of stats and ranges. `skills` and `forms.elite.skills` provide the skill values, and `kit.dsl` specifies when to apply the shield. The normal and elite forms share March's avatar, shop portrait, and full illustration from `assets/art/march7/`. The battle model in `assets/spine/march7/` uses the seated rig for `Idle`, all six emotes, `Attack`, Frostguard (`Skill_1`), and the knockdown (`Die`). The attack release is marked by `OnAttack` at frame 8. Her three bonds are provided by `currency-protocol`.

Open the Studio URL from the server terminal and use **试一场** to check basic attacks. In a solo room, enable the plugin from the room's **插件** panel before starting. If the room already had this plugin enabled, click **重新应用** to load the latest files. Refresh the shop for March. To see the shield in a match, deploy her on a ground tile facing an ally who can take damage.

Keep the converted idle rig in `local-art/march7-spine-3.8/` with the combat keyframes script. From the repository root, run `node local-art/march7-spine-3.8/build-combat-clips.mjs` to rebuild the installed model after editing the keyframes. Run `node tools/plugin.mjs pack hsr-march-test` after changing the art or Spine files to refresh the lock, then run `node tools/plugin.mjs check hsr-march-test --strict`.

## Replacing the Chinese battle voices locally

Save the published [March 7th (Preservation) Chinese lines](https://honkai-star-rail.fandom.com/wiki/March_7th/Voice-Overs/Chinese) as Ogg files, keeping the filenames listed in the installer. From the repository root, run `node local-art/march7-spine-3.8/install-voices.mjs <directory-of-local-ogg-files>` to install them into the Git-ignored `voice/` folder inside this plugin.

Enable or reapply **March 7th Test** in the room and choose Chinese in the voice settings. The installer updates the local manifest and lock and keeps the previous plugin folder in its printed backup path. Keep the locally generated manifest and lock with your local audio. The pack maps introduction lines to selection and placement, battle-opening lines to starting and engaging, the basic-attack line to `attack`, and the two Preservation skill lines to Frostguard. The knocked-down line uses the Chinese die voice slot and follows voice volume.
