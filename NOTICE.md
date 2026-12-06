# Copyright & Usage Notice (NOTICE)

**MiHoYo Stronghold Protocol** is an unofficial, non-commercial fork of the browser remake of the Arknights mode _Stronghold Protocol: Alliance_ (「卫戍协议：盟约」). It reuses the combat engine and match backend and adds _Honkai: Star Rail_ content through plugins. This project is not affiliated with, authorized, or endorsed by Hypergryph, Yostar, miHoYo / HoYoverse, or their affiliates. [Upstream Stronghold Protocol](https://github.com/sganggs/Stronghold-Protocol)

## 1. Code License: GPL-3.0-or-later

Copyright (C) 2026 Stronghold-Protocol contributors

Upstream and fork source code and documentation (`server/`, `shared/`, JS / CSS / HTML under `public/`, `tools/`, `scripts/`, `test/`, `docs/`, etc.) are licensed under the **GNU General Public License v3.0 or (at your option) any later version** (`GPL-3.0-or-later`); see [LICENSE](LICENSE) for the full text. You may use, modify, and redistribute that code under the terms of that license.

Exceptions:

- `tools/local-extract/aklz4.py` comes from [isHarryh/Ark-Unpacker](https://github.com/isHarryh/Ark-Unpacker) and remains under the BSD-3-Clause license (see `tools/local-extract/LICENSE-Ark-Unpacker.txt`).
- Third-party libraries installed via npm (`PixiJS`, `pixi-spine`, `Preact`, `htm`, `three.js`, `ws`, etc.) and fonts retain their respective licenses; see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

**English Translation Attribution**: The English UI pack `public/i18n/en.json` and supplemental game-text translations `tools/i18n/fallback-pr70.json` were seeded from **@YuriRestia**'s translations in GitHub PR #70 (branch `en-translation`), credited and adopted by project maintainer decision (2026-10-05) and distributed with this project under `GPL-3.0-or-later`; text in PR #70 taken from `ak-spa-database.pages.dev` (unlicensed) was not used. Official English game strings in `data/i18n/en.json` come from official EN game client data (see Section 2).

**Additional permission under GNU GPL version 3 section 7**:

> If you modify this Program, or any covered work, by linking or combining it with the Spine Runtimes (as shipped in
> pixi-spine, or a modified version of them), containing parts covered by the terms of the Spine Runtimes License
> Agreement, the licensors of this Program grant you additional permission to convey the resulting work.
> Corresponding Source for a non-source form of such a combination shall include the source code for the parts of
> the Spine Runtimes used as well as that of the covered work.

(In short: you are permitted to combine and redistribute this project with the Spine Runtimes in `pixi-spine`; the Spine Runtimes themselves remain governed by their own license.)

## 2. Third-Party Content and Rights

All **names, characters, artwork, Spine models, UI graphics, music, sound effects, text, and game data** associated with _Arknights_, _Stronghold Protocol_, and _Honkai: Star Rail_ remain the property of their respective rights holders, including Hypergryph, Yostar, miHoYo / HoYoverse, and their licensors. Specifically:

- `public/assets/**` in full Release bundles (including 3D board models/textures and official battle VFX `public/assets/local/**` extracted locally from the official client) and `public/fonts/**` (fonts belong to their respective authors);
- `data/*.json` and `data/i18n/*.json` generated from official data tables (including official EN client text), as well as `sources/arknights/*.json`, `test/fixtures/official-waves.json`, and `public/dev/recordings/*.json` containing or derived from game data;
- _Honkai: Star Rail_ character content used by plugins, including March 7th portraits, Spine media, effects, and Chinese battle voices. The March 7th media ZIP is a separate release attachment that setup installs into the plugin directory. [March 7th plugin](plugins/hsr-march-test/README.md).
- Game screenshots in `docs/img/`;
- Community wiki text quoted in `docs/` (such as PRTS, BWIKI, NGA, Bahamut, etc.), which remains under its original source license (CC BY-NC-SA for wiki text).

This material is **not covered by GPL-3.0**, and this project has no authority to grant anyone rights over it.

Official battle VFX (0.3.0 "Official Effects"): particle systems, meshes, textures, and animations for effects are extracted locally from the official _Arknights_ client (`tools/local-extract`, also bundled in full releases) and belong to the excluded third-party content above. The GLSL shaders that play them (`public/js/render/vfx/glsl.js`) were rewritten from scratch by this project to replicate the official shader math; the repository does not contain official shader source code.

## 3. Non-Commercial Use Only

- This project is strictly for **learning, research, and personal non-commercial entertainment**.
- The rights holders of the game assets and data have not authorized commercial use by this project or its users. Therefore, anything containing or relying on those assets — Release bundles, hosted servers, screenshots, recordings, livestreams, etc. — **must not be used for any form of monetization**, including but not limited to:
  - Selling or paid distribution;
  - Paid server access, paid rooms, or memberships;
  - Injecting advertisements;
  - Tips, sponsorships, or crowdfunding tied to this project;
  - Bundling into any paid product or service.
- When redistributing full bundles or plugin media attachments, preserve this notice, [LICENSE](LICENSE), and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), and clearly state that the distribution is unofficial and non-commercial.
- The GPL itself allows commercial use of the **code**; the restrictions above apply to the game assets and data that do not belong to this project.

## 4. Takedown Requests by Rights Holders

If you are a rights holder and believe anything in this repository infringes your rights, please open an Issue in this repository (or contact the repository owner via GitHub) and we will promptly remove the relevant content, release packages, or the repository itself.

## 5. Disclaimer

- This project is provided **"AS IS" without warranty of any kind**, express or implied (see Sections 15 and 16 of [LICENSE](LICENSE)).
- You assume all risks associated with using, hosting, or exposing this project, including network security, third-party networking tools/services, and compliance with local laws.
- This project never requires or asks for any game account credentials; optional local asset extraction only reads client files already installed on your own machine.
