# Security policy

Security fixes target the current `main` branch. Keep your installation and Node.js runtime updated.

Do not post passwords, signing keys, server identities, public exploit instructions or private world/player data in an issue. Use GitHub's private vulnerability reporting on this repository when available. If private reporting is unavailable, open an issue asking the maintainer for a private contact without including vulnerability details.

The panel grants full control over one Minecraft server. Only trusted administrators should have its password. Use an SSH tunnel, VPN or HTTPS reverse proxy; restrict direct panel access. Enable secure cookies when using HTTPS, and trust a proxy only when clients cannot bypass it. Run the panel as a dedicated non-root user with access only to its own storage.

Do not expose arbitrary server files or backups publicly. Downloads and uploads require authentication. Archive extraction is bounded and rejects traversal and links. These controls do not make untrusted Minecraft add-ons safe.
