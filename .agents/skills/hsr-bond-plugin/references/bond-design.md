# Bond design and rule sheet

Use the approved roster and latest design notes. For each row, capture the choices that affect play. Leave unknown
numbers open unless the user asks for test values.

| Decision      | What to record                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| Identity      | Chinese and English names, stable ID, faction or style, role, linked character IDs and costs              |
| Activation    | Board, hand or both, thresholds, distinct base IDs, duplicate forms, summons, reserves and virtual counts |
| Layers        | Which character or event grants them, temporary versus permanent, per-round cap, reset, snapshot timing   |
| Placement     | Who owns the marker, free or paid, valid tiles, overlap, replacement, persistence and loss of activation  |
| Timing        | First trigger, interval formula, time unit, when to sample layers, restart point, simultaneous triggers   |
| Resolution    | Affected lane or area, hit count, damage type, control, attribution, immunity, overlap and duration       |
| Interactions  | Which skill can modify the effect, target or anchor used for range, event owner, stacking and refresh     |
| Shared fields | Helper eligibility, carried state, coordinates, independent owners and clocks                             |
| Presentation  | Player copy, design formulas, markers, indicators, audio cues, language and fallback assets               |
| Milestones    | What unlocks once, what needs ongoing activation, shop eligibility, previously rolled cards, pending work |

## Worked example — 开拓银轨 / Trailblaze Silver Rail

These values describe this branch's train design. Check the live files and subsequent design decisions before
using them. Other bonds can have different thresholds, clocks, snapshot rules and ownership.

- Keep the historical ID `bond_x_currency_protocol_express_rail`. The directory is `trailblaze-silver-rail`.
  Use 界域定锚 / Space Anchor for the marker and 星穹列车 / Astral Express for the train.
- Three distinct deployed members activate a free marker. It may overlap a unit, takes no slot, retains its tile
  and facing across rounds, and can be repositioned in prep. Losing activation removes it. The marker selects a
  whole one-tile-wide row or column and a direction. The train travels edge to edge.
- Count distinct deployed base characters for vehicle count. Two give no train. Three give engine, middle and
  tail. Four add one middle. Five add another. Additional art width never widens the attack lane.
- Snapshot the eligible lineup at field creation. Start the first cooldown then. A player's active anchors depart
  together. Snapshot layers for damage at departure and for the next cooldown when the last tail clears.
  Separate players keep separate schedules. Earlier percentage-based and staggered departures were superseded.
- The engine hits once per enemy, stuns for 1 second and pushes up to two tiles along travel. Each carriage
  deals damage only. An enemy entering an occupied section is hit by the current vehicle. Keep a per-vehicle
  hit set so re-entry or a multi-tile body cannot duplicate damage.
- Engine exit grants members ATK for 10 seconds even on a miss. Refresh the duration without stacking.
  At five members it also leaves permanent Silver Rail for the rest of that battle. Check effects while enemies
  occupy the tiles, remove them on exit and avoid multiplying overlapping tracks.

### Numbers for the design document

Let L be nonnegative layers and N the vehicle count. Check `shared/trailblazeSilverRail.js` and
`server/sim/content/trailblazeSilverRail.js` for the current values.

| Quantity                           | Rule                                            | At L = 50     |
| ---------------------------------- | ----------------------------------------------- | ------------- |
| Cooldown in battle seconds         | 25 / (1 + 0.002 × L)                            | 22.73 s       |
| Engine physical damage             | 4000 + 10 × L                                   | 4500          |
| Each carriage                      | 20% of base engine damage                       | 900           |
| One complete pass before modifiers | Engine × (1 + 0.2 × (N − 1))                    | 6300 at N = 3 |
| Increased damage taken             | 10% + 0.5 percentage points × L                 | 35%           |
| Movement speed reduction           | 10% + 0.1 percentage points × L, capped at 100% | 15%           |
| Temporary ATK bonus [ASSUMED]      | 10% + 0.1 percentage points × L                 | 15%           |

### Pending design

The 100-layer 帕姆王 / Pam King reward and shop unlock remain pending. Preserve the intended distinction
between receiving the reward and drawing more copies while the bond is active. Existing shop cards survive
deactivation. The earliest deployed eligible Pam King would act as an anchor himself. While downed his anchor
would pause until redeployment or revival. Confirm copy priority on defeat before implementing a fallback.
