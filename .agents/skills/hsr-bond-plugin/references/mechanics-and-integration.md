# Implement a shared bond

Follow `plugins/AGENTS.md` and `server/sim/AGENTS.md` for their respective areas. Trace an existing bond with
the same type of effect. Prefer the supported data or DSL path when it expresses the rule. Use a dedicated
simulation module for stateful mechanics such as moving collisions.

## From roster to field

1. Find the shared record under `plugins/currency-protocol/modules/bonds/`. Reuse the stable ID in each character's
   bonds. Check for an existing roster entry before creating another. For a new module, wire its definition in
   `plugins/currency-protocol/plugin.json`, its English overlay, the package allowlist in `tools/package.mjs`
   and the corresponding `test/plugin-package.test.js` expectations.
2. Trace membership, thresholds and layers through `server/match/bondsMeta.js` and
   `server/match/player/round.js`. Separate displayed counts, virtual count bonuses and physical members.
   For the train, use distinct base IDs and exclude command reserves. Keep trait grants on the character to
   avoid double-counting when the bond activates.
3. For a placement mechanic, validate the intent in `shared/protocol.js`, handle it in
   `server/match/match/intents.js`, and enforce phase, bounds, ownership and activation on the server.
   Include valid samples in `test/match/fuzz.test.js`. Missing payload fields once broke multiple CI shards.
4. Trace state through player views, battle input and `server/sim/spec.js`. Test the field created by an actual
   match as well as the isolated fixture. Check full-content installation in `server/sim/content/index.js`.
   Record new message fields, units and omission rules in `docs/PROTOCOL.md`.

## Time, geometry and shared fields

- Keep simulation state per battle and timers per owner. Use simulation time and deterministic helpers.
  Render, sound, camera zoom, screen shake and smoke randomness must never determine gameplay outcomes.
- Map a marker with the battle's board-to-field and direction helpers. In joint defense (联防) one helper
  keeps local coordinates. With two helpers the first shifts right by eight columns. Apply the transform once.
  Check boss mirroring separately. Use the actual field rectangle for lane endpoints.
- For a moving effect, check all currently occupied tiles after movement. Identify the vehicle by distance
  behind the front. Check large enemy bodies, lateral entry, displacement into another tile, re-entry,
  simultaneous routes and overlap. Avoid double hits using a separate set per vehicle and target ID.
- For Silver Rail compare `shared/trailblazeSilverRail.js` with `server/sim/content/trailblazeSilverRail.js`.
  Shared speed, pitch and length determine arrival and tail clearance. After the engine exits, apply ATK
  even on a miss. Use one buff key to refresh it. On overlapping tracks take the strongest value for each
  effect and remove the ground debuff when the enemy leaves.
- Rebuild the joint-defense field from the helpers' carried inputs. The train starts a fresh cooldown using
  carried layers. If the field ends early, distinguish a short fight from a missing schedule.

## Credit and character hooks

Keep the actual damage source separate from the unit that receives statistics. Use the public battle API.
For a source-less train, select the first eligible non-reserve operator from that player's starting bond lineup
once, keep it on the owner's schedule, and use the same credit for the engine and all carriages.

```js
battle.dealDamage({
  source: null,
  credit: train.schedule.credit,
  target: enemy,
  amount,
  type: 'phys',
  tags: ['bond:trailblazeSilverRail'],
});
```

Without credit, HP can drop correctly while player damage and kill totals remain empty. Check
`perPlayer.damageDealt`, `creditedKills` and actual HP removed, including overkill. The wave owner can differ
from the train owner. Keep global kills, enemy leak accounting and operator statistics distinct.

**Sunday example.** Inspect `plugins/hsr-sunday/sim/index.js` and the train implementation together.

- Prep grants, skill amplification and the Thorns talent are three separate paths. Hold layers fixed for
  skill comparisons. A source-less train does not inherit an ally's damage multiplier automatically.
- The current range assumption uses the owner's Space Anchor tile at each hit. Take the strongest active
  Benison from living, deployed, same-owner Sundays in range. Read the plugin's bonus. Test expiry between cars.
- Emit `hsr:trainImpact` with `{ enemy, ownerId }` once for a surviving engine target before knockback.
  The talent can then measure displacement. Carriages do not refresh Thorns. Avoid dispatching a second matching
  damage tag if the plugin already listens to the event.
- Exercise the real train with the plugin loaded. A test that directly emits an event only verifies the listener.
  In a new integration, inspect the actual event name, payload, order and ownership before expanding either API.
