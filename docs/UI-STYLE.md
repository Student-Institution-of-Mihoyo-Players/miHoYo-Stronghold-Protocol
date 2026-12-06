# UI-STYLE.md — the interface look and how to change it

The built-in look is **Astral Terminal** (星穹终端). It keeps the Stronghold Protocol layout: every control stays
where players of the official mode expect it. It paints that layout in the visual language of Honkai: Star Rail's
Currency Wars: deep indigo glass, starlight-blue selection, gold currency, a rarity scale on the operator tiers, and one
warm colour for the action that commits. The original Arknights look is the **Classic** colour preset
(卫戍协议终端（经典）, *Settings → Interface theme*).

This page is the contract for changing the look. Theme packs and cosmetic plugins use the same tokens:
[THEMES.md](THEMES.md), [PLUGINS.md](PLUGINS.md) §9.1.

## 1. Colour roles

Every colour on every screen comes from a role token on `:root` in `public/css/theme.css`. A role names what a colour
does, not its hue. To change the look, edit a role's value. A role's value is never repeated as a literal in a
stylesheet, because a literal would not follow a preset, a pack or a plugin (`test/ui/theme-tokens.test.js`).

| roles | use |
|---|---|
| `--bg-0` … `--bg-4`, `--bg-glass` | surfaces, darkest first; `--bg-glass` is the see-through panel fill |
| `--line`, `--line-2`, `--line-3` | hairlines and frames, quietest first |
| `--rim`, `--rim-hi` | the edge of a glass surface (panel, modal, button, field), resting and hovered |
| `--action`, `--text-on-action` | the primary button's face and its ink: the white pill in Astral, mint in Classic |
| `--commit`, `--commit-hi`, `--text-on-commit` | the commit action (Ready, Currency Wars' Battle): orange in Astral, mint in Classic |
| `--paper`, `--paper-2` | light surfaces: the face of a light button, plate or card, and its lower gradient stop |
| `--accent-300` … `--accent-900`, `--accent-glow` | selection, focus, the player's own side, progress |
| `--accent-a10` / `-a20` / `-a35` | accent washes |
| `--gold`, `--gold-2` | currency and prices |
| `--amber`, `--orange`, `--orange-hi`, `--red`, `--red-premium`, `--red-abyss`, `--info` | status: warning, the commit action, danger, the enemy, information |
| `--info-900` | ink on an info fill |
| `--text-hi` / `-md` / `-lo` / `-dim` | text on surfaces, strongest first |
| `--text-on-accent`, `--text-on-paper` | ink on an accent fill; ink on a light fill (`--paper`, gold, a lit tier chip) |
| `--tier-1` … `--tier-6` | operator tiers I–VI: grey, green, blue, purple, gold, red |
| `--lv-1` … `--lv-6`, `--diff-*` | shop level tags and difficulty |

**Roles keep to their kind.** A text role paints text and drawn marks: dots, plus bars, knobs, rings and borders. It
never paints a background, gradient, overlay or panel. A surface role never paints text. A theme may then choose white
ink on a dark accent, or light panels, without making a screen unreadable. `test/ui/theme-tokens.test.js` resolves
every declaration with contrasting text values and then with contrasting surface values, and fails when the other
kind moves. A small drawn mark that takes a text colour on purpose is listed there by selector.

**Channel twins.** A colour drawn see-through has a twin `--<role>-rgb: r g b`. Stylesheets write
`rgb(var(--accent-500-rgb) / .2)`, not `rgba(124, 196, 255, .2)`. `color-mix()` is not used for this, because the
supported browsers include Safari before 16.2. The twin on `:root` must equal its colour; the test checks it. A pack or
plugin never writes a twin. The page derives it from the colour it sets (`shared/plugins/theme.js`, `tokenWrites`),
so one value also repaints that role's washes. `CHANNEL_TOKENS` lists the roles that have a twin. To give a role a
twin, add it there and on `:root`.

**Names before 0.4.x.** `--mint-*`, `--ice*` and `--text-on-mint` were the names before the Astral look. A pack or
plugin may still use them, and they are written as the roles they became (`LEGACY_TOKEN_NAMES`). Stylesheets use only
the current names.

**Literals that stay.** Pure black and white, shadows (`box-shadow`, `text-shadow`, `drop-shadow`), mask gradients, and
colours that mean something of their own, such as an HP green or a skill's element colour. Each screen's restyle PR
moves that screen's remaining literals onto roles.

## 2. Presets

A preset is a set of values for the roles and nothing else. Shapes, layout and art stay the built-in ones. Presets live
in `shared/uiThemePresets.js`, and the theme page lists them next to the built-in card. A preset id is `preset:<name>`,
which no pack id can match, so a preset never shadows a stored pack. Classic (`preset:classic`) holds the 0.4 palette. An official-art theme pack (THEMES.md §Official packs) draws the original game's
pictures, so the Classic palette is painted under it, and the pack's own tokens still win (`withPresetBase`).

Adding a role means giving it a value on `:root` and in every preset. It also goes in `THEME_TOKENS` and in both
token lists of `schemas/plugin.schema.json`. The tests fail until all of these are there.

**Layers.** The theme (a pack or a preset) and the player's cosmetic plugins write `<html>` as two layers
(`shared/themeLayers.js`): a plugin's token wins, and switching the plugin off shows the theme's value again. The
studio's live preview writes through `tokenWrites` too, and leaving the editor restores every property it wrote.

## 3. Changing the design later

- **A colour** is one value on `:root`, and the same value in a preset if that preset should change too.
- **A shape** (corners, glass blur, pop-up depth) is one value on `:root`: `--radius-sm` / `-md` / `-lg` / `-pill`,
  `--glass-blur`, `--shadow-pop`. These are not theme-settable, because a length can move layout.
- **A component's look** (button, panel, modal, tooltip, tabs, progress bar, field, avatar, toast, top bar) lives in
  `public/css/components.css`. Screens use those components rather than one-off styles, so a change there reaches
  every screen. A variant sets only its tokens: `.btn--primary` sets `--btn-bg`, `--btn-fg`, `--btn-bd`,
  `--btn-sheen` and `--btn-r`, never a new rule set. A button's face is always `--btn-bg` (`--btn-bg-hover` on
  hover), so a screen that sets it repaints every state. `--btn-sheen` is only see-through light and shade over that
  face. A screen that sets a face also sets the ink that belongs on it (`--btn-fg`). The tone frame `.brackets` (Panel, Modal, Avatar) tints a box's
  edge with its tone colour `--bk-c`.
- **A screen's layout** lives in `public/css/screens/<screen>.css`. Many layout values are pinned by tests (the HUD
  bands, the phone fit; see the comments at each rule), because the field camera and touch targets depend on them.
  A restyle changes colours, materials and type, not those sizes, unless the PR says why.

## 4. The overhaul, PR by PR

| PR | scope |
|---|---|
| #9 | colour roles, channel twins, the Astral palette, the Classic preset (this document) |
| #10 | components in the Astral shapes: rounded glass and rims, the white primary pill, the focus ring, the backdrop; shape tokens |
| #12 | the match HUD in place: shop tray and cards, white Refresh and store card, Battle-style Ready (`--commit`), the glass top bar, the game face; official shop sprites only under an official-art theme |
| #14 | match panels: the detail card, bond popup and enemy drawer as Currency Wars' near-black info slabs (solid section tags, cost-tinted name band, square trait tags, cyan HP); phase banners and the round result as full-width colour washes (gold won, red lost); shop portraits framed from the top again so faces clear the alliance text |
| #15 | the pre-match flow (`screens/prematch-astral.css`): the pre-game field as Currency Wars' violet sky with polygon lines, dark slabs on it; white medium type; solid angled accent tabs; alliances as diamond badges (tier ring kept); Ready as the light diamond pill, the exit as a dark square; strategy cards violet-to-black with web arcs; decorative captions hidden with their boxes kept |
| #17 | the HUD in Currency Wars' places (game-astral.css "the HUD layout", flag `--hud-layout: side`): the round timeline in the top strip (ui/roundTimeline.js: a node per round from the mode data, current lit gold), alliances as a left column of tier-metal diamonds (compact on short phones), the squad down the right, effects bottom left, Ready bottom right as a Battle-style slab the store card's width, over the shop's tools (measured: hud.js useSideSlots); the countdown a glass tile with display numerals; the strip, its end buttons, the DP tile in one glass family; spectator hints side-neutral; a theme flip re-frames the camera and re-docks the panels (ui/hudLayout.js); the camera's top band is the strip's, the panel docks clear the squad (fieldHost.js HUD_SIDE, panel.js HUD_SIDE_PANEL); an official-art theme keeps the original places |
| #20 | the title and lobby (`screens/lobby-astral.css`), one look in every season: the violet sky in place of any season art (the regulation red sun, cream-and-red type, РЕГЛАМЕНТ, the ship and radars; a chosen lobby scene and the player's own backdrop stay), the season's accent tokens, top-bar shade and focus colours back to the theme's, white display titles without brackets; square navy panels on the left (密钥加入's pennant), Bond Link's blue plates on the right (the hexagon on the icon, node dots, a hairline; the loadout counts as square chips, under the label on a phone), cut-corner mode slabs and Start (diamonds on faceted ends; the face painted on a pseudo-element so the touch area stays whole) sharing one height (a subgrid, or `display: contents` without one); color-mix() only behind `@supports`; extracted season art (still, lockup, logos) only under an official-art theme |
| #27 | the title's and lobby's menus (`screens/menus-astral.css`), as Currency Wars' menus (Point Rewards, Strategy, Character Index, mode select): every dialog a square near-black slab between two hairlines, its tone (a red leave dialog) a line along the top, its English caption hidden in place; sections as the accent band (the [ ] kept as room, a divider in the first); a few choices a dark track with the light chosen cell, switches square with a white knob, sliders a thin line with a diamond knob; 游戏版本's cards one look in every season; 选择模拟协议 / 选择同盟方式 on the sky with a drawn rank emblem (`ui/rankEmblem.js`) where the official-art look keeps the event's ship and radar, the chosen card light, 开始独立模拟 the light slab with the mark's room as its left diamond; 成就统计 without the event's orange banner or official plates (`!important` only on those inline pictures), alliances as light diamonds; 玩法说明 and S.W.E.E.P. (the Character Index: the sky, the light tab, band heads, dark tiles, diamond badges); every control keeps its box — weights and spacing that size a label stay (measured: `test/ui/menus-astral.browser.test.js`); the lobby top bar's bare-icon rule no longer reaches a dialog opened inside it; a variant the base sheets style apart stays apart (进阶效果's gold chip, 预览 and a warning amber, the codex's elite / leader edges, an earned title's white), and the dialogs that paint their own box (协议已失效's see-through one, 替换装备) are left alone — the gate's extra specificity is checked by `test/ui/menus-astral.test.js` |
| #29 | the data screens: 干员调配 (`screens/loadout-astral.css`: the list, the detail, 干员持有, 自选编队, the card view) and 统计数据 (`screens/stats-astral.css`), in Currency Wars' data screens (Character Index, Strategy, the store cards): the sky on each screen's backdrop layer; the header's tabs Strategy's dark track with the light pill, its actions bare white links, its English caption hidden in place; the filters the Character Index's cost tabs (no boxes, the chosen one lit and underlined, a tier underlined in its colour); a row a near-black Strategy row rimmed white when chosen, the portrait round in its tier's ring; the detail's name on its tier's band, alliances and tags as dark chips, a section a caption over a hairline, a few choices the dark track with the light cell; the card view's cards on their tier's colour fading up, alliances as light diamonds, the event's tier sprite only under an official-art theme (`OfficialImg`); the statistics records 成就统计's rules (#27) generated for the screen and kept equal; every layout box kept but the tabs' own width (measured with the layers off and on: `test/ui/loadout-astral.browser.test.js`); the variant check of #27 shared (`test/helpers/astralLayer.js`) |
| then | the room and the settlement → field overlays → motion and accessibility |

No reference screenshot or extracted game file is committed. To compare against the game, `node tools/fetch-references.mjs` fills the gitignored `reference/currency-wars/` (its README indexes the screens); compare side by side before calling a screen done. Icons and textures are drawn here, in CSS or SVG.
