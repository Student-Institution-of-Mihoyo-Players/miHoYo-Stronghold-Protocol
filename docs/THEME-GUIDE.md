# UI Theme Creation Guide

This guide explains how to build a custom UI theme pack from scratch (`0.4.0+`). For the full technical field & slot specification, see [THEMES.md](THEMES.md) (which is authoritative if the two differ).

An immediately importable sample theme lives at [examples/ui-theme-demo](examples/ui-theme-demo/theme.json) ("Neon Dusk (Demo)"): a few colors, 5 UI image slots, 2 nine-slice frames, 1 animated banner, and 1 Spine mini-character — all original artwork. Using it as a side-by-side reference is the fastest way to start.

## 1. What Themes Can Customize

UI themes are client-side browser skins imported locally: they never upload to the server, teammates cannot see them, and gameplay is untouched.

| Customizable                                                                                 | Not Customizable                                                   |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 12 official color keys, plus CSS UI color & animation timing tokens                          | Operator, enemy, map, or combat VFX appearance                     |
| 40+ UI image slots: top bar, countdown, ready button, shop, card frames, tier badges, modals | Gameplay rules and numbers                                         |
| Phase banners (Unite, Battle Over, Final Assault, etc.)                                      | Layout geometry (elements keep their position & size)              |
| 13 official theme voice triggers                                                             | Official prefab-layered HUD animations (_Ursus United_, _Closure_) |
| Funds-box mascot character (static/animated image or Spine chibi)                            |                                                                    |

To replace operator artwork for an entire room, use server-installed plugins instead ([PLUGINS.md](PLUGINS.md)).

## 2. Build Your First Theme in 5 Minutes

1. Create a folder (e.g. `my-theme`) with a UTF-8 file named `theme.json`:

   ```json
   {
     "spTheme": 1,
     "id": "my-first-theme",
     "name": "My First Theme",
     "author": "Your Name",
     "version": "1.0.0",
     "colors": { "skinLightColor": "#FF8A3D", "countdownHintColor": "#FF3D6E" }
   }
   ```

2. Open the game -> **Settings -> UI Themes -> Import Folder** (or zip it first and click **Import Theme Pack**).
3. It activates automatically and prints an import report below. Start a match to see the orange funds accent, Ready border, and warning countdown!
4. Re-import after edits — matching `id` replaces the existing entry cleanly.

To scaffold a blank `theme.json` pre-populated with every slot, banner, and voice trigger, run `node tools/theme-template.mjs my-theme` (also see [examples/ui-theme/theme.json](examples/ui-theme/theme.json)). Empty entries are ignored cleanly.

## 3. `theme.json` Fields

| Field                                | Required | Description                                                                                                                                                                 |
| ------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spTheme`                            | Yes      | Must be `1`                                                                                                                                                                 |
| `id`                                 | Yes      | Lowercase letters, digits, `-`, `_`, max 40 chars, starting with letter/digit (`terminal` reserved; `ac_n_initial`, `ac_n_iron`, `ac_s_closur` reserved for official packs) |
| `name`                               | Yes      | Display name (max 40 chars)                                                                                                                                                 |
| `author` / `version` / `description` | No       | Author (<= 40), version (<= 32), short description (<= 300). Invalid lengths reject the pack                                                                                |
| `thumbnail`                          | No       | Card thumbnail (recommended `192×108`; `preview` accepted though currently hidden)                                                                                          |
| `colors`                             | No       | Official color keys (Section 4)                                                                                                                                             |
| `tokens`                             | No       | UI CSS tokens (Section 4)                                                                                                                                                   |
| `images`                             | No       | UI image slots (Section 5)                                                                                                                                                  |
| `banners`                            | No       | Phase banners (Section 6)                                                                                                                                                   |
| `voice`                              | No       | Theme voice lines (Section 7)                                                                                                                                               |
| `character`                          | No       | Funds mascot character (Section 8)                                                                                                                                          |

All file paths are relative to `theme.json` using `/` (no URLs, absolute paths, or `..`). Images support PNG, JPG, WebP (incl. animated), and APNG; audio supports OGG and MP3. Invalid individual entries are dropped with diagnostics (Section 10) while the rest still imports.

## 4. Colors & CSS Tokens

`colors` uses official hex keys (`#RGB`, `#RRGGBB`, or `#RRGGBBAA`) during matches:

| Key                               | Where Used                                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `skinLightColor`                  | Accent color: shop funds highlight, spectate borders, ready pill, normal countdown digits, shop level card, free refresh, phase pills |
| `skinDarkColor`                   | Shop bar top border, shop level card border                                                                                           |
| `bondColor`                       | Alliance name & icon tint on Regulation cards (when card frame slot is set)                                                           |
| `bondIconColor`                   | Top-bar Alliance badge glyph tint                                                                                                     |
| `chessNameColor`                  | Operator name on Regulation cards (when card frame slot is set)                                                                       |
| `saleColor1` / `saleColor2`       | Sell badge & detail price / sell card text                                                                                            |
| `destroyColor1` / `destroyColor2` | Discard badge / discard card text                                                                                                     |
| `countdownHintColor`              | Warning countdown color                                                                                                               |
| `obIconColor`                     | Spectator icon                                                                                                                        |
| `garrisonIconColor1`              | Attribute label tint                                                                                                                  |

(`garrisonIconColor2` and `garrisonIconColor3` are accepted cleanly though unused.)

`tokens` overrides the colour roles and other design variables ([UI-STYLE.md](UI-STYLE.md) §1: `--bg-0`–`--bg-4`, `--bg-glass`, `--line*`, `--paper`, `--accent-*`, `--gold`, `--amber`, `--orange`, `--red`, `--info`, `--text-*`; the 0.4 names `--mint-*` / `--ice*` still work, `--diff-*`, `--tier-1`–`--tier-6`, `--t-fast`/`--t-med`/`--t-slow` `0–2000ms`, `--ease-out`/`--ease-in-out`; full reference in [PLUGIN-GUIDE.md](PLUGIN-GUIDE.md)). Example: `"tokens": { "--t-fast": "0s" }`.

## 5. UI Image Slots

Keys in `images` map to either a path string or `{ "src": path, "slice": [top, right, bottom, left] }` (9-slice, Section 5.1).

![Covenant slots](img/theme-guide/covenant-slots.jpg)

_Fig 1: Covenant shop rest phase with demo theme applied._

![Regulation slots](img/theme-guide/regulation-slots.jpg)

_Fig 2: Regulation shop adds dedicated refresh, freeze, money badge, and character card slots._

### 5.1 Four Draw Modes

| Mode    | Effect                                                                     | Best For                      |
| ------- | -------------------------------------------------------------------------- | ----------------------------- |
| Stretch | Stretches image across element box over base background                    | Backing plates, gradient bars |
| 9-Slice | With `slice`: preserves 4 corners, stretches edges, leaves center unfilled | Framed buttons & boxes        |
| Contain | Scales proportionally centered inside box                                  | Dials, emblems                |
| Icon    | Replaces small indicator icons                                             | Tier & rank badges            |

`slice` values are 4 CSS-pixel integers `[top, right, bottom, left]` measuring border thickness. `chess_frame_*` defaults to `8px` slice if omitted. Drawing at 2× reference resolution is recommended for HiDPI displays (keep `slice` in 1× CSS px).

### 5.2 Image Slot Reference

Reference sizes measured at `1600×900` (Covenant funds mascot `~102×50`; Regulation character card `~191×212`, mascot area `~175×154`):

**Top Bar**

| Slot               | Location                          | Mode                          | Ref Size |
| ------------------ | --------------------------------- | ----------------------------- | -------- |
| `hud_player_info`  | Center HUD bar (round, phase, LP) | Stretch; 9-slice with `slice` | `588×55` |
| `img_check_player` | Left spectate-self button         | Stretch (aspect fit)          | `46×38`  |
| `img_check_enemy`  | Right inspect-enemy button        | Stretch (aspect fit)          | `81×38`  |
| `countdown`        | Behind top-right timer            | Contain                       | `101×71` |
| `countdown_outer`  | Countdown outer frame             | Contain                       | `101×71` |
| `prep_ready`       | Ready button                      | Stretch; 9-slice with `slice` | `220×47` |

**Shop**

| Slot                                                       | Location                                                                                     | Mode                          | Ref Size              |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------- | --------------------- |
| `shop_main`                                                | Shop card strip plate                                                                        | Stretch                       | `1070×206`            |
| `shop_level_1` … `shop_level_6`                            | Dispatch Center level card in Covenant shop (hides default `LEVEL` text)                     | Contain                       | `~103×187`            |
| `img_shop_sell_chess_normal` / `img_shop_sell_chess_hover` | Sell drop zone while dragging operator                                                       | Stretch                       | —                     |
| `char_spine_outer`                                         | Plate behind Spine mascot                                                                    | Contain; 9-slice with `slice` | —                     |
| `shop_refresh` / `shop_refresh_lock`                       | Regulation Refresh button (active/locked)                                                    | Stretch                       | `167×72`              |
| `shop_frozen` / `shop_frozen_on` / `shop_frozen_lock`      | Regulation Freeze / Unfreeze / locked button                                                 | Stretch                       | `167×72`              |
| `shop_money`                                               | Regulation coin badge                                                                        | Stretch                       | —                     |
| `shop_char_card`                                           | Regulation right character card                                                              | Stretch                       | `191×212`             |
| `shop_cost_free`                                           | Regulation "FREE" plate                                                                      | Stretch                       | —                     |
| `shop_card_empty`                                          | Empty/bought shop slot (`154×186` Regulation / `130×187` Covenant; 9-slice fills center too) | Stretch / 9-slice             | `154×186` / `130×187` |
| `shop_shadow`                                              | Full-width bottom screen shadow when shop is open                                            | Stretch bottom                | `1600×284`            |

**Cards**

| Slot                                               | Location              | Mode                                   | Ref Size  |
| -------------------------------------------------- | --------------------- | -------------------------------------- | --------- |
| `chess_frame_normal`                               | Tier 1–4 frame        | 9-slice (full card face in Regulation) | `130×187` |
| `chess_frame_level_five` / `chess_frame_level_six` | Tier 5 / Tier 6 frame | Same                                   | Same      |
| `chess_level_icon_1` … `chess_level_icon_6`        | Card tier numerals    | Icon                                   | —         |

**Modals & Overlays**

| Slot                        | Location                                                           | Mode                             |
| --------------------------- | ------------------------------------------------------------------ | -------------------------------- |
| `game_start`                | Protocol Init screen                                               | Cover                            |
| `round_start`               | Round Start popup plate                                            | Stretch                          |
| `round_result`              | Battle Over box (set `slice` if combining with `battleEnd` banner) | Stretch / 9-slice                |
| `help_battle`               | Match Info / Enemy Intel drawer                                    | Frame with `slice`, else Contain |
| `effect_choose_self_select` | Improv personal select modal                                       | Stretch                          |
| `countdown_effectchoose`    | Improv countdown                                                   | Contain                          |
| `boss_damage`               | Leader HP bar                                                      | Stretch / 9-slice                |
| `bond_strip`                | Alliance strip                                                     | Stretch                          |
| `detail_panel`              | Operator detail panel                                              | Stretch                          |

Accepted but unused slots (listed under Unused in import report): `img_check_buff_back`, `img_check_buff_normal`, `img_check_buff_count`, `win_streak`, `effect_choose_group_tip`, `img_shop_sell_equip_normal`, `img_shop_sell_equip_hover`.

## 6. Phase Banners

`banners` replaces phase plate backgrounds while keeping built-in text (`path` or `{ "src", "slice" }`):

| Key            | Where Used                                                         |
| -------------- | ------------------------------------------------------------------ |
| `gameStart`    | Protocol Init screen (fallback phase banner if `game_start` unset) |
| `coop`         | Unite plate                                                        |
| `battleEnd`    | Battle Over result plate                                           |
| `perfect`      | All unharmed result plate (falls back to `battleEnd`)              |
| `finalAssault` | Final Assault plate                                                |
| `bossDamage`   | Leader HP capsule                                                  |

Accepted but unused: `rest`, `effectChoose`, `perfectStreak`.

## 7. Theme Voices

Keys under `voice` map to a single audio path or an array of up to 8 paths (random pick, priority order top-to-bottom, follows Operator Voices slider):

| Trigger                       | Chance | Cooldown (s) | When                                                  |
| ----------------------------- | ------ | ------------ | ----------------------------------------------------- |
| `AUTOCHESS_GAME_START`        | `1`    | `0`          | Protocol Init (or R1 Round Start if opened mid-match) |
| `AUTOCHESS_REST_BOSS`         | `1`    | `0`          | Rest Phase before boss round                          |
| `AUTOCHESS_ALLIANCE_LEVEL`    | `1`    | `0`          | Any Alliance gains stacks                             |
| `AUTOCHESS_SHOP_UPGRADE`      | `1`    | `10`         | Dispatch Center upgraded                              |
| `AUTOCHESS_REST_NO_HP_LOSS`   | `0.8`  | `200`        | First Rest after a flawless fight                     |
| `AUTOCHESS_REST_HIDDEN_BOSS`  | `1`    | `0`          | Hidden Core Rest Phase                                |
| `AUTOCHESS_COUNTDOWN`         | `0.5`  | `0`          | Warning timer threshold once per countdown            |
| `AUTOCHESS_REST_HP_LOSS`      | `0.8`  | `200`        | First Rest after losing LP                            |
| `AUTOCHESS_MERGE_TRIPLE`      | `0.4`  | `5`          | Triple promote reward claimed                         |
| `AUTOCHESS_SAME_OPERATOR`     | `0.3`  | `10`         | Purchased duplicate operator                          |
| `AUTOCHESS_BUY_OPERATOR_HIGH` | `0.3`  | `10`         | Purchased new Tier 4–6 operator                       |
| `AUTOCHESS_BUY_OPERATOR_LOW`  | `0.2`  | `10`         | Purchased new Tier 1–3 operator                       |
| `AUTOCHESS_FREEZE`            | `0.5`  | `15`         | Shop frozen                                           |

Use unique filenames like `cn_001.mp3` so they map cleanly in `anims.voice` (Section 8.2).

## 8. Animated Themes

Three elements support animation: APNG / Animated WebP images, Spine mascots, and `--t-*` UI timing tokens (official prefab HUD layer animations are custom binary layouts not exposed to third-party packs).

### 8.1 Animated Images

- **APNG**: `ffmpeg -framerate 15 -i frame_%03d.png -plays 0 -f apng banner.png`
- **Animated WebP**: export animated WebP in GIMP or script via Pillow / `ffmpeg -c:v libwebp_anim` (`<= 8 MB`, `<= 4096px`).

![Demo Unite banner](img/theme-guide/unite.jpg)

_Fig 3: Demo animated WebP Unite banner._

### 8.2 Spine Character

Supports Spine `3.7`, `3.8` (recommended), `4.0`, and `4.1` (not `4.2`); for `<= 3.8`, uncheck **Premultiply alpha** on export (`<= 4096×4096`, `<= 8 MB` each):

```json
"character": {
  "spine": {
    "skel": "character/neon.json",
    "atlas": "character/neon.atlas",
    "textures": ["character/neon.png"]
  },
  "anims": {
    "idle": "Idle",
    "voice": { "cn_001": "Happy", "cn_002": "Talk" }
  }
}
```

Or use a static/animated image directly without Spine: `"character": { "image": "character/me.webp" }`.

## 9. Limits

| Resource                 | Limit                                |
| ------------------------ | ------------------------------------ |
| `theme.json`             | `64 KB`                              |
| File count               | `400` files                          |
| Single image             | `8 MB`, `<= 4096px` decoded per side |
| Single audio             | `4 MB`                               |
| Spine skeleton / atlas   | `8 MB` each                          |
| Total pack               | `64 MB`                              |
| Custom themes per origin | `8` (same `id` overwrites)           |
| Voice lines per trigger  | `8`                                  |

## 10. Testing Your Pack

After importing, check the live Import Report (**Used**, **Unused**, **Rejected** with per-item reasons, **Ignored** unreferenced files) and verify all phases in Solo Simulation across both Covenant and Regulation views. Themes store per browser origin (`protocol + host + port`).

![Demo import report](img/theme-guide/settings.jpg)

_Fig 4: UI Themes panel showing card preview and detailed import report._

## 11. Packaging & Official Packs

Zip the folder with `theme.json` at root (or inside one top-level folder), using only assets you have rights to distribute (never bundle copyrighted game files). Two official themes (_Terminal_ and _Ursus_) ship in Full Bundles; _"Almighty" Closure_ (`Stronghold-Protocol-v<version>-theme-ac_s_closur.zip`) is distributed separately for **Import Theme Pack**.

## Appendix: Demo Pack Files

`docs/examples/ui-theme-demo` contains `theme.json`, `thumb.png`, `ui/{band,shop,ready,frame,countdown}.png`, `banners/{coop.webp,result.png}`, and `character/neon.{json,atlas,png}`. Import the folder via Settings to preview live.
