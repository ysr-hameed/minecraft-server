# Contributing to SlyxPanel

Thanks for helping people host their own Bedrock worlds.

## Start locally

Use Node.js 22+ on Linux. Install `zip`, `unzip`, `curl` and Python 3, then run `npm ci --ignore-scripts --omit=optional`. Copy `.env.example` to `.env`, choose a unique panel password and signing secret, and use temporary server/storage directories. Set `MC_AUTO_START=false` and `MC_AUTO_UPDATE=false` when working only on the interface.

Run `npm run dev` for watch mode. Use `npm run format` for consistent JavaScript, CSS and EJS formatting. Shared SVG icons and control/field partials live in `views/partials`; reuse them to keep interaction patterns consistent. Run `npm run check` and `npm test` before opening a pull request. Tests use their own temporary directories and a fake server; no Mojang download or public VPS is needed.

## Keep changes easy to review

1. Open an issue for a large feature or architecture change so we can agree on scope.
2. Create a branch, make a focused change, and include regression coverage for behavior changes.
3. Explain the problem, the resulting behavior and how you tested it in the pull request.
4. For UI changes, check keyboard navigation, 360px phone width, desktop width and reduced-motion settings. Include screenshots without passwords, server identities or player information.

Keep the panel small: use server-rendered HTML and plain browser APIs unless a dependency has a clear benefit. Preserve existing worlds, configuration and runtime metadata. Treat live-server changes as migrations; do not test destructive operations on production data.

Never commit `.env`, SSH keys, session secrets, server identity files, worlds, backups, Minecraft binaries or player data. Report security issues privately as described in SECURITY.md.

## Test focus

The suite covers release discovery, update route dispatch, idle updates, concurrent starts, failed-download preservation, failed-start rollback, legacy backup names, archive containment, authentication and CSRF. Add a case that would fail without your fix.

By contributing, you agree to license your changes under the repository's MIT license. Be respectful and provide enough detail for others to reproduce problems.

## Optional browser checks

Install Python Playwright (`python3 -m pip install playwright` and `python3 -m playwright install chromium`), then run `npm run test:ui`. Leave localhost port 5099 free. The script starts an isolated demo server, checks all seven pages at four widths, exercises key interactions, and writes screenshots to `docs/screenshots/`. It does not connect to your Minecraft server. Screenshot numbers come from the test machine; do not mistake them for production telemetry.
