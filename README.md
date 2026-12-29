# SlyxPanel

A small, self-hosted control panel for the **official Minecraft Bedrock Dedicated Server**. Manage your server, worlds, players and backups from a phone or desktop. Built with Node.js, Express, EJS and plain CSS/JavaScript — no database, frontend build or external font requests. Manrope and Public Sans are served locally under their included SIL Open Font Licenses.

[![Tests](https://github.com/ysr-hameed/minecraft-server/actions/workflows/ci.yml/badge.svg)](https://github.com/ysr-hameed/minecraft-server/actions/workflows/ci.yml)

![SlyxPanel server overview](docs/screenshots/overview-desktop.png)

## What it does

- Start, stop and restart Bedrock with live CPU, memory, storage and player counts.
- Discover stable and preview releases directly from Mojang. Download before stopping the server, back up before installation, and restore the previous files if an update fails to start.
- Automatically update to a **newer stable** release when no players are connected. It checks every 15 minutes by default (`MC_UPDATE_CHECK_INTERVAL`), rechecks occupancy after download, and never automatically downgrades a preview build.
- See the last update check, next scheduled check and discovery errors in Settings.
- Recover from unexpected crashes with bounded, increasing retry delays. Intentional stops stay stopped.
- Rotate console logs automatically (40 MB total by default) and bound the pending write buffer.
- View update phases and failures in the panel. Search, pause and download console logs.
- Create, import, activate and export worlds; manage players and edit server settings.
- Create local backups, restore them, and optionally copy archives to S3-compatible storage.
- Use a responsive interface with keyboard focus, mobile navigation and copyable server addresses.

This is for **Bedrock Edition**, not Java Edition. SlyxPanel is an independent project, not an official Mojang or Microsoft product. Minecraft server binaries are downloaded from Mojang and are **not included or covered by this repository's MIT license**. Read and accept the [Minecraft EULA](https://www.minecraft.net/eula) and [download terms](https://www.minecraft.net/en-us/download/server/bedrock) before installing the server.

## Requirements

- Linux **x86-64** for the official Bedrock binary. Ubuntu 22.04 or newer is the deployment target; ARM VPSes cannot run the official binary natively.
- Node.js **22 or newer**, `curl`, `zip`, `unzip`, and outbound HTTPS.
- Memory and disk for your world, the panel, and backups. An update temporarily holds the old and new installations plus the downloaded archive. Keep several GB free and size RAM for your players and world.
- A compatible Bedrock client. Preview builds may require preview clients and can upgrade worlds irreversibly.

## Quick start

```bash
git clone https://github.com/ysr-hameed/minecraft-server.git
cd minecraft-server
sudo apt-get install -y curl zip unzip
npm ci --ignore-scripts --omit=optional
cp .env.example .env
# Edit .env: set a unique MC_PANEL_PASSWORD and SECRET_KEY.
# Generate a signing secret with: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
nano .env
npm start
```

On first start the panel downloads the official stable server. To prepare it separately, stop any running panel first and run `npm run install-bds`. Use `npm run install-bds -- --check` to check the current official version without installing it.

Open `http://127.0.0.1:5000`. On a remote VPS, prefer an SSH tunnel or an HTTPS reverse proxy for the administration panel:

```bash
ssh -L 5000:127.0.0.1:5000 ubuntu@YOUR_VPS_IP
```

For a tunnel-only panel, set `MC_PANEL_HOST=127.0.0.1`. For a single trusted HTTPS reverse proxy, set `MC_TRUST_PROXY=true` and `MC_SECURE_COOKIES=true`, and bind the panel to loopback so clients cannot bypass that proxy. Do not expose an administration password over public HTTP.

## Ubuntu VPS installer

From your checkout, run:

```bash
bash deploy_vps.sh
```

The script installs system packages and Node.js 22 when needed, stops an existing panel, installs locked dependencies, creates credentials only if `.env` is absent, downloads Bedrock, and creates `minecraft-panel.service`. It preserves an existing `.env`. Review the script before running it; it changes systemd and local firewall rules. It does not configure your cloud provider's firewall or HTTPS.

```bash
sudo systemctl status minecraft-panel
sudo journalctl -u minecraft-panel -f
```

## Connect from Minecraft

In **Play → Servers → Add Server**, enter your VPS public address and the configured `server-port` (default `19132`). Use the actual transport in `server.properties`:

| Setting                                 | Default   | Network rule                                  |
| --------------------------------------- | --------- | --------------------------------------------- |
| Panel                                   | TCP 5000  | Prefer private access or an HTTPS proxy       |
| NetherNet signaling (`server-port`)     | TCP 19132 | Allow to the server                           |
| NetherNet gameplay (`server-udp-ports`) | UDP 19133 | Allow the configured public and internal port |
| Legacy RakNet                           | UDP 19132 | Only for builds configured to use RakNet      |

For a public VPS behind NAT, set `MC_PUBLIC_IP=YOUR_PUBLIC_IPV4` and `MC_UDP_PORTS=19133:19133`. Use an IPv4 address, not a hostname. Apply matching rules in both your host firewall and cloud firewall. The deployment script opens TCP 19132 and UDP 19132/19133. Keep the Minecraft client compatible with the installed build.

## Farm bot

An optional headless Bedrock client can keep a **natural mob farm** active without another device running. It connects to the local server using a separate Microsoft account. The panel works without the helper. This client targets NetherNet protocol 2259. After a Bedrock protocol change, check for an updated compatible gophertunnel release and rebuild the helper.

1. With a separate multiplayer-enabled Bedrock account, join normally, walk to a protected AFK spot, and disconnect there. Allow-list that account if required. Keep its inventory empty. No operator privileges or cheats are needed.
2. Build on Linux with Go 1.25 or newer, from the project root. For a small VPS, build on another Linux machine of the same architecture and copy only the binary to the VPS.
3. Run the sign-in command as the panel service user in a private terminal. Follow Microsoft's device sign-in instructions for the farm account. Keep the code private.
4. Reload **Players → Farm bot**, choose a session from 30 minutes to 8 hours and select **Join farm**. Check for **In world**. Choose **Leave** to end early.

```bash
mkdir -p bin
(cd bot && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o ../bin/farmbot .)
chmod 700 bin/farmbot
node scripts/link-farm-bot.js
```

The account resumes at its saved position. The bot stays still and turns slightly once a minute. It cannot navigate, fight, collect XP on your behalf, or return after death. Server idle policies may disconnect it. It leaves on session expiry or server shutdown and does not automatically rejoin. While present it counts toward the player limit and delays idle-only maintenance. Automatic server updates do not upgrade the client library.

At simulation distance 4, keep natural spawning platforms more than 24 and at most 44 blocks from the account in three dimensions. Spawner blocks and other farm types have different activation rules. See [Bedrock spawning mechanics](https://minecraft.wiki/w/Mob_spawning). Confirm the farm works from that spot with the account before relying on unattended sessions.

The helper stores its account token with owner-only access in the configured runtime directory as `farm-account.json`. To unlink, leave the session and remove that file as the service user. Revoke account access through Microsoft if needed. Never upload the runtime directory or post sign-in codes in issues.

## Configuration

Copy `.env.example` and edit it. Relative storage paths resolve from the working directory; the example works directly in a checkout. Do not commit `.env`, session secrets, server identities, backups or worlds.

| Variable                                   | Default                | Purpose                                                                                    |
| ------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------ |
| `MC_PANEL_PASSWORD`                        | required               | Unique administration password; known defaults are rejected                                |
| `SECRET_KEY`                               | private generated file | Session signing secret; when absent it persists in `runtime/session-secret`                |
| `MC_PANEL_HOST` / `MC_PANEL_PORT`          | `0.0.0.0` / `5000`     | Panel listen address                                                                       |
| `MC_TRUST_PROXY`                           | `false`                | Trust one reverse-proxy hop; restrict direct access when enabled                           |
| `MC_SECURE_COOKIES`                        | `false`                | Require HTTPS cookies                                                                      |
| `MC_SERVER_DIR`                            | `./bedrock_server`     | Server files and worlds                                                                    |
| `MC_BACKUP_DIR`                            | `./backups`            | Backup archives                                                                            |
| `MC_RUNTIME_DIR`                           | `./runtime`            | Installed version, player IDs, preferences, session secret                                 |
| `MC_UPLOAD_DIR` / `MC_LOG_DIR`             | `./uploads` / `./logs` | Temporary archives and console log                                                         |
| `MC_AUTO_START`                            | `true`                 | Start Minecraft when the panel starts                                                      |
| `MC_AUTO_UPDATE`                           | `true`                 | Initial auto-update preference; the setting saved in the UI takes precedence               |
| `MC_VERSION_CACHE_TTL`                     | `21600`                | Release cache lifetime for page requests, seconds                                          |
| `MC_UPDATE_CHECK_INTERVAL`                 | `900`                  | Automatic stable-update polling, seconds (60–86400)                                        |
| `MC_AUTO_RESTART`                          | `true`                 | Recover after unexpected process exits; intentional stops cancel recovery                  |
| `MC_RESTART_DELAY` / `MC_RESTART_ATTEMPTS` | `30` / `5`             | Initial retry delay in seconds (10–300), retry limit (1–10); delay doubles up to 5 minutes |
| `MC_LOG_MAX_MB` / `MC_LOG_ARCHIVES`        | `10` / `3`             | Per-file limit (1–100 MB) and rotated archives (1–10), plus the current console log        |
| `MC_STOP_TIMEOUT` / `MC_START_TIMEOUT`     | `30` / `90`            | Graceful-stop / readiness timeouts, seconds                                                |
| `BACKUP_HOUR`                              | `3`                    | Daily backup after this hour in the server's local timezone                                |
| `MC_MAX_UPLOAD_MB`                         | `1024`                 | Compressed upload limit; extracted archives are limited to 4 GB / 100,000 entries          |
| `MC_TRANSPORT`                             | `nethernet`            | Initial network transport                                                                  |
| `MC_PUBLIC_IP`                             | empty                  | Public IP advertised by current Bedrock builds behind NAT                                  |
| `MC_UDP_PORTS`                             | `19133`                | Gameplay mapping; use the public IP form on a VPS                                          |

More initial gameplay defaults are in `.env.example`. Existing `server.properties` is kept during updates. Set `MC_UDP_PORTS` carefully: an explicit environment mapping is reapplied when starting the server.

### Backups and updates

Stable release checks run at panel startup and on the configured interval while automatic updates are enabled. A check failure leaves the existing server intact and retries on the next interval. Settings shows the last attempt, next scheduled check, and latest discovered stable version. The schedule is polling, so releases are not installed instantly when Mojang publishes them. Busy maintenance or connected players defer installation; the server checks again on a later interval. Preview versions remain manual.

Crash recovery waits 30, 60, 120, 240 and 300 seconds by default. Five minutes of uptime resets the retry budget on the next unexpected exit. After the limit, inspect Console and press Start to try again. Stop cancels a pending restart, including while the server is offline. Recovery does not interrupt backups, installation or shutdown. `MC_AUTO_START` separately controls startup when the panel itself restarts.

Console writes are asynchronous. Logs rotate to `console.log.1` through `.3`; an oversized legacy log is reduced to its newest configured-size tail on the next write. During excessive output, pending writes are bounded to 1 MB and additional disk-log entries can be dropped. Backup archives and Minecraft-generated content logs are not automatically pruned.

Backups briefly stop Minecraft for a consistent LevelDB snapshot, then restart it if it was running. Daily backups wait for an empty server and retry after failures. Manual backups may disconnect players; the UI asks first. Restore creates a safety backup and leaves Minecraft stopped for review. Stop Minecraft before exporting a world or changing files through the file manager.

Updates download and validate before downtime, create a pre-update backup, prepare a sibling installation, and switch directories on the same filesystem. If a running server's new binary fails to become ready, the previous installation and version are restored and restarted. Keep persistent server storage on a normal directory: atomic directory switching does not work when `MC_SERVER_DIR` itself is a mount point. Use a parent mount instead (as in the Compose example).

Backups are retained until you delete them. Watch free disk space and keep an off-device copy. SlyxPanel does not claim to make world downgrades safe. A machine crash during a filesystem switch may require restoring the sibling `.previous-*` directory; avoid killing the panel during installation.

For S3 copies, install optional dependencies with `npm ci --ignore-scripts --include=optional`, then configure `AWS_BUCKET_NAME`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and optionally `AWS_ENDPOINT_URL_S3` / `AWS_BACKUP_PREFIX`. Local backups do not depend on cloud upload success. Use limited bucket credentials.

### Docker

```bash
cp .env.example .env
# Set credentials in .env first.
docker compose up -d --build
```

The container runs as the unprivileged `node` user and persists a parent `/data` volume for server files, backups and runtime state. Use an x86-64 host. Panel and Bedrock ports are documented in `compose.yaml`; set your public UDP mapping for VPS/NAT hosting.

## Troubleshooting

- **Update button does nothing:** run version 2.1 or newer; earlier code routed installation requests into the generic start/stop handler.
- **Release check fails:** use Settings → Check for updates. Both official API endpoints have timeouts. Your existing installation remains usable if Mojang is unavailable.
- **Download fails:** the console shows the failed phase. Check outbound HTTPS, free disk space, `curl`, and `unzip`. A failed download does not stop the existing server.
- **New build fails to start:** check the console for missing Linux libraries or architecture errors. An update of a running server attempts automatic rollback.
- **Join fails:** check client version, the configured transport and both host/cloud port rules. A healthy panel alone does not prove gameplay connectivity.
- **Form expired / 403:** reload and sign in again. This protects changes against cross-site requests.
- **Files cannot be edited:** stop Minecraft first. Links and paths outside the server directory are refused.

## Development and contributing

```bash
npm ci --ignore-scripts --omit=optional
npm run check
npm test
npm run format:check
```

Tests use Node's built-in test runner, temporary directories and a small fake server process. They do not download Minecraft or access a real world. Linux, Python 3, `zip` and `unzip` are required for the archive fixtures. See [CONTRIBUTING.md](CONTRIBUTING.md) for development and pull-request guidance, and [SECURITY.md](SECURITY.md) for private vulnerability reporting.

| Path                                   | Responsibility                                            |
| -------------------------------------- | --------------------------------------------------------- |
| `server.js`                            | Express routes, authentication and CSRF protection        |
| `src/manager.js`                       | Process lifecycle, updates, worlds, backups and players   |
| `src/releases.js`                      | Official release discovery and streamed downloads         |
| `src/util.js`                          | Safe paths, bounded archive extraction and file utilities |
| `src/stats.js`, `src/s3.js`            | Host metrics and optional cloud backups                   |
| `src/navigation.js`, `src/settings.js` | Shared navigation and settings definitions                |
| `views/`, `public/`                    | Server-rendered interface and lightweight browser code    |
| `test/`                                | Regression and HTTP integration tests                     |

Licensed under [MIT](LICENSE). Contributions welcome.
