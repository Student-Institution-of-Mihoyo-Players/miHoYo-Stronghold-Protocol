# HSR character combat rules

## Authoring a standalone character

Edit the compact operator JSON listed in the plugin manifest's `operators` array. The
[shared defaults](../shared/plugins/hsrCombat.js) contain no character IDs. The
[temporary roster table](../shared/plugins/testRosterCombat.js) only applies to
`currency-roster-test`. When retiring that plugin, remove the table and its lookup in
`shared/plugins/records.js`. Standalone character packages need no migration.

- Declare `attackKind` (melee, ranged, heal or none) and `dmgType` on the operator. A form can
  override these fields. Always supply `position` for compatibility. Keep it consistent with the
  intended deployment. Use `deploymentOverride` (MELEE or RANGED) only for explicit exceptions.
- Set `forms.normal.stats.blockCnt`, `forms.elite.stats.blockCnt` and each form's `rangeGrid`
  directly. Include [0, 0] unless the design explicitly requires a blind spot.
- For exceptions use `canHitFly`, `targetPriority` or `basicCombat`. The latter accepts
  `atkScale`, `maxTargets`, `splashRadius`, `splashScale`, `healScale`, `healMaxHpRatio`,
  `healRadius`, `secondaryHeal` and `noAttack`. Set `noAttack: true` for a non-attacking unit.
  Splash and secondary healing are relative to the primary amount. Keep only dynamic effects in
  scripts. Avoid duplicating static values in kit traits, which take precedence at runtime.
- For compact `hsr-*` and `currency-roster-test` operators, omit `profession`, `subProfessionId`
  and `subProfessionName`. Existing valid values are ignored. Expanded records have null profession,
  subclass ID and subclass icon, and an empty subclass name. Other compact operator plugins still
  require the profession and subclass ID. Vanilla operators retain their class rules.
- Pack and validate both forms. Keep new equipment and bond eligibility independent of legacy classes.
  A class-only equipment check cannot infer an HSR role from these empty fields.

### Example operator fields

Merge this fragment into a standalone compact operator alongside its identity, art, chess data and forms.
The [full Guinaifen record](../plugins/hsr-guinaifen/data/operator.json) also shows the two forms.

```json
{
  "position": "RANGED",
  "attackKind": "ranged",
  "dmgType": "phys",
  "basicCombat": {
    "splashRadius": 1,
    "splashScale": 0.5
  }
}
```

This physical ranged attack can hit flyers and prioritizes them by default. Secondary targets within
one tile take 50% of the primary attack amount before their own mitigation. For an ordinary single hit
use `basicCombat: {}`. A form's `attackKind` and `dmgType` override operator defaults. Configure
`canHitFly` and `targetPriority` at operator level for exceptions. Set `position` even when deployment
follows the attack kind. Only `deploymentOverride` overrides that default for melee, ranged and healing.
For `none`, specify the intended position and set `basicCombat.noAttack` to true.

## Display and filtering

The UI uses the expanded chess record's `basicCombat` object to identify HSR operators, including
the test roster. Keep the empty object for standard attacks. Loadout search, ownership, shop cards
and details use attack mode and damage type. Placement and air targeting are independent of those labels.
Mixed rosters keep the original class filter for vanilla operators only. Healing and non-attacking units have separate
attack filters. Selecting either clears the damage filter and vice versa.

## Basic attacks

| Type   | Default placement   | Eligible enemies | Priority among eligible targets |
| ------ | ------------------- | ---------------- | ------------------------------- |
| Melee  | Ground              | Ground only      | Standard targeting              |
| Ranged | Ground or high tile | Air and ground   | Air first, then ground          |

Attack kind determines deployment by default. Healing uses ranged placement. Units without a basic
attack use their configured placement. Only supply a placement override for an explicit exception.
Deployment never grants air targeting or changes damage.

Apply range, visibility and other eligibility checks before ranking targets. Use normal targeting within
each priority group. An ineligible flyer must never prevent a ground attack. Air priority applies to
offensive basic attacks and the fallback search below. It does not redirect
healing or reactive effects.

Select a target afresh at the start of every basic attack, even when the previous target remains valid.
Remember the selected target for this deployment. A new enemy never redirects a projectile in flight.

Both types attack one target at full basic attack power without distance falloff. Normal defenses and
damage modifiers still apply. Include the unit's own tile unless the design specifies a blind spot.
Record placement, range, block count, attack interval, damage type and stats for each form.

## Single-target offensive skills

Evaluate a ready skill independently of the basic attack timer. A unit deployed with full skill points
can cast before its first attack. An attack on cooldown does not delay a cast. Start each deployment
with no remembered target and clear it on retreat or death. Skill searches never update attack history.

1. Follow any explicit skill targeting rule first (for example, highest maximum HP).
2. Otherwise recheck the most recent basic attack target against the skill's eligibility rules at cast
   time. Discard dead, departed, out-of-range or untargetable enemies, including undetectable enemies.
3. If there is no such target, including before the first attack, rank eligible skill targets using the
   basic attack priorities. Use the skill's range and eligibility overrides.
4. If no legal target exists, wait without spending skill points or starting cooldown. Retry when a
   target becomes eligible, even if the next basic attack is still on cooldown.

For example, a ranged character attacks a ground enemy and a flyer enters range. A default single-target
skill cast before the next basic attack still hits the ground enemy if eligible. The next basic attack
selects the flyer, and a subsequent skill follows that selection while it remains valid.

Use `trigger: 'SINGLE_ENEMY'` for a direct single-enemy cast. The script receives `target` in
`onStart`, and DSL start actions can use `target: 'target'`. Supply a trigger grid for a custom
search area or set `targeting.priority` (e.g. `highestMaxHp`) to bypass attack history.
Keep area, healing, reaction, ammo and self-buff skills on their own trigger rules.

### Range at cast time

For `SINGLE_ENEMY`, use the trigger grid if supplied, then `targeting.rangeGrid`, then the unit grid.
Apply the current unit extension plus `targeting.rangeExtend`. With `targeting.noRangeExtend` only
the skill extension applies. For example, a three-tile line with +1 from equipment and +1 from the
skill reaches tile five, or tile four if the skill ignores equipment. This leaves basic range unchanged.

`CUSTOM_RANGE` grids stay fixed by default. Cipher sets `trigger.extendCustomRange` to true so the cast
check includes the same permanent extension as the Patron search. Temporary bonuses do not expand
that grid. Test targets on the last eligible tile and one tile beyond it, before and after a range buff.

## Character exceptions

Document each exception in the character design and player-facing text. Specify its targets, trigger
and duration. A temporary override ends with the skill. Examples include:

- Changed air eligibility or priority, attacking all blocked enemies, multiple targets, splash or area attacks.
- Minimum range, blind spots, unusual attack timing or placement.
- Healing instead of attacking, healing immunity, regeneration or healing on hit.

For example, Hysilens is melee. During her skill, taking damage from a living, deployed ground enemy
gives her a 50% chance to apply DoT to that attacker. Dealing damage does not trigger it.
Her separate damage reduction against enemies with DoT does not require the skill.
Natasha targets injured allies, including herself. Guinaifen's splash is an explicit character effect.

## Migration checks

- Load both forms without legacy fields. Check the expanded `basicCombat` object, deployment, attack
  filters and range preview. Verify a mixed roster still exposes vanilla class filters for vanilla units.
- Before retiring the test roster, compare each replacement's two forms against the approved design.
  Remove the roster generator and its table lookup with the temporary plugin. Keep standalone records
  and the shared defaults independent of the roster.
- Test a mixed air/ground wave, only ground targets, an out-of-range flyer and a melee unit facing only
  flyers. Verify single-target hits, equal power at near and far range, own-tile coverage and skill expiry.
- Deploy with full skill points both with and without an eligible enemy. Verify a cast before the first
  attack or, if no enemy qualifies, retained points and no cooldown until one enters range.
- Test casts during attack cooldown, before and after a target switch, after death, range exit or loss
  of visibility, and after redeployment. Verify explicit overrides and that an old deployment's target
  gets no preference even if still alive.
- Test exceptions independently, including healing with flyers nearby and incoming versus outgoing hits.
  Run vanilla regression tests alongside plugin tests.

## Archive review and deferred work

Source: [羁绊角色档案](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx), 21 December snapshot.
The scope covers deployment, block count, basic targeting, attack grids, multipliers and splash.
Only the temporary test roster still receives a table override. No new active skill or talent is supplied for a placeholder.

- March 7th, Aventurine and Cerydra deploy on the ground but use ranged attacks. Jade uses a melee
  attack from a high tile. High-tile deployment also allows ground tiles under the usual board rules.
- An archive count of zero still includes the operator's own tile. The range diagram's origin is
  always included. Natasha, Welt and Silver Wolf LV.999 use a provisional block count of 0 in both
  forms until the design specifies a value. [ASSUMED] The Herta uses 1, like the other ranged characters.
  Ruan Mei had no matching directory entry and retains her recorded form data.
- [ASSUMED] Hyacine's 10% heal uses her own maximum HP. Healing splash uses the primary heal amount
  times the listed splash ratio. Existing damage types and provisional panel values are retained.
- The basic change does not implement new secondary systems such as Toughness reduction. Existing
  skills that use the owner's current attack range follow the updated grid.

### Skill and talent differences to review separately

| Character  | Retained implementation                                       | Archive design                                                                                          |
| ---------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Cipher     | Highest-max-HP Patron, previous search area and shared payout | Record non-true damage in range, single target in the eight surrounding tiles, Vulnerability and Weaken |
| March 7th  | Shield the lowest HP injured ally                             | Area arrow rain and Freeze                                                                              |
| Evernight  | Heal and speed up the jellyfish                               | Reduce the summon deployment timer and carry over excess                                                |
| Mydei      | Pay HP and deal max-HP-based damage                           | Area ATK damage and a three-second stun                                                                 |
| Sunday     | Stop attacking to provide continuous buffs and energy         | Immediate energy recovery and four-second damage buff                                                   |
| Aglaea     | Share speed stacks and trigger follow-ups                     | Redeploy or accelerate Garmentmaker                                                                     |
| Black Swan | Apply DoT                                                     | Also deal an initial direct hit                                                                         |
| Anaxa      | Unfinished skill left alone                                   | Single-target hit and three bounces                                                                     |
| Hysilens   | Uses the incoming-damage trigger from PR #56                  | Incoming damage during the skill can apply DoT to the attacker. Implementation belongs to PR #56.       |

PR #56 introduced the Guinaifen and Natasha changes. Guinaifen uses `SINGLE_ENEMY` for her skill.
