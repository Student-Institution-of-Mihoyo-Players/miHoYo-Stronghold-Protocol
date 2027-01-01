# Presentation, packaging and verification

## Display and interaction

Use `docs/RENDER.md` and `docs/PROTOCOL.md` when changing the corresponding surfaces. Use the repository's
Currency Wars UI QA workflow for visual comparisons.

- Make an overlapping marker selectable in prep without blocking unit placement on its tile or the tile above.
  Show the candidate tile during drag. While facing, preview the entire lane with a pale blue fill and directional
  chevrons. Clear the preview on cancel, placement, completion and phase change.
- Derive the prep estimate and simulation cooldown from one formula. The Silver Rail HUD reads
  `silverRailClocks` by player and field. Omitted entry means hidden, positive seconds count down and zero means
  in transit. The audio array `silverRailDepartures` deduplicates simultaneous departures and loses owner identity.
  Do not derive individual clocks from it. Keep the digits below the star and the overlay click-through.
- Register every emitted FX kind in `public/js/render/fx/kinds.js`. For dedicated effects routed through
  `public/js/render/app.js`, use the existing dedicated-renderer convention to prevent a second generic effect.
  Rebuild persistent ground effects from snapshots so a late viewer sees the current state.
- Silver Rail uses side sprites for rows and dedicated up/down projections for columns. Check all four directions,
  car joints, first and last visible frames, narrow boards and the wider joint-defense camera. An enlarged sprite
  still represents one damage lane. Keep the lamp core offscreen during the preview, match beam angle and reach,
  and crossfade to the mounted lamp. Compare consecutive frames at 1× and 2× and check pause and reduced motion.
- Use each complete smoke variant, with its narrow end near the wheel facing forward. Vary opacity and length
  visually. Drift backward. For Silver Rail ground, use dense gold and blue particles, sparse small stars, reverse
  flow, edge drift, gentle waves and a short relight on repeat passes.
- Keep whistle and travel audio continuous, cue the approach before entry and play impact audio once on the first
  hit per train. Test a miss, several enemies, simultaneous trains, and joining after the whistle.

## Package media

Check `docs/PLUGINS.md` under Plugin asset locations. Keep originals and working renders separate from runtime
files. Use the supplied assets and observe requested editing constraints. **Canonical first-party runtime media belongs
in the sibling assets repository (`../miHoYo-Stronghold-Protocol-assets/assets/<id>/`)**, never stored permanently only
in this game repository or `.cache/plugin-assets/`. Inside this repository, `plugins/<id>/{assets,fx,voice}/` is only
the Git-ignored local working/install copy used to pack locks and test locally.

For a media update, compare the manifest, release lock (`tools/assets/currency-protocol-release.json`), and the sibling
assets repository's `manifests/plugins/<id>.json`. Verify file paths and SHA-256 before merging. Deduplicate exact
matches and move superseded/retired assets to `../miHoYo-Stronghold-Protocol-assets/archive/<id>/` rather than keeping
backups in `.work/` of the game repository. Keep the plugin version, generated locks, and assets repository manifest
aligned.

Run from the repository root as applicable. On Windows use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
node tools/plugin.mjs pack currency-protocol
node tools/assets/currency-protocol.mjs --refresh-release-lock
node tools/plugin.mjs check currency-protocol --strict
node tools/i18n.mjs check --all --strict
```

Then sync the locked runtime files into a new branch of `../miHoYo-Stronghold-Protocol-assets`, rebuild and verify the
V5 single-ZIP bundle, and round-trip verify installation back into this game repository:

```sh
# In ../miHoYo-Stronghold-Protocol-assets (on a branch off origin/main, after updating assets/ and manifests/):
npm run build -- --bump=none
npm run build                  # must report 0 writes on repeat run
npm run check -- --require-dist
npm run report
npm test

# Back in miHoYo-Stronghold-Protocol:
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets ../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip
npm run assets:pull -- --local --dry-run
node --test test/plugin-media-guard.test.js
```

Inspect the generated diff in both repositories for unrelated assets. Never add extracted game art, recordings, or media
ZIPs to Git in the game repository. When opening PRs for media changes, open paired cross-linked PRs in
`miHoYo-Stronghold-Protocol-assets` and `miHoYo-Stronghold-Protocol`, leaving root `assets.lock.json` pinned to `main`
until the assets PR merges (then sync via `npm run assets:pull -- --local` or `--tag <tag>`). Report the assets repo
branch, built bundle path (`../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip`) with
SHA-256, and whether PRs/publication were requested and completed.

## Test the changed behavior

Choose the smallest relevant suites. Check the branch's test filenames before reusing examples.

| Change                           | Suggested checks                                                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Activation, prep, cooldown, hits | `node --test test/plugins/trailblaze-silver-rail.test.js test/sim/trailblaze-silver-rail.test.js`                            |
| Character synergy and credit     | `node --test test/plugins/sunday.test.js test/match/match-kills.test.js test/match/feedback5-unite-map.test.js`              |
| Input and protocol               | `node --test test/match/fuzz.test.js test/match/fuzz-diagnostics.test.js test/ui/facing.test.js`                             |
| FX, HUD and audio                | `node --test test/render/boardart.test.js test/ui/silver-rail.test.js test/ui/gameLogic.test.js test/ui/audio-pools.test.js` |
| Packaging and docs               | `node --test test/plugin-package.test.js test/setup-assets.test.js test/docs-consistency.test.js test/docs-paths.test.js`    |

For local script-plugin QA set `SP_PLUGIN_SCRIPTS=sandbox`, `SP_TEST_MODE=1` and `HOST=127.0.0.1` before
`npm run dev`. Enable Currency Protocol and the relevant character plugins in the room. Verify activation,
deactivation, duplicates, simultaneous triggers, field changes and re-entry. Use a durable enemy for long cooldowns.

### Regression examples

- At 50 layers against zero defense without other modifiers, expect 4500 engine damage and 900 per carriage.
  With an in-range 15% Benison expect 5175 and 1035. If it expires before the carriages, expect 5175 then 900.
- In a two-player field use 1000 and 6000 HP targets. Expect 7000 credited damage and two kills for the train
  owner and zero for the other player. Check both an engine kill and a carriage kill.
- Verify a natural short encounter and one lasting through the entire pass. Confirm distinct owner clocks,
  correct offsets, direction, control and audio. A simulated hit, a mock HUD screenshot and a live match
  demonstrate different things. Label the evidence accurately.

Follow repository checks for formatting, lint, types and golden results. Investigate a failing scenario before
changing expectations. Keep the tests that caught the original regression.
