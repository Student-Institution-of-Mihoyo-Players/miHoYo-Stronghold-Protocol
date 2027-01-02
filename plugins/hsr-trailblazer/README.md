# HSR · Trailblazer (开拓者)

Enable `currency-protocol` and `hsr-trailblazer` with `SP_PLUGIN_SCRIPTS=sandbox npm start`.
Use the Studio URL printed by the server and choose Trailblazer → Try a battle → Run comparison.
In a solo room, deploy the tier-3 Guard facing a lane. Both forms block three enemies.

[Design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx) → 开拓银轨 → 开拓者.
Basic hits deal 50% ATK with full splash within 0.5 tiles. The instant wave costs 15 SP
(5 initial, natural recovery, 5s cooldown) and hits every ground enemy on the own tile and the next three
tiles (the skill range) for 100% ATK, pushing each 3 tiles along the facing. Walls and displacement immunity still apply.
When Aha Instant starts, and once per departure when its trains first hit an enemy, every ground enemy in the skill range
takes 50% Elation DMG (50% of the Elation base, also without an active bond) and is pushed back one tile.
Every departure or Aha Instant adds one layer per active personal bond (two for elite), capped at ten per bond per battle (twenty for elite).

## Prototype choices

- [ASSUMED] Both forms have 0 RES, cost 16 DP and deal physical damage.
- [ASSUMED] One departure triggers the Talent once, however many enemies its trains hit and wherever they stand.
- Space Anchors supply one `hsr:trainDeparture` per player per launch and `hsr:trainImpact` for collisions.
  Without a valid anchor there are no train effects.
- An active Elation bond emits `hsr:ahaMoment` every 30s after first damage contact.
  The shared bond owns the clock and converts member damage for 14s plus 0.01s per layer.
- The battle script handles the layer grant. The garrison record supplies the localized combat trait text.

## Local media

Rebuild the supplied male PlanetFes rig with
`python3 local-art/trailblazer-spine-3.8/build-media.py <source-directory>`,
then run `node tools/plugin.mjs pack hsr-trailblazer` and
`npm run package:plugin-assets -- hsr-trailblazer`.
Install the matching ZIP with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path-to-zip>`.
The rig uses the 3.8 JSON export and original texture. [ASSUMED] The Attack hit is at 0.28s.
The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.
Two pictures differ. `hsr_splash_art` has no Elation Trailblazer, so `illust.png` stays the crop of the supplied Caelus (Elation)
WebP (`node local-art/rail-cards/build-media.mjs <webp-directory>`, before the art script). The thumbnail shows Stelle, so the avatar
is the head of the Caelus picture in `hsr_avatar`. The archive does not include voice banks.

Run `node --test test/plugins/trailblazer.test.js` for the media-free combat and sandbox checks.
