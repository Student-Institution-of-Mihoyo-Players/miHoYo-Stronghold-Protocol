# Deployment Guide

Target setup: running a persistent home Windows mini-PC server so friends can play over LAN or the internet. macOS, Linux, and Docker setups follow below.
Run all commands from the project root. When troubleshooting, run `node tools/doctor.mjs` first (read-only diagnostics).

## 0. Resource Requirements

| Resource       | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server CPU     | Combat simulates inside each player's browser (`DESIGN §14`), while the server manages rounds, economy, and verification; baseline measurement without P2P: **~1 ms CPU per room per combat round**. P2P relay adds snapshot signing overhead while preserving WebSocket watchdog re-sends. AI teammate / disconnected player fields simulate on the server: 3 AI fields take ~0.2–0.5s CPU at combat start on a dev machine, or a few seconds on a low-power host (sliced into 8 ms chunks so other rooms never stall). `SP_VERIFY=all` re-simulates every human battle and increases CPU substantially; keep `off` or `sample` on low-power hosts. AI placement rehearsal also uses CPU; vanilla rooms can set `SP_BOT_REHEARSAL=host` to offload rehearsal to the host's browser (see below). |
| Server RAM     | ~100 MB idle, plus a few MB per active match.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Network        | ~0.25 MB downstream per round in a 4-player match (`DESIGN §14`; since `0.2.6`, WebSocket frames >= 1 KB use permessage-deflate, cutting single-match server traffic from 173 KB to 60 KB). First launch fetches required images / Spine models / audio on demand (cached by the browser afterward); slow tunnels make the very first load slower. Since `0.2.6`, the server background-hashes assets at startup (1–20s initial pass, then size/mtime checks) and appends content hashes to manifest URLs so browsers cache art/audio for 1 year and only re-fetch modified files after server updates (`/.cache/asset-hashes.json`, or in-memory on read-only containers).                                                                                                                      |
| Disk           | ~720 MB assets (`public/assets`, including ~65 MB CN, ~85 MB JP, ~71 MB EN, ~80 MB KR, and ~18 MB regional operator voices) + ~125 MB deps (`node_modules`; ~65 MB runtime-only in bundles); optional local extraction adds ~40 MB (`.venv-extract`) + ~330 MB (board textures, official scenes, official VFX; Section 6). Full bundle extracted: ~1.16 GB.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Player Devices | Modern WebGL browser (Chrome / Edge / Firefox / Safari), desktop or mobile/tablet (landscape). Older devices can lower quality in Settings or open `/?board=2d`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Rooms and matches reside strictly in memory (no database or disk match saves). Restarting the server terminates all running matches (including Solo runs normally resumable for 24 hours). Installed/created plugins, `plugins/config.json`, and Studio keys persist on disk — back up `plugins/` as needed.

**Host-Assisted AI Placement Rehearsal (Optional):** By default (`SP_BOT_REHEARSAL` unset or `server`), the server evaluates candidate formations for AI teammates. Setting `SP_BOT_REHEARSAL=host` delegates that search during Rest Phase to the room host's browser via a same-origin module Worker (`/js/battle/rehearsalWorker.js`, no rendering, no `eval`), returning only the chosen candidate index. On disconnect, host change, error, invalid index, or timeout (3s default), the server falls back seamlessly to evaluating the same candidates itself. Rehearsal cancels cleanly if Rest Phase ends early. Actual combat and AFK human seats are unaffected. Gameplay-plugin rooms keep rehearsal on the server.

**External AI (Dev Branch Only, Excluded from Releases):** Per maintainer decision (2026-10-23), external AI / advisor modes remain off release zips, update zips, and Docker images (`§35.66`) until LLM win rates on Ultimate approach 100%. Release builds ignore `SP_BOT_STRATEGY=external`, `external` seats in `SP_BOT_STRATEGY_SEATS`, `SP_EXTERNAL_AI_*`, and `SP_LLM_*` safely with one log notice, using built-in AI instead. Running from source on dev branches can follow [External AI ZH Guide](https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol/blob/main/docs/EXTERNAL_AI_ZH.md) and [External AI API](https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol/blob/main/docs/EXTERNAL_AI.md); note that local adapters hold server permissions and third-party APIs receive that seat's view.

## 1. Windows Mini-PC: Step-by-Step

### 1.1 Installation & First Launch

1. Install Node.js 22 LTS and Git (in PowerShell or Windows Terminal; Git is not needed if using a release bundle):
   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install Git.Git
   ```
   Close and reopen the terminal afterward and verify `node -v` shows v22+ (winget LTS may install v24.x, which works as well). Or install manually from <https://nodejs.org/en/download> and <https://git-scm.com/download/win>.
2. Clone the source or, when bundles are published, download one of the following into a short, fixed path **outside OneDrive sync** (e.g. `C:\Stronghold-Protocol`):
   - **Full Bundle (Recommended)**: download `Stronghold-Protocol-v<version>.zip` from [Releases](https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol/releases) (~800 MB zip, ~1.16 GB extracted; bundles runtime deps, frontend libraries, and all artwork/audio including CN/JP/EN/KR/regional operator voices plus locally extracted 3D boards, scenes, and VFX) and extract the `Stronghold-Protocol` folder into that path. No Git or first-run asset download required. See [NOTICE.md](../NOTICE.md) for asset terms.
   - **Lite Bundle**: `Stronghold-Protocol-v<version>-lite.zip` (~25 MB). Same code and dependencies without art/audio; setup downloads art, Spine models, audio, fonts, emotes, and tutorial images (~720 MB) from public mirrors on first launch (resumable; see mirror options below). Official 3D boards and local extras must be extracted from a local client or copied from a matching Full Bundle (Section 6).
   - **Source**:
     ```powershell
     git clone https://github.com/Student-Institution-of-Mihoyo-Players/MiHoYo-Stronghold-Protocol.git C:\Stronghold-Protocol
     ```
3. Double-click `C:\Stronghold-Protocol\scripts\start-windows.bat`. On first launch it runs `npm ci`, copies vendor libs, downloads missing assets (~720 MB for lite/source), asks whether to extract local _Arknights_ client textures if detected, and launches the server + browser.
4. Note the LAN URL printed in the window (e.g. `http://192.168.1.23:3000`) and verify from another device. Close the window to stop.

Equivalent manual steps: `npm ci`, `node tools/setup.mjs`, `npm start`.

First-party plugin runtime media (portraits, Spine models, effects, icons, and Chinese battle voices) is distributed
as a single verified bundle `miHoYo-Stronghold-Protocol-assets.zip` from the
[plugin assets repository](https://github.com/Student-Institution-of-Mihoyo-Players/miHoYo-Stronghold-Protocol-assets/releases)
(or as individual `<id>-<plugin-version>-assets.zip` attachments). Install the bundle (or a directory containing it
or individual `*-assets.zip` files) with 5-layer SHA-256 verification via `--plugin-assets`:

```bash
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <bundle-zip-or-dir>
```

Setup verifies outer bundle limits and game compatibility, inner ZIP SHA-256 digests, and every file against the
plugin's `plugin.lock.json` (or dedicated release lock such as `tools/assets/currency-protocol-release.json` /
`tools/assets/march7-release.json`) before writing transactionally into `plugins/<id>/`, caches verified inner ZIPs in
`.cache/plugin-assets/`, and preserves locally customized files that match the local plugin lock (such as replacement
voice clips) while aborting on unrecognized local conflicts. Setup never modifies `plugin.json`, `plugin.lock.json`, or
`assets.lock.json`. Pass `--plugin-assets` multiple times, use `<id>=<zip>` for a renamed single-plugin archive, or
point `--plugin-assets` at a flat folder containing the bundle or `<id>-<version>-assets.zip` files. If a single-plugin
archive's `<version>` differs from the plugin's current version, setup still accepts it (preferring an exact version
match, then the highest semver version in a directory), verifies its files against the current lock, and prints a
version-mismatch warning.

**Official Tables Needed for Plugins (0.3.1):** Neither Full nor Lite bundles ship the cached Excel data tables. Only when Forge import resolves out-of-roster official operators, or setup detects an installed plugin referencing one, does setup fetch `character_table.json`, `skill_table.json`, `range_table.json`, `uniequip_table.json`, `battle_equip_table.json`, and `activity_table.json` into `.cache/gamedata/excel/` (~50 MB uncompressed, sourced from `Kengxxiao/ArknightsGameData` zh_CN via direct/jsDelivr/configured mirror). Existing tables are cached unless `--refresh-index` is passed; `--check`, `--no-assets`, and `--offline` / `--no-network` skip network requests completely. Failed downloads never block setup/import cleanly. See [§34.33](https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol/blob/2327d818d8d9a126cb72225d9bba099e99e4bdcd/docs/history/0.3.1.md#3433-official-tables-for-plugin-operators-outside-the-roster-downloaded-when-needed) (owner decision 2026-10-17).

#### GitHub Mirror / Proxy Option (Mainland China)

Setup uses direct GitHub -> jsDelivr by default without probing public IPs or contacting `gh-proxy.com`. If GitHub fails, setup prints instructions for opting into a mirror explicitly without auto-switching proxies.

```powershell
node tools/setup.mjs --asset-source=mirror  # Prefer https://gh-proxy.com/ prefix -> direct -> jsDelivr
node tools/setup.mjs --asset-source=direct  # Default: direct -> jsDelivr only
$env:SP_ASSET_SOURCE = 'mirror'             # Or enable via env var
```

`SP_GITHUB_PROXY` overrides the default `https://gh-proxy.com/` prefix when mirror mode is enabled; setting `SP_GITHUB_PROXY = ' '` (or using `--asset-source=direct`) disables the prefix proxy. Each mirrored URL has an 8s header timeout and body idle timeout; 3 consecutive mirror failures trip a circuit breaker back to direct sources for that run (404/410 excluded). Note that third-party proxies do not carry content-hash verification at the proxy layer; decide whether you trust the proxy before enabling. npm/pip do not use this prefix.

### 1.2 Firewall

- On first run, Windows Security Alert prompts: check **Private networks** and click **Allow access**.
- If missed, run in an **Administrator** PowerShell (the startup service installer below adds this too):
  ```powershell
  netsh advfirewall firewall add rule name="Stronghold Protocol" dir=in action=allow protocol=TCP localport=3000 profile=private,domain
  ```
- If your home network profile is set to **Public**, Windows blocks inbound LAN connections. Switch it to **Private** (check interface name with `Get-NetConnectionProfile`):
  ```powershell
  Set-NetConnectionProfile -InterfaceAlias "Ethernet" -NetworkCategory Private
  ```
- `node tools/doctor.mjs` reports firewall rule status, network categories, and reachable LAN URLs.

### 1.3 Static LAN IP (Recommended)

If the host's LAN IP changes, friends' bookmarks break. Bind a static DHCP lease for the host's MAC address in your router settings (e.g. `192.168.1.50`), or set a static IP manually under Windows **Settings -> Network & internet -> Properties -> IP assignment**.

### 1.4 Run Automatically on Startup

Close any open `start-windows.bat` window first, then run from the project directory (prompts for UAC elevation):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1
```

This runs `tools/setup.mjs`, writes settings to `scripts\service.env.cmd`, registers Scheduled Task **StrongholdProtocol** (starts as SYSTEM 20s after boot without login, auto-restarts 5s after exit), adds the firewall rule, starts immediately, and prints status. Logs rotate at 10 MB in `logs\server.log`.

| Action                       | Flags after `install-service-windows.ps1`                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| Custom port / flags          | `-Port 8080`, `-Verify sample`, `-Combat server`, `-BindHost 127.0.0.1` (reverse proxy only) |
| Allow Public network profile | `-AllowPublicNetwork` (sometimes needed if Tailscale virtual adapter registers as Public)    |
| Status & recent logs         | `-Status`                                                                                    |
| Restart (after update)       | `-Restart`                                                                                   |
| Stop                         | `-Stop`                                                                                      |
| Uninstall                    | `-Uninstall` (removes scheduled task, firewall rule, and `service.env.cmd`)                  |

Also disable sleep on AC power so the host stays reachable: `powercfg /change standby-timeout-ac 0`.

<details>
<summary>Alternative: Register as a native Windows Service with NSSM</summary>

```powershell
winget install NSSM.NSSM            # or download from https://nssm.cc
nssm install StrongholdProtocol "C:\Program Files\nodejs\node.exe" server\index.js
nssm set StrongholdProtocol AppDirectory C:\Stronghold-Protocol
nssm set StrongholdProtocol AppEnvironmentExtra PORT=3000 HOST=::
nssm set StrongholdProtocol AppStdout C:\Stronghold-Protocol\logs\server.log
nssm set StrongholdProtocol AppStderr C:\Stronghold-Protocol\logs\server.log
nssm start StrongholdProtocol
```

Still add the firewall rule from §1.2. Use only one startup method.
</details>

### 1.5 Updating

```powershell
cd C:\Stronghold-Protocol
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1 -Stop   # if installed as startup service
git checkout -- data/assets.json    # reset generated asset manifest before pulling
git pull
npm ci
node tools/setup.mjs                # downloads any new assets (existing files skipped)
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1 -Restart
```

Without a startup service, simply re-launch `start-windows.bat`.

#### Release Installations: Update Bundles

From `0.2.1+`, Releases ship `Stronghold-Protocol-v<version>-update.zip` (typically a few MB) containing changed files relative to listed prior `0.2.x+` releases. Fresh installs, `0.1.x`, and GitHub source zips should use Full or Lite bundles instead.

```powershell
cd C:\Stronghold-Protocol
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1 -Stop   # or close server window
Expand-Archive -Force <Downloads>\Stronghold-Protocol-v<version>-update.zip C:\      # merges into C:\Stronghold-Protocol
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1 -Restart
```

On macOS/Linux, extract with `unzip -o Stronghold-Protocol-v<version>-update.zip -d <parent-of-Stronghold-Protocol>` rather than Finder drag-and-drop (Finder replaces entire folders). On next boot, `server/update.js` validates `MANIFEST.json`, removes files listed in `UPDATE.json`'s `removed` only if unmodified (custom files, `plugins/`, `logs/`, `.cache/` are untouched), renames `UPDATE.json` to `.update-applied.json`, and refuses to start with a clear file mismatch list if applied over the wrong base version.

### 1.6 Ports & Configuration

Listens on **TCP 3000** by default. Pass `--port 3001` or set `PORT` to change it. To pin an Alliance Key on a private server, pass `--room-code ARK1` (`npm start -- --room-code ARK1`); this lasts for the current process only.

| Env Variable                                        | Default                                 | Description                                                                                                                                                                                                                                                   |
| --------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                              | `3000`                                  | Listening port                                                                                                                                                                                                                                                |
| `HOST`                                              | `::`                                    | Bind address (`::` dual-stack IPv6+IPv4; `0.0.0.0` IPv4 only; `127.0.0.1` loopback behind reverse proxy)                                                                                                                                                      |
| `SP_COMBAT`                                         | `client`                                | `client`: players simulate combat locally in-browser (minimal server CPU); `server`: server simulates & streams                                                                                                                                               |
| `SP_VERIFY`                                         | `off`                                   | Server re-verification of client combat results: `off` / `sample` (~1/8) / `all` (higher CPU)                                                                                                                                                                 |
| `SP_BOT_REHEARSAL`                                  | unset (server)                          | `host`: lets room host's browser rehearse AI teammate placements in a Worker; unset/`server` stays on server. Gameplay-plugin rooms stay on server                                                                                                            |
| `SP_P2P`                                            | unset (off)                             | Set `1`/`true` to relay signed public state (`m.public`) over WebRTC in Team rooms with WebSocket watchdog fallback ([docs/DEPLOY.md §2.6](#26-p2p-public-state-relay-optional-off-by-default))                                                               |
| `SP_P2P_ICE_SERVERS`                                | `[]`                                    | Optional STUN/TURN JSON array when `SP_P2P` is enabled ([docs/DEPLOY.md §2.6](#26-p2p-public-state-relay-optional-off-by-default))                                                                                                                            |
| `TRUST_PROXY`                                       | `auto`                                  | Trust `X-Forwarded-For`: `auto` (loopback/LAN proxies only), `1` (always), `0` (never)                                                                                                                                                                        |
| `DEBUG`                                             | empty                                   | Set non-empty for verbose logs                                                                                                                                                                                                                                |
| `SP_NO_BROWSER`                                     | empty                                   | Set `1` to prevent launcher scripts from opening a browser automatically                                                                                                                                                                                      |
| `SP_BOT_EMOTES`                                     | empty                                   | AI teammate reactive emotes during matches; set `0` to disable globally                                                                                                                                                                                       |
| `SP_ASSET_INDEX`                                    | empty                                   | Content-hashed asset URLs for long-term browser caching (enabled by default since `0.2.6`, cached in `.cache/asset-hashes.json`); set `0` to disable                                                                                                          |
| `SP_VERSIONS`                                       | unset (all 5 official versions enabled) | Restrict enabled official versions (`act2autochess` hides the version picker; or comma-separated IDs like `act1autochess,act2autochess@V2_1`). `SP_VERSION_DEFAULT` sets default; `SP_MAX_VERSION_HOSTS` caps child processes. See [DEPLOY.md](DEPLOY.md) §11 |
| `SP_BOT_STRATEGY_SEATS`                             | unset                                   | Per-seat AI strategy overrides: comma-separated `seat:id` (`0–3`), e.g. `1:ioleta,3:adaptive`; validated on startup. See [BOT_STRATEGIES.md](BOT_STRATEGIES.md)                                                                                               |
| `SP_BOT_STRATEGY` / `SP_EXTERNAL_AI_*` / `SP_LLM_*` | unset (built-in AI)                     | External AI & advisor modes are dev-branch only; release bundles and Docker images ignore them and log one notice. See [DEPLOY.md](DEPLOY.md)                                                                                                                 |

`--room-code` takes a 4-character alphanumeric code (not persisted across restarts; one active room per key). Fixed keys are easier to guess — use only on private/LAN servers.

Examples: macOS/Linux `PORT=8080 npm start`; PowerShell `$env:PORT=8080; npm start`; cmd `set "PORT=8080" && npm start`. Health check: `GET /healthz`.

### 1.7 Playing with Friends (LAN)

1. Open the page -> enter your nickname -> **Team Simulation** -> **Create Team** (uses your last selected difficulty; host can change difficulty, add/remove AI teammates, or kick players pre-match).
2. Share the 4-letter **Alliance Key**, or copy the invite link `http://<address>:3000/?room=KEY`.
3. Once everyone clicks **Ready**, the host starts the match.
4. Friends on the same Wi-Fi/router open the LAN URL printed in the server console (e.g. `http://192.168.x.x:3000`). If unreachable, check your firewall (allow Private networks on Windows, or run `npm run doctor`); guest Wi-Fi often blocks peer connections via AP isolation.

## 2. Letting Friends Join Remotely

### 2.1 Tailscale / ZeroTier (Recommended for Private Hosts)

Creates a virtual LAN with zero router changes or public exposure:

- **Tailscale**: host and friends install <https://tailscale.com/download> (`winget install Tailscale.Tailscale`), sign in, and share the machine or join the same tailnet. Friends open `http://<host-100.x.y.z>:3000` (`tailscale ip -4` or MagicDNS hostname).
- **ZeroTier**: create a network on <https://my.zerotier.com>, join the Network ID on each PC, authorize members, and open `http://<ZeroTier-IP>:3000`.
- If unreachable, run `node tools/doctor.mjs` to check whether Windows marked the VPN adapter as Public (§1.2 / `-AllowPublicNetwork`).

### 2.2 Temporary `cloudflared` Tunnel (No Client Setup for Friends)

```powershell
winget install --id Cloudflare.cloudflared      # macOS: brew install cloudflared
cloudflared tunnel --url http://localhost:3000
```

Send friends the printed `https://xxxx.trycloudflare.com` URL (`wss://` auto-detected; real client IPs parsed from `CF-Connecting-IP` under `TRUST_PROXY=auto`). Quick tunnels rotate hostnames on every restart; for persistent hosting, configure a Cloudflare Named Tunnel on your own domain.

**Consistent URLs save bandwidth**: browser caches, settings, local stats, and reconnect tokens are scoped per origin (scheme + host + port). Rotating URLs force players to re-download ~20–50 MB of first-match assets and reset local stats.

### 2.3 Router Port Forwarding

Only applicable if your ISP assigns a real public IPv4 (not CGNAT; otherwise use §2.1 or §2.2):

1. Assign a static LAN IP (§1.3).
2. Forward external TCP port `3000` (or chosen port) -> `<host-LAN-IP>:3000`.
3. Share `http://<public-IP>:<external-port>`.

No login system exists, so anyone with the URL can join (server enforces 64 sockets/network and room/match caps, but close forwarding when offline or prefer Tailscale).

### 2.4 Reverse Proxy & HTTPS (Custom Domain)

Must be served at the **domain root `/`** (sub-path mounting is unsupported) and must proxy WebSocket upgrades on `/ws`. Recommend binding Node to loopback: `HOST=127.0.0.1` (`-BindHost 127.0.0.1`).

**Caddy** (automatic HTTPS + WebSocket support):

```caddy
game.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

**Nginx**:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
server {
    listen 443 ssl http2;   # Newer Nginx (1.25.1+): `listen 443 ssl;` + `http2 on;`
    server_name game.example.com;
    ssl_certificate     /etc/letsencrypt/live/game.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/game.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 1h;
    }
}
```

- **HTTP/2**: recommended over WAN because the unbundled ESM client loads hundreds of modules (~340 on entering match); Caddy enables it automatically.
- **Compression**: the server already compresses code/JSON/`.skel`/`.atlas` with Brotli (quality 5 over HTTPS/`localhost`) or gzip; proxies do not need to re-compress.
- **Cloudflare Caching**: optional Cache Rule matching URI prefixes `/assets/`, `/fonts/`, `/media/` with Origin Cache-Control (`immutable` on hashed `/assets/~<hash>/…` paths). Never cache `/data/`, HTML, or JS (and note public edge caching of third-party assets increases copyright exposure).
- **`https`/`wss` & `TRUST_PROXY`**: HTTPS pages automatically connect via `wss://`. Use `TRUST_PROXY=auto` for same-host/LAN proxies or `TRUST_PROXY=1` behind a remote trusted proxy (locking the origin port to that proxy only).

### 2.5 Player Asset Import (Requires HTTPS)

The server exposes the [Client Resource Completeness API](ASSETS.md#client-resource-completeness-api) so sites can reduce host egress by letting players import their own assets.

**Download Manager** on the title screen organizes **Operator Voices**, **Download Assets**, **Import Asset Pack**, and **Check Assets**. Opening the panel never triggers automatic downloads or uploads. Importing reads a player's `Stronghold-Protocol-v<version>-assets.zip`, Full Bundle zip, or local `public/assets` folder completely offline in the browser, stores SHA-256-matching files in site Cache Storage via Service Worker (HTTPS or `localhost` only; HTTP LAN URLs use the bounded browser HTTP cache instead), and avoids fetching matching hashed `/assets/`, `/fonts/`, `/media/` files from your server.

### 2.6 P2P Public State Relay (Optional, Off by Default)

Opt-in WebRTC star topology enabled only with `SP_P2P=1` (`true`): hands signed `m.public` broadcasts to a connected relay browser to forward over reliable ordered data channels, while a ~2.5s watchdog (`P2P_ACK_MS`) still pushes the latest signed snapshot over each receiver's WebSocket so unreliable acks never cause stale views. Combat remains local, private state/inputs/battle reports/`b.pool` stay on WebSocket, and HTTP asset caching is independent. Note that WebRTC exchanges ICE host candidates (exposing local LAN IPs between room members) and recovers from relay drops within ~2.5s; opt out per browser with `?p2p=off`.

```powershell
$env:SP_P2P = '1'
$env:SP_P2P_ICE_SERVERS = '[{"urls":"stun:stun.example.com:3478"}]'
npm start
```

## 3. Docker

```bash
# A) Bake assets during image build (fetches ~720 MB)
docker build -t stronghold-protocol --build-arg FETCH_ASSETS=1 .
docker run -d --name stronghold -p 3000:3000 --restart unless-stopped stronghold-protocol

# B) Mount host assets at runtime (after running `node tools/setup.mjs` on host)
docker build -t stronghold-protocol .
docker run -d --name stronghold -p 3000:3000 --restart unless-stopped \
  -v "$PWD/public/assets:/app/public/assets:ro" stronghold-protocol
```

Built from source on `node:22-alpine` with production deps only (including `ses@2.3.0` and `acorn@8.18.0`), stripped external LLM files (`server/release-without-llm`), `.dockerignore` excluding `public/assets`, and health check `GET /healthz`.

**Persistent Plugins**: mount `-v stronghold-plugins:/app/plugins` while keeping `SP_PLUGIN_RESOURCES=/app/plugin-resources` read-only inside the image for `_template/`, `README.md`, and `AGENTS.md`. Ensure the host mount is writable by the container `node` user. Enable sandboxed scripts with `-e SP_PLUGIN_SCRIPTS=sandbox`; because containers typically bind `0.0.0.0`, native trusted scripts require `trusted-force` and full Section 10 verification.

```yaml
services:
  stronghold:
    build:
      context: .
      args: { FETCH_ASSETS: "1" }
    ports: ["3000:3000"]
    restart: unless-stopped
    environment:
      SP_VERIFY: "off"
      # SP_PLUGIN_SCRIPTS: sandbox
    volumes:
      - stronghold-plugins:/app/plugins
volumes:
  stronghold-plugins:
```

## 4. macOS / Linux Always-On Hosting

- Interactive: `scripts/start.sh` (or `npm start`), keeping the terminal open (allow incoming connections on macOS firewall prompt).
- Linux systemd (`/etc/systemd/system/stronghold.service`):
  ```ini
  [Unit]
  Description=Stronghold Protocol game server
  After=network-online.target
  Wants=network-online.target

  [Service]
  WorkingDirectory=/opt/Stronghold-Protocol
  ExecStart=/usr/bin/node server/index.js
  Environment=PORT=3000 HOST=::
  Restart=always
  RestartSec=5
  User=stronghold

  [Install]
  WantedBy=multi-user.target
  ```
  Run `sudo systemctl daemon-reload && sudo systemctl enable --now stronghold`; view logs with `journalctl -u stronghold -f`; open port with `sudo ufw allow 3000/tcp`.

## 5. Troubleshooting

| Symptom                          | Resolution                                                                                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anything unexpected              | Run `node tools/doctor.mjs`: checks Node, deps, assets, port conflicts, LAN IPs, firewall, and network category                                                                     |
| `EADDRINUSE` / port in use       | Another instance or app uses 3000; pass `--port 3001` or stop the conflicting service                                                                                               |
| Friends cannot connect           | Firewall/Private profile (§1.2); share LAN IP rather than `localhost`; check guest Wi-Fi AP isolation; use §2 for remote peers                                                      |
| Placeholder art / no sound       | Incomplete asset setup; re-run `node tools/setup.mjs` (inspect `.cache/assets-report.json`; pass `--asset-source=mirror` if GitHub is throttled)                                    |
| Slow/failing asset downloads     | Interrupt and resume anytime; lower concurrency via `node tools/fetch-assets.mjs --concurrency=4`                                                                                   |
| Missing emotes / text-only guide | Same asset download (`node tools/setup.mjs`); both come from public mirrors (no game client needed)                                                                                 |
| Local extraction fails           | Game runs cleanly with fallbacks (§6); verify client files are downloaded and try Python 3.12 + recreate `.venv-extract` before `node tools/setup.mjs --local`                      |
| No 3D board                      | Needs locally extracted board textures (`node tools/doctor.mjs` checks availability) and WebGL2; copy `public/assets/local/` + `data/local-assets.json` from a matching Full Bundle |
| `/assets/~<hash>/…` URLs         | Normal since `0.2.6` for immutable browser caching; pass `SP_ASSET_INDEX=0` to disable temporarily if suspecting a proxy issue                                                      |
| Inspecting server egress         | Open `http://localhost:3000/healthz?traffic=1` from localhost/LAN (`traffic.http` and `traffic.ws`); client Settings -> Report Bug shows per-session `traffic:` summary             |
| Disconnections                   | Auto-rejoins same seat within 10 min (Team) or 24h (`config.constants.singleReconnectTime` [ASSUMED], Solo) on the same browser; server restarts end active in-memory rooms         |

## 6. Local Client Assets (Optional)

`public/assets/local/` and `data/local-assets.json` hold assets extracted from a local _Arknights_ PC client (`tools/local-extract`, `DESIGN §13`): run `node tools/setup.mjs --local` (or `--game "<dir-or-StreamingAssets/AB/Windows>"`). Full release bundles include them pre-extracted; Lite/source installs without a client use clean built-in fallbacks:

| Asset Group                                                                                                       | Fallback Without Local Assets                                  |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Official 3D board (textures, models, stage VFX)                                                                   | 2D procedural board                                            |
| Official battlefield scenes (11 battlefields, 9 sand-themed; `--scenes` on source/lite)                           | Procedural metallic tiles on 3D board                          |
| Selected official HUD icons & frames (comms/emote frames, pause/replace/loadout/leak UI, module icons)            | Clean styled substitutes                                       |
| Heated / Blaze Originium Slug models                                                                              | Tinted standard slugs                                          |
| 40 summon models (operator-kit summons + Catherine's Crawling Shield / SilverAsh Tempest Eye)                     | Diamond summon portraits                                       |
| Official Battle VFX (`0.3.0`, `extract.py --only fx --fx-set used`, ~8,800 files / ~190 MB, `data/local-fx.json`) | Built-in WebGL effects; Official VFX toggle hidden in Settings |

**Headless Servers**: copy `public/assets/local/`, `data/local-assets.json`, and `data/local-fx.json` from the **exact matching version** of the Full Bundle (`npm run doctor` validates groups and counts automatically). Note that Emotes (`6 × 6`) and the 18-page Guide tutorial images download from public mirrors via `node tools/setup.mjs` (no local client required); to add only the `0.2.0` summon models (`spine/token/<id>`) to an earlier extract, run `tools/local-extract/extract.py --only spine/token` in `.venv-extract`.

**Scene Extraction**: run `node tools/setup.mjs --scenes` (or `python3 tools/local-extract/fetch_scenes.py` + `extract.py --only scene` using `.venv-extract`), fetching 33 scene bundles from season CDN `26-04-13-12-31-42_e9b560`. **WebP optimization**: `extract.py --webp` creates WebP variants alongside PNGs, trimming 3D board downloads (~6.7 MB -> ~2 MB) and 18 guide pages (~25.6 MB -> ~4.2 MB).

## 7. Release Packaging (Maintainers)

Packaging commands automatically run an isolated boot smoke test after generating release zips (#568), checking `/healthz`, `/`, and `/vendor/pixi.min.js` (`node tools/package-smoke.mjs <release.zip> [base.zip-or-dir]`).

Built from the source checkout via `tools/package.mjs`:

```bash
npm run package -- --dry-run --list
npm run package -- --out <dir>
npm run package:lite -- --out <dir>
npm run package -- --update --from <old-full.zip>[,<…>] --out <dir>
node tools/package.mjs --assets --out <dir>
node tools/package.mjs --theme-packs --out <dir>
```

Full, lite and update builds also write the March 7th media ZIP to the same output directory. For any first-party
plugin, build its verified media attachment `<id>-<plugin-version>-assets.zip` with
`npm run package:plugin-assets -- <id> [dir]` (default `.cache/plugin-assets/`). Upload the attachments with the game
ZIPs on the [fork's GitHub Releases](https://github.com/Student-Institution-of-Mihoyo-Players/Mihoyo-Stronghold-Protocol/releases)
using the game version tag, such as `v0.4.0`. To release changed media, bump the plugin version, run
`node tools/plugin.mjs pack <id>` in the release checkout, and (if the plugin keeps a separate release lock such as
`tools/assets/march7-release.json`) refresh it (`npm run package:march7 -- --refresh-release-lock`) before committing
and packaging the attachment.

- **Included**: git-tracked `server/`, `shared/`, `data/`, `public/` (excluding `public/dev/`), tracked `packs/`, `plugins/{README.md,AGENTS.md,_template/}`, first-party plugin definitions and `plugin.lock.json` (see [plugin asset locations](PLUGINS.md#plugin-asset-locations)), launch scripts, player tools (`setup`, `vendor`, `fetch-assets`, `tools/assets/`, `doctor`, `tools/local-extract/`, `crop-board-atlas.mjs`, `plugin.mjs`), `schemas/`, plugin author docs (`PLUGINS.md`, `PLUGIN-GUIDE.md`, `PLUGIN-DSL.md`, `PLUGIN-API.md`, `PROTOCOL.md`, `RENDER.md`, `VFX-FORMAT.md`), `test/helpers/battleHarness.js`, four runtime tables in `sources/arknights/`, `package.json`/`package-lock.json`, `assets.lock.json`, notices, the [Playing Guide](PLAYING.md), `docs/DEPLOY.md`, generated `packs/index.json`, production `node_modules` (`npm ci --omit=dev`), and `public/vendor`. Full zips add `data/assets.json` art, `public/fonts`, `public/assets/local/`, and `data/local-assets.json`. Japanese operator voices (`audio.voiceJp`, 2,674 files / ~85 MB / ~76 MB zipped) are controlled by `FULL_ZIP_JP_VOICE` in `tools/package.mjs` (default `true`; when set to `false`, Lite setup downloads them on demand and players fall back to CN voices beforehand). EN/KR/Regional voices (`audio.voiceEn` / `audio.voiceKr` / `audio.voiceNative`, 5,712 files / ~169 MB / ~157 MB zipped) are controlled by `FULL_ZIP_OPTIONAL_VOICE` (default `true`).
- **Excluded**: dev tests, build/check/sync tools (`tools/asset-sync/`, `tools/ci.mjs`, etc.), `make-windows-bundle.mjs`, `docs/img/`, `handoff/`, `.github/`, `types/`, Docker/lint configs, personal host paths, untracked plugins, and unstaged tracked edits.
- **Closure Theme Pack (`--theme-packs`, 0.4.0+)**: keeps `ac_s_closur` and 12 `ui/outer` images out of standard zips per owner decision (2026-11-15, §37.232) and packages `Stronghold-Protocol-v<version>-theme-ac_s_closur.zip` separately for Settings -> UI Themes import.

## 8. Plugins: Server Owner Policy (0.3.0+)

Server owners place plugins in `plugins/<id>/` ([PLUGINS.md](PLUGINS.md) §2) and optionally restrict room usage via `plugins/config.json`:

```json
{
  "rooms": "host",
  "default": [],
  "allow": ["*"],
  "classes": { "cosmetic": true, "content": true },
  "limits": { "maxSets": 4 },
  "allowIncompatible": false
}
```

| Field                | Meaning                                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rooms`              | `"host"` (room host picks, default), `"fixed"` (locked to `default`), or `"off"` (vanilla only for rooms; personal client cosmetic plugins unaffected) |
| `default`            | Plugin IDs enabled automatically in new rooms                                                                                                          |
| `allow`              | `["*"]` or explicit allowed IDs                                                                                                                        |
| `classes`            | Enable/disable plugin classes (`cosmetic`, `content`, plus `script` / `trusted` when enabled by mode)                                                  |
| `limits.maxSets`     | Max concurrent gameplay content sets (`0–64`, default `4`)                                                                                             |
| `allowIncompatible`  | Allow incompatible version flags in lobby warnings (builder still blocks loading; `DESIGN §32.6` TODO)                                                 |
| `allowDownloadHosts` | Extra host / `host:port` / `[ipv6]:port` allowlist (or `SP_PLUGIN_DOWNLOAD_ALLOW`) for URL installs beyond public HTTPS `:443`                         |

- `SP_PLUGINS=off|host|fixed` overrides `config.json`'s `rooms`. Config reloads within ~1s without restart.
- Gameplay-plugin content sets run in isolated child processes (shared per `cs`; ~0.2s startup, ~117 MB RSS, 768 MB heap cap, 4 max sets, 10m idle timeout, 10s heartbeat watchdog). Avoid `SP_MATCH_HOST=worker` on public servers (a V8 OOM in a worker thread terminates the whole server process). `/healthz` reports active `content.sets`.
- URL installation ([PLUGINS.md](PLUGINS.md) §17) requires public HTTPS `:443` + zip SHA-256 verification and refuses private/loopback/link-local redirects unless allowlisted.

### Test Console (0.3.1)

Accessible from localhost/LAN via Studio's top bar or `/studio/console.html` (same Studio key & `SP_STUDIO=off` gate). Validates scenarios on server and runs single battles purely in-browser with no match/stat impact (scenarios persist in browser / export JSON). See [PLUGIN-GUIDE.md](PLUGIN-GUIDE.md#test-console).

Full-match **Test Rooms** are off by default; enable via `SP_TEST_MODE=1` (or `--test-mode 1` / `force` / `off`). `1` activates only when bound interfaces resolve exclusively to loopback/LAN/CGNAT/ULA; public binds require `SP_TEST_MODE=force`. Only the room host can create test rooms or execute commands (funds, units, items, LP, boss HP, skip rounds/phases, rig next shop, pause/resume phase timers, bonus Alliance members/stacks, change Strategy, upgrade Dispatch Center, add bounties, pick Improv); invalid IDs/counts reject without clamping (8 commands/10s rate limit). Every command logs to `[test-audit ROOM]` and `[test-input ROOM]` (capped at 4,096 lines for offline replay in `server/match/testReplay.js`), and test matches never award local stats, certifications, trophies, or titles.

## 9. Script Sandbox & CSP (0.3.0+)

`SP_PLUGIN_SCRIPTS=sandbox` (`--scripts sandbox` or `scripts\start-windows-sandbox.bat`) enables SES sandboxed script plugins safely for public hosts (requires valid lock + byte verification, without trusted pin or per-player prompt; room tagged **Script (Sandbox)**). First uncached registration probe pauses lobby up to 5s per plugin (`SP_SCRIPT_PROBE_MS`, `500–60000`). Sandbox server hosts force Node child processes under `--permission` read-only to install root. Remember Node 22 `--permission` does not isolate TCP/UDP/DNS networks — run containers / network namespaces and non-privileged users for untrusted workloads [ASSUMED]. See [Node 22 permissions](https://nodejs.org/docs/latest-v22.x/api/permissions.html).

Strict default CSP covers main app, dev pages, and `/studio/` using SHA-256 importmap hashes (no `unsafe-eval` on main pages; allowed only in sandboxed simulation Worker alongside `connect-src 'none'`; reverse proxies should preserve CSP headers and not block `blob:` media). `SP_CSP=off` disables top-level CSP [ASSUMED] without weakening `/p/` or Worker isolation.

## 10. Trusted Script Plugins (Native Execution, Experimental)

Scripts are off by default. After reviewing every file, pack the plugin and set `SP_PLUGIN_SCRIPTS=trusted`.
In `plugins/config.json`, add `"trusted": { "<id>": "<SHA-256 of plugin.lock.json>" }`. The exact lock and every
file must match; repack and repin after edits. The catalogue still lists disabled scripts with a refusal reason.

Bind to an explicit loopback or private LAN IP. Public addresses and wildcard listeners (`0.0.0.0`, `::`) refuse
trusted code; `SP_PLUGIN_SCRIPTS=trusted-force` explicitly overrides this [ASSUMED name]. The check uses the listening
address, never a request's address. If a public reverse proxy fronts the server, make the same public-deployment
`trusted-force` decision even when the listener is on a loopback address. Existing room class/allow policy still applies.
All numeric spellings of IPv6 zero, IPv4 0/8 and IPv4-mapped equivalents are refused;
the actual address returned after binding is checked again, and any refused trusted service is killed and reaped.

This executes native third-party code: it can control a player's whole game page, and server code can access the
server account's files and network. The lexical "sandboxable" label is not isolation. Every seated player must accept
the current content hash before starting; a red banner stays visible. Unconsenting spectators receive data/snapshots
only. Infinite loops in the page are not stopped by P3a's action budget. Use only code all participants trust.

Gameplay code always runs in a match child, including bots and `SP_VERIFY`; it never runs in the main server.
Experimental trusted server entries use a separate child and become active at startup. Restart to change/revoke those
entries; end an active match to revoke its already pinned snapshot. Activation/request timeouts (5 s), startup failures
and shutdown use SIGKILL and wait for that child to exit. Its 128 MB old-space heap limit is not a total memory or
subprocess sandbox. Health extensions are limited to 16 KiB of UTF-8 JSON per plugin.

Composition keeps the synchronous C1 interface: an uncached registration probe pauses the lobby for up to 5 s per
plugin (`SP_SCRIPT_PROBE_MS`, 500–60000: raise it on a slow machine, where starting the engine and SES takes longer),
including vanilla rooms — once per plugin version and settings, since results are cached. Probes use SIGKILL and cache successes/failures by plugin, lock, source descriptor and
settings (256 recent results). The explicit local `node tools/plugin.mjs test <id>` command authorizes execution
without server mode or trusted-pin checks; it is not evidence that those files match the production pin.
Full SDK, pinning, consent and limitations: [PLUGINS §13](PLUGINS.md#13-scripts-p3a).

Node 22 `--permission` **does not restrict network access**, and symlinks inside the install directory pointing outside can expose unintended paths — keep `node_modules` physically inside the install root and isolate containers/network namespaces carefully.

## 11. Official Versions (0.3.2+)

The server ships five official game versions: Season 2 Part 2 (`act2autochess`, `data/*.json`), Season 2 Part 1 (`act2autochess@V2_1`), Season 1 Part 2 (`act1autochess`), Season 1 Part 1 (`act1autochess@V1_1`), and _Regulation: Sequence I_ (`act3autochess@V3_1`, `0.4.0+`) under `data/versions/`. **All five are enabled by default**, with _Regulation: Sequence I_ selected as the lobby default (`shared/versions.js LOBBY_DEFAULT_VERSION`). Setting `SP_VERSIONS=act2autochess` limits the server to Season 2 Part 2 and hides the Lobby version selector (`DESIGN §35.23.11`).

| Env Variable           | Purpose                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| `SP_VERSIONS`          | `all` (default) or comma-separated version IDs (invalid IDs logged and ignored)                              |
| `SP_VERSION_DEFAULT`   | Default version for new rooms (defaults to Regulation: Sequence I, else Season 2 Part 2, else first enabled) |
| `SP_MAX_VERSION_HOSTS` | Max concurrent non-default version child processes (defaults to enabled non-default count, min 1)            |

- Non-default versions spawn lazy child processes on their first match (~100+ MB RSS [ASSUMED], 10m idle timeout) and always rehearse AI layouts on the server. Browsers fetch ~5 MB of version data on first selection; `/healthz` adds a `versions` block when non-default versions are active. Programmatic config `startServer({ versions: { enabled, default, maxHosts } })` takes priority over env vars.

## 12. Capacity & Tuning (Server Quotas)

Hardcoded defaults can be overridden via env vars (explicit `startServer()` options still win); startup logs active limits:

```
[http] limits: rooms 1000 (16/network), matches 8/network, sockets 2000 (64/network)
```

Note that `0` differs by quota scope: **global quotas** (`SP_MAX_ROOMS`, `SP_MAX_CONNECTIONS`) set to `0` reject everything, whereas **per-network** (`_PER_ADDR`) and `SP_MAX_ONLINE` quotas set to `0` mean unlimited.

| Variable                      | Default | Meaning                                                                                                                                                     |
| ----------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SP_MAX_ROOMS`                | `1000`  | Global max concurrent rooms (`0` = reject all)                                                                                                              |
| `SP_MAX_ROOMS_PER_ADDR`       | `16`    | Max rooms per client network (`0` = unlimited)                                                                                                              |
| `SP_MAX_MATCHES_PER_ADDR`     | `8`     | Max active matches per client network (`0` = unlimited)                                                                                                     |
| `SP_MAX_CONNECTIONS`          | `2000`  | Global concurrent WebSockets (`0` = reject all -> HTTP **503**)                                                                                             |
| `SP_MAX_CONNECTIONS_PER_ADDR` | `64`    | Concurrent sockets per client network (`0` = unlimited -> HTTP **429**)                                                                                     |
| `SP_MAX_ONLINE`               | `0`     | Max concurrent authenticated players (`0` = unlimited; rejects new handshakes with "Server full", while reconnect tokens still pass if socket limits allow) |

Operational notes:

- **503 / 429** occur at WebSocket upgrade for connection caps; `SP_MAX_ONLINE` and `SP_MAX_ROOMS` return protocol errors after `hello`.
- Per-network accounting relies on `clientAddress()`, which trusts `CF-Connecting-IP` / `X-Real-IP` / `X-Forwarded-For` only when `TRUST_PROXY` allows (do not set `TRUST_PROXY=1` on direct home connections without a proxy).
- Invalid non-integer or negative values warn and preserve defaults.
- Room quotas free only when `disposeRoom` removes the room (after lobby grace or match teardown), not immediately on socket drop.
