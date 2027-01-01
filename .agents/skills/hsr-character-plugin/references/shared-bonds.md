# Shared bonds and event ownership

Run the [impact helper](../scripts/check-plugin-impact.mjs) with all requested plugin IDs from the checkout root.
Include a comparison ref when earlier commits are in scope. Example for a checkout with both Rail plugins:

```bash
node .agents/skills/hsr-character-plugin/scripts/check-plugin-impact.mjs --base origin/main hsr-trailblazer hsr-imbibitor-lunae
```

It compares tracked and untracked inputs with plugin locks, inventories declared media and missing core voice slots,
and reports literal event calls and simple local constants in plugin simulation scripts. Review dynamic names,
imported constants, damage tags, DSL, engine hooks and aliases manually. An emitter list is a review prompt.
A fallback may be intentional. Source scanning cannot establish runtime behavior.

## Before writing an event handler

- Search existing implementations and tests for the trigger, the affected bonds and the corresponding timers.
  Identify the owner of the clock (battle, player, unit), producer, consumers, payload, timing relative to settlement
  and displacement, and cancellation on retreat, death, or loss of activation. Check ID and owner isolation.
- Keep unrelated characters independently usable. When a shared provider is justified, assess existing content/SDK
  support first. Avoid registering a team clock once per copy. Do not introduce a dependency on a sibling kit
  solely to receive an optional event. Define behavior with no provider. Exercise real and fallback events on
  the same tick in both registration orders where possible.
- Separate membership from layers. Temporary layers must disappear on withdrawal without removing stored gains.
  Test hand, board, reverse swap, promotion, repeated placement and server rejection of forged choices.
  For summons verify ownership, retreat and resummon, damage recursion, and fallback when the summon is gone.

### Regression example

With the Rail pair installed, inspect `hsr:trainDeparture`, `hsr:trainImpact` and `hsr:ahaMoment`.
Activate the correct bond explicitly in a battle fixture or field enough distinct members. The two characters
alone do not meet a three-member threshold. Verify a single departure, one eligible layer gain and one free
cast preserving SP and cooldown. Check line impacts per target separately, including Sunday's listener if present.
Exercise inactive bonds, another player, multiple copies, each plugin alone and both together. Do not generalize
prototype intervals or damage formulas to a different design.

## When shared definitions change

1. Compare names and IDs in Currency Protocol's manifest, bond modules and English overlays with
   [roster.json](../../../../plugins/currency-roster-test/roster.json). Check consumers, thresholds, layer limits,
   localized names and the minimum dependency version that actually contains each ID. Review release file lists.
2. Run `node tools/build-currency-roster-test.mjs --check` even when only shared definitions were edited. If a
   placeholder moved into Currency Protocol, remove its obsolete local mapping, reconcile the generator's exact
   expected local bond set, and preserve the original membership and threshold checks. Never disable assertions.
   Review existing threshold patches and update the test plugin dependency, version and README as needed.
3. When regeneration is required, run `node tools/build-currency-roster-test.mjs`. Inspect the generated operator,
   bond and patch diffs. Avoid manual edits to generated files. Verify the expected IDs and unchanged roster members.
4. Finish documentation and formatting. Pack each affected plugin once its inputs are final. For changes to Currency
   Protocol's version or media, refresh its separate release lock immediately after packing with all media present:

```bash
node tools/plugin.mjs pack currency-protocol
node tools/assets/currency-protocol.mjs --refresh-release-lock
node tools/plugin.mjs pack currency-roster-test
node tools/build-currency-roster-test.mjs --check
node --test test/plugins/currency-roster-core.test.js test/plugins/currency-roster-test.test.js test/plugin-media-guard.test.js
```

Skip unchanged packs. Repack individual characters whose locked inputs changed. Do not regenerate locks without
the required local media or reuse a different version's ZIP. Sync any changed `currency-protocol` or
`currency-roster-test` media into `../miHoYo-Stronghold-Protocol-assets` (moving retired placeholder slots to
`archive/currency-roster-test/`) and run the verification helper with `--bundle` against the rebuilt V5 bundle.
See [verification](mechanics-and-ci.md#6-verification-command-bundle--pr-hygiene).
