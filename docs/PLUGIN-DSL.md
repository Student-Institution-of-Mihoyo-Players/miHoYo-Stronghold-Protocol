# Plugin DSL (P2)

For plugin authors. Purely declarative JSON — executes zero plugin code. The compiler is `compileDsl(spec, { bb, chess, def })` in `server/sim/content/dsl/compile.js` (returning standard `Kit` hooks), and prep effects run through `server/match/dslMeta.js`. Machine-readable vocabulary: `schemas/dsl.schema.json`. Design spec: `DESIGN §32.7`.

Vanilla matches never touch these files. Data plugins attach battle specs under `kit.dsl` on operator records (compiled via `kitOf`) and prep specs under manifest `dsl` entries (registered by the match host; Section 9). Unit tests can pass compiled results into `makeBattle({ kits })`.

## 1. Spec Shape

```json
{ "dsl": 1,
  "pluginId": "my-plugin",
  "budget": 8000,
  "skill": { "kind": "duration", "mods": { "atkPct": { "bb": "atk" } } },
  "talents": [ { "when": "battleStart", "do": [ { "dp": { "amount": 1, "fx": false } } ] } ],
  "meta": { "key": "effect:my-plugin:income", "on": [ { "when": "income", "if": { "round": 3 }, "do": [ { "funds": { "amount": 15, "setIncome": true } } ] } ] } }
```

- `dsl` must be `1`.
- `pluginId`: 1–64 chars `[A-Za-z0-9_-]`. Supplied by host (`opts.pluginId` / `def.raw.pluginId`); mismatched or missing IDs throw `PLUGIN_DSL_PLUGIN_ID` (no shared unnamed bucket).
- [ASSUMED] Expression nesting and node count cap at `64` (`PLUGIN_DSL_LOOP` / `PLUGIN_DSL_VALUE`), `then` chains cap at `4` levels; `compileDsl`/`validateDsl` enforce these even beyond `schemas/dsl.schema.json`.
- [ASSUMED] Content builders reject invalid specs up front; if runtime compilation still fails (`PLUGIN_DSL_*` / `PLUGIN_DATA_BOUND`), that battle aborts as `forced` (`content:dsl`, `result.errors > 0`) without falling back to an empty or generic kit.
- `budget`: optional integer `1..10000000` (default `8000` `[ASSUMED]` actions per plugin per battle).
- `skill` defines the default skill; `skills` overrides additional skill IDs. Omitted `duration`/`sp`/`initSp` fall back to operator data; omitted `ammo` evaluates to `0` (`ammo` required for ammo skills); always specify `kind` cleanly. `on` accepts `start` / `end` / `hit` / `attack` / `tick` (`on.start` precedes `skillStart`).
- A duration skill may set `endCooldown` in seconds. SP can recover during this period, but the next cast waits for it to finish.
- A trait may set `splashRadius` (tiles) and `splashScale` (damage multiplier for secondary targets) on basic attacks.
- For a `duration` skill, `attack.noAttack: true` suspends basic attacks while the skill is active.

Disallowed keys: `loop`, `while`, `for`, `code`, `js`, `eval`, `external`, `script`, `import`.

## 2. Triggers

Operator-owned prep traits can use `meta.on` with `prepEnd` for `<休整期结束时>` effects. It dispatches through the match's `onPrepEnd` hook. A prep trait that adds layers to its own active bonds declares one `bondActive` condition and one literal bond ID per bond; `selfActive` applies to battle layer actions only.

`always`, `deploy`, `battleStart`, `attack`, `hitDealt`, `hitTaken`, `kill`, `allyDeath`, `skillStart`, `skillEnd`, `every`, `hpBelow` (`[ASSUMED]` engine mappings: `always` runs at install if alive else once on first `deploy`; `hitDealt`/`hitTaken` ignore `dsl`-tagged hits to avoid self-recursion; `every` requires `seconds >= 1/30`; `hpBelow` arms per drop below threshold). `cooldown` (seconds) resets on redeploy (`deploySeq`); defeated units only run `battleStart`, `allyDeath`, and `deploy`. Conditions run first; `chance` rolls last on `battle.rng` (missed rolls spend 0 budget).

`damageDealt` runs on the engine's `damageApplied` hook after positive damage settles on a surviving enemy. Fully blocked, cancelled, or zero-damage hits, HP loss, lethal hits, and damage tagged `dsl` are excluded. Settlement checks the final damage amount before special HP rules, so the hook can fire even if those rules remove zero HP. Use the `damageType` condition to match the final damage type (`phys`, `arts`, `true`, or `elemental`).

## 3. Conditions, Targets & Values

- **Conditions**: `chance`, `targetHas`, `selfHpBelow`, `enemiesInRange` (`>= n`), `bondActive` (`{ "id", "tier" }`), `skillActive` (`true` or exact skill ID).
- **Targets**: `self`, `target`, `source`, `alliesInRange`, `enemiesInRange`, `enemiesInRadius`, `lowestHpAlly` (damaged allies in range only), `allAllies` (owner's team only; omitted target defaults to `self`).
- `{ "ownedToken": "token_x_…" }` selects living, deployed summons with that token ID belonging to this exact operator instance. It is useful for a summoner's heal or buff without affecting other allies or another player's copy.
- A `spawnToken` action may set `uniqueOwner: true` to skip spawning while that operator instance already has a living, deployed token with the same ID.
- `[ASSUMED]` `{ "enemiesInRadius": 1.5 }` supports `at` (`self`/`target`/`source`/`lastSpawn`), `shape` (`radius` or `chebyshev`), and `includeStealth` (e.g. Kazemaru's substitute paper craft).
- **Values** (one operation key per object, else `PLUGIN_DSL_VALUE`): literal number, `{ "bb": "key", "default"?: n }`, `{ "talent": [idx, "key"] }`, `{ "trait": "key" }`, `{ "stat": "atk", "of": "self|target|source|lastSpawn" }`, `{ "batMod": ... }`, plus `add`, `sub`, `mul`, `div` (runtime `/0 -> 0`; literal `/0` rejected), `min`, `max`. Non-finite numbers collapse to `0`.

## 4. Actions

Every action delegates directly to built-in engine helpers: `buff` (`addBuff`, auto-tagged `plugin:<id>`), `status` (`applyStatus`), `damage` (`dealDamage`, auto-tagged `dsl`; `lose: true` uses `loseHp` respecting `minRemain`, `from: "lastSpawn"`, optional `times: 1..8`), `heal`, `sp`, `dp` (`addDp`), `push` / `pull`, `spawnToken` (`tile: "around"` or `{ r, c }`, `stop: true`), `layers` (`addLayers`), `shield` (visible unless `visible: false`), and `fx` (`0.3.1` custom `{ kind: "plugin", id, at, dur <= 30 }`, see [PLUGINS.md §9](PLUGINS.md#operator-effects-031)).

`statusZone` snapshots a ground position at cast time. Set `at` to `self` (default), `target`, `source`, `lastSpawn`, or `firstEnemyInRange` (uses attack target priority). If the anchor exists, the zone applies `key` and optional `value` through `applyStatus` to targetable enemies within `radius`. Radius and duration accept value expressions and are capped at 10 tiles and 30 seconds. The effect applies immediately and refreshes every three battle ticks until expiry, including after the caster dies or retreats. Enemies leaving the area can retain the status for up to one pulse plus one tick. Each pulse consumes one action, regardless of target count. Optional `fx` emits a procedural effect at the fixed position. A `blackHole` zone also appears in battle snapshots. If the plugin exhausts its budget, refreshes stop and the range indicator expires by the last successful pulse's deadline.

`[ASSUMED]` `then` chains up to 4 levels (placed beside an action or inside its object, never both) and runs per-target for targeted actions (`damage`, `status`, `buff`, `heal`, `sp`, `push`, `pull`, `shield`) or once after completion for others.

`damage.interval` [ASSUMED] applies a periodic damage buff to each chosen target. Hits are due at successive
multiples of the interval (1/30–30 seconds) after application, for a total of `times` hits (1–8, default 1).
Each hit lands on the first simulation tick at or after its due time and uses the amount calculated on
application, applies the target's mitigation, and bypasses dodge by default. The buff stays on the target as it moves
out of range, and each application from the same source and skill keeps its own clock and remaining ticks. `then` runs when the buff is applied.

## 5. Budgets & Reentrancy

Action budgets count executions (1 per action node regardless of AoE hits) so outcomes stay bit-identical across machines. Exceeding budget cancels timers and strips `plugin:<id>` buffs for that plugin cleanly, logging `plugin:<id>` (`battle._handlerError` / `m.simErrorLog`) while keeping engine skill buffs and other plugins intact. Shared Unite/Boss battlefields share one battle counter (`WeakMap` on `Battle`).

## 6. Prep Effects (`meta`)

Each `meta.on` entry supports `when`: `roundStart`, `prepEnd`, `income`, `buy`, `sell`, `refresh`, `merge`, `levelUp`, `battleResult`; `do`: `funds` (`setIncome: true` `[ASSUMED]` overrides `ev.income >= 0`), `layers`, `gainItem`. `meta.key` must be `effect:<pluginId>:<local>` (enforced by `registerDslMeta`; never overrides `band:` / `global:`). Combat-only conditions (`selfHpBelow`, `enemiesInRange`, `skillActive`, `targetHas`) reject cleanly with `PLUGIN_DSL_CONDITION`. Lee income benchmark compares directly via `compileDslMeta`.

## 7. OfficialParity Examples

Verified bit-for-bit in tests against official kits (without modifying vanilla kits):

- **Duration**: Earthspirit (+ATK% over default 25s).
- **Ammo**: Insider default skill (`ammo` + `batMod` + `taunt: -1` + ranged priority).
- **Talent Trigger**: Texas S2 (Sword Rain: +DP + Fx -> 2× Arts damage + Stun, opening talent +1 DP silent, `targeting.rangeGrid: "skill"`, `noRangeExtend: true`).
- **Summon**: Kazemaru (HP loss 50% if >= 1 -> `spawnToken` around + Chebyshev `<= 1` incl. stealth within first 20s; summon recall at end remains outside DSL).
- **Prep**: Lee (R1/R2 income 0, R3 income 15 via `setIncome: true`).

## 8. Error Codes

`validateDsl` returns `{ ok, problems: [{ code, path, zh }] }`; catalogued in `shared/plugins/errors.js` (`node tools/plugin.mjs errors`):
`PLUGIN_DSL_SHAPE`, `PLUGIN_DSL_VERSION`, `PLUGIN_DSL_PLUGIN_ID`, `PLUGIN_DSL_BUDGET`, `PLUGIN_DSL_LOOP`, `PLUGIN_DSL_TRIGGER`, `PLUGIN_DSL_CONDITION`, `PLUGIN_DSL_ACTION`, `PLUGIN_DSL_TARGET`, `PLUGIN_DSL_EVERY`, `PLUGIN_DSL_NUMBER`, `PLUGIN_DSL_DIV0`, `PLUGIN_DSL_VALUE`, `PLUGIN_DSL_SKILL`, `PLUGIN_DSL_META`, `PLUGIN_DSL_TALENT`.

## 9. Integrating into Data Plugins

Attach combat specs under compact operator `kit.dsl` (`permissions: ["data.add", "dsl"]`) and prep files under manifest `"dsl": ["dsl/income.json", …]` (`permissions: ["dsl"]`; data goes into `data.dsl[<pluginId>]` and affects `cs`). Numeric literal bounds follow `max(10 × vanillaMax, 64)` (`PLUGIN_DATA_BOUND`); `potDown` cannot set `dsl`/`pluginId`; other plugins cannot patch another plugin's `dsl`. See `plugins/_template/content/` (`node tools/plugin.mjs new dsl <id>`).

## 10. Operator Traits (`0.3.1`, #671)

Data plugins may declare `trait: { "desc": "...", "dsl": "data/trait.json", "translations": { "en": "..." } }` (or inline object / `kit.dsl.trait`, never both; forms inherit unless `forms.normal.trait` / `forms.elite.trait` overrides; `schemas/operator-trait.schema.json`). Existing operators only need `{ "op": 1, "charId": "char_4145_ulpia", "trait": { … } }` with `data.add`, `data.patch`, `dsl`; add `"overrides": ["trait:char_4145_ulpia"]` to replace rather than stack atop official Garrison Attributes (`[ASSUMED]`).

New gameplay plugin characters should each declare a trait. For a layer-based plugin bond, put the character's layer-grant trigger and amount in that operator-owned trait's DSL, such as `meta.on` with `when: "gain"` and a `layers` action. Keep its displayed `desc` to the trigger and grant in the official style (`<获得时>【奇兽花园】层数+2`). Put combat role and skill characteristics in the separate info line below the trait (`traitBase.desc` for compact operators), and details in the skill description. The bond record reads the accumulated layers; its strip icon's small number displays those layers, separately from the member activation count. This is an authoring convention, not a schema-enforced requirement for legacy records.

```json
{ "dsl": 1, "meta": { "on": [
  { "when": "gain", "do": [{ "gainItem": { "item": "chess_item_3_07_e_a", "count": 1 } }] }
] } }
```

- **Prep Triggers**: `gain` (once for the resulting form, including a merged Elite, excluding in-place promotion), `deploy` (Bench/temp-Bench -> board only), plus `roundStart`, `prepEnd`, `buy`, `sell` (fires once per sold piece's form `[ASSUMED]`), `merge`, `levelUp`, `battleResult` (once per held character prioritizing Elite). Suzuran / _SERVER_GAIN_ respects forced-trigger Investor multipliers cleanly (`gainItem.count`: `1..64` `[ASSUMED]`).
- **`elementBurst` & Per-Battle Caps**: supports `element` (`neural`, `erosion`, `burn`, `apoptosis`, `necrosis`), `targetOnField`, `selfOnField`, and `layers.bond: "selfActive"` with `maxPerBattle` (`1..1000000` `[ASSUMED]`; Thief/Theresa bonus stacks outside node cap, capped globally at `999`). `[ASSUMED]` Battles deploying units with stack-granting combat Traits simulate server-side from `BattleSpec` even when `SP_VERIFY=off`. Cross-plugin references validate against sibling plugin folders via `check --strict`.

### Battle result layer grants

Use `{"layers":{"bond":"highestActivePerPair","amount":1}}` only on `battleResult` with a positive integer amount. Each pair of surviving board chess pieces grants that amount to one active bond with the most layers. Ties use ascending bond ID. No active bond or no complete pair grants nothing.
An unconditional operator gain entry may specify `gainLayerCap` (1–64) with only single-layer grants. Each acquisition of the character increases the grant by one per bond up to that cap. The per-player count survives sales and is shared by both forms.
