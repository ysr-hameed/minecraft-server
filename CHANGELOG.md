# Changelog

## 2.3.0

- Add an optional authenticated Bedrock farm client with timed Join and Leave controls in Players.
- Keep account linking in the service user’s terminal and end farm sessions when the server stops.

## 2.2.0 — 2026-12-22

- Support the current Bedrock public-IP setting for servers behind NAT.

- Show last and next stable-update checks, latest discovered version and network errors in Settings.
- Separate the automatic update interval from the page cache and serialize checks and installations.
- Recover unexpected server exits with exponential backoff and a retry limit; manual Stop cancels pending recovery.
- Bound asynchronous console-log storage and queued output, with configurable file rotation.
- Extract recovery and logging into focused modules with regression coverage.

## 2.1.1 — 2026-12-22

- Restrict post-login redirects to known panel routes and generate world-export archive names independently of request input.
- Disable dependency lifecycle scripts during automated installation and restrict server executable permissions to its owner.
- Correct mobile sticky navigation and make background promise handling explicit.

## 2.1.0 — 2026-12-22

- Fix installer, version selection and automatic-update routes being intercepted by the generic server action handler.
- Install newer stable releases on empty servers, recheck players after downloading, and retry checks automatically.
- Download before downtime, back up before updates, and recover the old installation if a running server fails after upgrading.
- Add official API fallback, bounded download timeouts, streamed downloads and validated archive extraction.
- Fix legacy backup names containing `#`, failed daily-backup retries, concurrent starts and background polling consuming flash messages.
- Protect file/world paths, reject symlink archives, add CSRF protection and remove known default credentials.
- Introduce a responsive interface with self-hosted fonts, shared SVG icons, live resource usage, update progress, address copying and console tools.
- Extract shared navigation, settings fields and controls; add consistent formatting, regression tests, browser checks and CI.
- Add the MIT license, contribution and security guides, issue templates, Docker Compose and corrected deployment instructions.
