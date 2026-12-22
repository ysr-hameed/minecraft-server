#!/usr/bin/env node
const manager = require('../src/manager');
const fs = require('fs');
const path = require('path');
const config = require('../src/config');

(async () => {
  try {
    if (!process.argv.includes('--check')) {
      let pid;
      try {
        pid = Number(
          fs.readFileSync(path.join(config.runtimeDir, 'panel.pid'), 'utf8'),
        );
      } catch {}
      if (pid > 0) {
        let active = true;
        try {
          process.kill(pid, 0);
        } catch (error) {
          if (error.code === 'ESRCH') active = false;
        }
        if (active)
          throw new Error(
            'Stop the panel service before using the standalone installer, or update from Settings',
          );
      }
    }
    const releases = await manager.latestRelease(true);
    if (!releases.latest)
      throw new Error(
        'The official download API did not return a Linux server link',
      );
    console.log(`Latest official Bedrock: ${releases.latest.version}`);
    console.log(`URL: ${releases.latest.url}`);
    if (process.argv.includes('--check')) return;
    const result = await manager.install(releases.latest, { force: true });
    console.log(result.message);
    process.exit(0);
  } catch (error) {
    console.error(`Install failed: ${error.message}`);
    process.exit(1);
  }
})();
