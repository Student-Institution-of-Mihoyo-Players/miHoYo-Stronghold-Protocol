---
name: hsr-character-plugin
description: >-
  Build, maintain, integrate and verify Honkai Star Rail (HSR / 崩铁) character plugins in MiHoYo-Stronghold-Protocol.
  Use for character design records, combat kits, shared bonds, summons, character art, voice, Spine, media packages
  and review fixes involving hsr-* plugins.
---

# Honkai: Star Rail character plugins

Start with [plugins/AGENTS.md](../../../plugins/AGENTS.md). Run commands from the target checkout root.
For a plan or review only, inspect and report without applying changes.

## 1. Choose the scope

- **Maintenance or review** — inspect the plugin, requested changes and relevant evidence first. Keep working features
  intact. Load only the applicable references below. Skip design intake for an art crop or packaging fix.
- **New character or changed gameplay** — use [design intake](references/design-intake.md) before coding. Follow the
  requested form and source through the character, related bonds and summon records. Ask once for unresolved decisions
  that matter after inspection.
- **Unattended** (e.g. 不要问我问题) — skip questions, use already authorized defaults and continue independent work.
  Report unresolved decisions. **Prototype** (e.g. 允许临时数值) permits only the specified substitutions.
  Either modifier can apply to maintenance or multiple characters.
- **Multiple characters or shared mechanics** — plan common dependencies once. Read
  [shared bonds](references/shared-bonds.md) before adding timers or changing Currency Protocol. Test standalone and
  combined behavior. Do not assume another plugin is installed.

## 2. Implement the smallest supported change

Use [mechanics and CI](references/mechanics-and-ci.md) for schema, normal and elite forms, localized traits,
summon lifetimes, packaging lists and media-free tests. Start new plugins with the closest repository template.

1. Prefer declarative content (skill and trait DSL).
2. For stateful mechanics beyond DSL, use a sandboxed script with only `sp:sdk@1` and plugin-relative imports.
   Use public hooks. Verify trusted execution and SES Worker execution separately.
3. If neither supports the design, identify the missing primitive. Check existing authorization for the proposed
   core change before requesting permission. Read [server/sim/AGENTS.md](../../../server/sim/AGENTS.md) before
   simulation edits. Keep shared code deterministic and character-specific text in the plugin.

For media work read [media and assets](references/media-and-assets.md). Locate files the user identified.
Store canonical first-party runtime media (and retired placeholder archives) in the sibling assets repository
`../miHoYo-Stronghold-Protocol-assets` (`Student-Institution-of-Mihoyo-Players/miHoYo-Stronghold-Protocol-assets`),
never as the permanent copy in this game repository or `.cache/plugin-assets/`. Inside this repository, keep
`plugins/<id>/{assets,fx,voice}/` Git-ignored as the local runtime working/install directory only. Leave unsupported
slots empty and document omissions. Never hand-edit locks or generated game data. Keep package-lock.json free of
unrelated changes.

## 3. Check impact and finish in dependency order

The helpers below run from the repository root. Replace example IDs with actual plugin folder names.
Pass all requested IDs together. Use `--base <ref>` to include committed changes relative to a known base.
The default HEAD covers staged, unstaged and untracked source changes.

```bash
node .agents/skills/hsr-character-plugin/scripts/check-plugin-impact.mjs hsr-aglaea
```

1. Inspect the report before editing existing plugins and again before delivery. A stale pin exits nonzero.
   Review absent media, other edited plugins and related event providers. For new plugins run after scaffolding.
2. Finish definitions, tests, documentation, release wiring and formatting first. Regenerate affected roster data
   as described in [shared bonds](references/shared-bonds.md). Pack each changed plugin with
   `node tools/plugin.mjs pack <id>`, including after README edits. Refresh a separate release lock when applicable.
   Recheck after any subsequent change to locked inputs. When media changed, migrate the locked runtime media (and move
   any retired placeholder files to `archive/`) into a new branch in `../miHoYo-Stronghold-Protocol-assets`, rebuild
   and verify `dist/miHoYo-Stronghold-Protocol-assets.zip` (`npm run build -- --bump=none`,
   `npm run check -- --require-dist`, `npm test`), and verify bundle installation + `npm run assets:pull -- --local --dry-run`
   in this repository.
3. Run [verification](references/mechanics-and-ci.md#6-verification-command-bundle--pr-hygiene), including targeted
   tests, static checks and bundle/ZIP round-trip checks. Run [Chrome checks](references/mechanics-and-ci.md#5-real-chrome-verification--studio-smoke-test)
   for changed visual or runtime paths. Fix failures and rerun affected checks. A skipped check stays unverified.

## 4. Report evidence

Separate **gameplay** (tested mechanics and variants), **media** (per-slot availability and substitutions) and
**release readiness** (locks, packaging, tests, install, visual checks). State remaining gaps even when other
checks passed. For partial work give the specific missing evidence or input. Do not claim an unobserved outcome.

## 5. Delivery Contract

- **Stop in a verified local state by default**: Do **not** run `git commit`, `git push`, or `gh pr create` unless the
  user explicitly asks to commit/push/open a PR.
- When reporting back, always include:
  1. Summary of implemented/fixed mechanics, bonds, traits, and `[ASSUMED]` notes.
  2. Sibling assets repository branch/status (`../miHoYo-Stronghold-Protocol-assets`), built V5 bundle path
     (`../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip`) with size and SHA-256 (or why
     the sibling repo was unavailable), and confirmation that zero media files are tracked by Git in this repository.
  3. Exact verification commands run and pass/fail summary (plus Chrome screenshot/smoke status).
  4. Quick manual test instructions (`/studio/` Trial Battle and local match room command).
- When the user asks to commit/push/open a PR, follow the repository branch naming convention in `AGENTS.md`, use
  [.github/pull_request_template.md](../../../.github/pull_request_template.md), separate local vs GitHub Actions results
  with the head commit SHA, and attach before/after screenshots for visual changes. When first-party media changed,
  open **two cross-linked PRs** — one on a new branch in `miHoYo-Stronghold-Protocol-assets` and one in
  `miHoYo-Stronghold-Protocol` — and leave root `assets.lock.json` pinned to `main` until the assets PR merges (then
  sync it via `npm run assets:pull -- --local` or `--tag <tag>`).

## HSR combat roles

For compact `hsr-*` and `currency-roster-test` operators, omit `profession`, `subProfessionId` and `subProfessionName`. Declare `attackKind`, `dmgType` and `position`. Set `canHitFly` when overriding the default.
Valid legacy class values are ignored for these operators. Other compact operator plugins still require
`profession` and `subProfessionId`.

Use the [combat reference](../../../docs/HSR-COMBAT.md) and its JSON example before authoring.
Check the following when creating or migrating an operator.

1. Store standalone values in the operator file. Keep character IDs out of shared defaults and new
   standalone characters out of the temporary roster table. Check both forms for block count, interval,
   range including the origin unless explicitly excluded, and deployment.
2. Check ordinary single hits at near and far range, mixed air/ground targeting and explicit exceptions.
   Preserve `basicCombat` in expanded data. Never infer bond or equipment eligibility from a legacy class.
3. For `SINGLE_ENEMY`, test a full-SP deployment, lost targets, attack cooldown and the extended range
   boundary. Test `noRangeExtend` separately if used. Keep fixed custom areas fixed unless the design
   explicitly scales them. Verify skill effects expire and normal attacks resume as designed.
4. Validate both forms, deployment previews and filters alongside a vanilla operator. Report design
   gaps and any untested cases. Keep deferred skill redesigns separate from combat migrations.
