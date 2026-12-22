// Isolated demo data for browser tests. Never uses an existing server directory.
const fs = require('fs');
const path = require('path');
const root = fs.mkdtempSync(
  path.join(require('os').tmpdir(), 'slyxpanel-browser-'),
);
for (const name of ['SERVER', 'BACKUP', 'UPLOAD', 'RUNTIME', 'LOG'])
  process.env[`MC_${name}_DIR`] = path.join(root, name.toLowerCase());
process.env.MC_PANEL_PASSWORD = 'browser-test-password';
process.env.SECRET_KEY = 'browser-fixture-session-secret';
process.env.MC_AUTO_START = 'false';
process.env.MC_AUTO_UPDATE = 'false';
const project = path.resolve(__dirname, '..');
const config = require(project + '/src/config');
const manager = require(project + '/src/manager');
const release = {
  version: '1.26.71.1',
  url: 'https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.26.71.1.zip',
};
manager.latestRelease = async () => ({
  latest: release,
  preview: {
    version: '1.27.0.22',
    url: 'https://www.minecraft.net/bedrockdedicatedserver/bin-linux-preview/bedrock-server-1.27.0.22.zip',
  },
  fetchedAt: Date.now(),
});
(async () => {
  await manager._ensureServerFiles();
  await manager.saveProperties({
    'server-name': 'The Overworld',
    'level-name': 'Survival Island',
  });
  fs.writeFileSync(
    path.join(config.runtimeDir, 'bds-version.json'),
    JSON.stringify({ version: '1.26.62.1' }),
  );
  fs.writeFileSync(manager.binaryPath(), 'fixture');
  for (const name of ['Survival Island', 'Creative builds']) {
    fs.mkdirSync(path.join(config.serverDir, 'worlds', name), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(config.serverDir, 'worlds', name, 'level.dat'),
      'fixture',
    );
  }
  manager._appendLog('[server] Ready to welcome your next adventure.');
  manager._appendLog('[panel] Update available: 1.26.71.1');
  const server = require(project + '/server').app.listen(5099, '127.0.0.1');
  process.on('SIGTERM', () => {
    server.closeAllConnections();
    server.close(() => {
      fs.rmSync(root, { recursive: true, force: true });
      process.exit(0);
    });
  });
})().catch((error) => {
  console.error(error.message);
  fs.rmSync(root, { recursive: true, force: true });
  process.exitCode = 1;
});
