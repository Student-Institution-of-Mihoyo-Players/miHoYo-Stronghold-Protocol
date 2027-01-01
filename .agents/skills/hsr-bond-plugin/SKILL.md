---
name: hsr-bond-plugin
description: >-
  Design, implement, review, or rewrite shared Currency Protocol faction and style bonds (阵营羁绊、流派羁绊)
  in MiHoYo Stronghold Protocol. Use for 羁绊文案, 人口 thresholds, 叠层, bond mechanics, co-op attribution,
  character interactions, or bond-specific HUD and media. For a character-only kit use hsr-character-plugin.
---

# Currency Protocol bonds

Start from the requested deliverable. A design discussion can end with a rule sheet. A copy edit should preserve
the live rules. A request to test an interaction can end with a reproducible result. Keep changes within that scope.

Read the repository's `AGENTS.md` and applicable local instructions. Paths in the reference pages start at the
repository root. Choose the relevant pages for the task.

| Task                                                                  | Guidance                                                             |
| --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Define or revise a bond, reconcile a roster with a design brief       | [Design and worked example](references/bond-design.md)               |
| Write or shorten Chinese and English in-game descriptions             | [Description style](references/description-style.md)                 |
| Implement or debug activation, simulation, credit and character hooks | [Mechanics and integration](references/mechanics-and-integration.md) |
| Add a clock, effects or assets, verify a fix, prepare a package       | [Assets and testing](references/assets-and-testing.md)               |

## Establish the contract

1. Find the stable bond ID in `plugins/currency-protocol/plugin.json` and its referenced definitions. Search by
   ID across character plugins, simulation, translations and tests. Display names and directory names can change.
2. Use the design team's latest approved rules. Distinguish a proposed change, a shipped mechanic and a placeholder.
   If evidence conflicts, identify the difference and clarify only decisions that affect the requested outcome.
   Record provisional implementation choices under `[ASSUMED]` in the relevant code and design notes.
3. Assign ownership of each trigger. A character's trait owns its layer grant. A shared bond owns its thresholds
   and common effect. Inspect the existing event contract before editing another plugin.
4. Preserve unrelated work. Use the existing checkout and branch unless directed otherwise. Store canonical first-party
   runtime media in the sibling assets repository (`../miHoYo-Stronghold-Protocol-assets`) and keep media out of Git in
   this repository. Treat commits, pushes, uploads and review replies as separate actions requiring authorization.

## Finish

Show the player-visible result in the user's language. For implementation work, report the tested cases,
observed numbers, remaining assumptions, and what was simulated versus viewed in game. When media changed, report the
sibling assets repository branch and built V5 bundle path (`../miHoYo-Stronghold-Protocol-assets/dist/miHoYo-Stronghold-Protocol-assets.zip`)
with its SHA-256 (and open paired cross-linked PRs in both repositories when asked to open PRs). Identify pending
features and skipped checks. Keep a draft or local preview local when requested.
