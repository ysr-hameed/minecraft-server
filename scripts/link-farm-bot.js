// Run from a private terminal as the panel's service user.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const config = require('../src/config');
const result = spawnSync(
  path.join(config.root, 'bin', 'farmbot'),
  ['login', path.join(config.runtimeDir, 'farm-account.json')],
  { stdio: 'inherit' },
);
if (result.error)
  console.error(
    'Build bin/farmbot first. See the Farm bot instructions in README.md.',
  );
process.exitCode = result.status ?? 1;
