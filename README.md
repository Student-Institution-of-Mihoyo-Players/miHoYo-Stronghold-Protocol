# MiHoYo Stronghold Protocol · 卫戍协议：盟约

An unofficial, non-commercial browser game for solo play and 1–4 player co-op. This fork of the upstream fan remake of the Arknights mode _Stronghold Protocol: Alliance_ reuses its deterministic combat engine and match backend to add _Honkai: Star Rail_ characters, skills, and effects through plugins. The Arknights modes remain playable. [Upstream Stronghold Protocol](https://github.com/sganggs/Stronghold-Protocol)

## Quick Start

Install Node.js 22 or 24, then clone and start the project.

```bash
git clone https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol.git
cd Mihoyo-Stronghold-Protocol
npm ci
npm run setup
npm start
```

Open `http://localhost:3000` to play. For co-op, share the LAN address printed at startup. Check the Releases page for full and lite bundles when published. [Releases](https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol/releases)

- Choose a bundle, run from source, configure ports, or host over the internet. [Deployment Guide](docs/DEPLOY.md), including [optional local client assets](docs/DEPLOY.md#6-local-client-assets-optional)
- Learn the match flow, controls, and language settings. [Playing Guide](docs/PLAYING.md)
- See what changed in each version. [Changelog](CHANGELOG.md)

## Honkai: Star Rail Plugins

The source checkout and game releases include the first-party plugin definitions (`currency-protocol`, `hsr-march-test`, `hsr-anaxa-test`, `hsr-hysilens`, `hsr-welt`, and more) pinned by `assets.lock.json`. Download the single-ZIP asset bundle (`miHoYo-Stronghold-Protocol-assets.zip`) from the [plugin assets repository](https://github.com/Student-Institution-of-Mihoyo-Players/miHoYo-Stronghold-Protocol-assets/releases) (or individual `<id>-<version>-assets.zip` archives), then install with 5-layer SHA-256 verification using `--plugin-assets`:

```bash
# Recommended: install all first-party plugin media from the single-ZIP bundle
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets "./miHoYo-Stronghold-Protocol-assets.zip"

# Or auto-detect a bundle (or matching *-assets.zip archives) from a folder
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets "./plugin-zips"
```

Developers syncing updated assets from the assets repository can run `npm run assets:pull -- --local` (or `--tag <tag>`) and verify local locks with `npm run assets:check`.

As room host, open **Vanilla / Plugins**, enable **Currency Protocol** (`currency-protocol`) together with the character plugins you want to play, and apply before starting the match. [March 7th plugin guide](plugins/hsr-march-test/README.md) · [Plugin asset locations](docs/PLUGINS.md#plugin-asset-locations)

## Development and Contributions

Issues in English or Chinese are welcome for bug reports, rule discrepancies, and suggestions. External PRs are temporarily by invitation. [Contributor Guide](CONTRIBUTING.md)

- Find the server, client, and shared simulation entry points. [Architecture](docs/ARCHITECTURE.md)
- Check test commands and GitHub workflow coverage. [Contributor Guide](CONTRIBUTING.md#2-running-tests) · [CI](docs/CI.md)

## License and Credits

Project code is licensed under GPL-3.0-or-later. Game content belongs to its respective rights holders. [License](LICENSE) · [Copyright and Usage Notice](NOTICE.md) · [Third-party Notices](THIRD-PARTY-NOTICES.md)

## 中文说明

本项目从《明日方舟》「卫戍协议：盟约」的非官方浏览器复刻项目派生，复用战斗与对局引擎，以插件方式加入《崩坏：星穹铁道》内容。原有玩法支持单人和 1–4 人合作。首次启动可在语言选择器中切换简体中文。[上游项目](https://github.com/sganggs/Stronghold-Protocol)

欢迎提交中文或英文 Issue，外部 PR 暂时仅限受邀贡献者。[部署指南](docs/DEPLOY.md) · [玩法指南](docs/PLAYING.md) · [贡献指南](CONTRIBUTING.md) · [版权声明](NOTICE.md)
