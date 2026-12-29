const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = require('node:fs').mkdtempSync(
  path.join(os.tmpdir(), 'slyxpanel-test-'),
);
for (const name of ['SERVER', 'BACKUP', 'UPLOAD', 'RUNTIME', 'LOG'])
  process.env[`MC_${name}_DIR`] = path.join(root, name.toLowerCase());
process.env.MC_PANEL_PASSWORD = 'test-password-not-for-production';
process.env.SECRET_KEY = 'test-session-secret-not-for-production';
process.env.MC_AUTO_START = 'false';
process.env.MC_AUTO_UPDATE = 'false';
const config = require('../src/config');
const manager = require('../src/manager');
const { BedrockManager } = manager;
const { discover, parseRelease, compareVersions } = require('../src/releases');
const { resolveInside, unzipTo } = require('../src/util');
const release = {
  version: '1.26.71.1',
  url: 'https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.26.71.1.zip',
};

beforeEach(async () => {
  for (const dir of [
    config.serverDir,
    config.backupDir,
    config.uploadDir,
    config.runtimeDir,
    config.logDir,
  ]) {
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
  }
  manager.latestCache = {
    latest: release,
    preview: null,
    fetchedAt: Date.now(),
  };
  manager.installPromise = null;
  manager.startPromise = null;
  manager.backupPromise = null;
  manager.running = false;
});
after(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function oldServer(m, version = '1.26.62.1') {
  await m._ensureServerFiles();
  await fs.writeFile(m._versionPath(), JSON.stringify({ version }));
  await fs.writeFile(
    m.binaryPath(),
    '#!/usr/bin/env node\nconsole.log("Server started.");process.stdin.on("data",d=>{if(d.toString().includes("stop"))process.exit(0)});',
    { mode: 0o755 },
  );
  await fs.mkdir(path.join(config.serverDir, 'worlds', 'Keep me'), {
    recursive: true,
  });
  await fs.writeFile(
    path.join(config.serverDir, 'worlds', 'Keep me', 'level.dat'),
    'precious world',
  );
}
async function archive(
  binary = '#!/usr/bin/env node\nconsole.log("Server started.");process.stdin.on("data",d=>{if(d.toString().includes("stop"))process.exit(0)});',
) {
  const dir = await fs.mkdtemp(path.join(root, 'archive-'));
  await fs.writeFile(path.join(dir, 'bedrock_server'), binary);
  await fs.writeFile(
    path.join(dir, 'server.properties'),
    'server-name=Official default\n',
  );
  await fs.writeFile(path.join(dir, 'release-notes.txt'), 'New release');
  const zip = `${dir}.zip`;
  execFileSync('zip', ['-rq', zip, '.'], { cwd: dir });
  return zip;
}

// Download discovery is tested without depending on the external service.
test('release discovery falls back when the primary endpoint fails', async () => {
  let calls = 0;
  const result = await discover(async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 503 };
    return {
      ok: true,
      json: async () => ({
        result: {
          links: [
            { downloadType: 'serverBedrockLinux', downloadUrl: release.url },
          ],
        },
      }),
    };
  });
  assert.equal(calls, 2);
  assert.equal(result.latest.version, release.version);
});
test('discovery rejects missing Linux downloads and unsafe URLs', async () => {
  await assert.rejects(
    discover(async () => ({
      ok: true,
      json: async () => ({ result: { links: [] } }),
    })),
    /Stable Linux download is missing/,
  );
  assert.throws(() =>
    parseRelease(
      'http://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.26.71.1.zip',
    ),
  );
  assert.throws(() =>
    parseRelease('https://evil.example/bedrock-server-1.26.71.1.zip'),
  );
  assert.equal(compareVersions('1.26.100.1', '1.26.71.1'), 1);
  assert.equal(compareVersions('1.26.71.1', '1.27.0.22'), -1);
});
test('legacy backup filenames with # remain downloadable', async () => {
  const name = 'backup_2026-12-22_03-00_#12_daily.zip';
  await fs.writeFile(path.join(config.backupDir, name), 'archive');
  assert.equal(manager.backupPath(name), path.join(config.backupDir, name));
  assert.equal(manager.backupPath(`../${name}`), null);
  await fs.symlink(
    path.join(config.backupDir, name),
    path.join(config.backupDir, 'link.zip'),
  );
  assert.equal(manager.backupPath('link.zip'), null);
});
test('file and world operations reject traversal, symlinks and root aliases', async () => {
  assert.throws(() => resolveInside(config.serverDir, '../outside'));
  await fs.symlink(root, path.join(config.serverDir, 'outside'));
  assert.throws(() => resolveInside(config.serverDir, 'outside/secret'));
  assert.throws(() => manager.worldPath('../runtime'));
  assert.throws(() => manager.worldPath('.'));
  for (const alias of ['.', '/', 'folder/..'])
    assert.equal((await manager.deletePath(alias)).ok, false);
  assert.equal((await fs.stat(config.serverDir)).isDirectory(), true);
});
test('ZIP extraction rejects traversal and symlink entries', async () => {
  const file = path.join(root, 'unsafe.zip');
  for (const kind of ['traversal', 'link']) {
    execFileSync('python3', [
      '-c',
      'import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1],"w")\ni=zipfile.ZipInfo("../escape" if sys.argv[2]=="traversal" else "link")\ni.create_system=3\ni.external_attr=(0o120777 if sys.argv[2]=="link" else 0o100644)<<16\nz.writestr(i,"/etc/passwd")\nz.close()',
      file,
      kind,
    ]);
    await assert.rejects(
      unzipTo(file, path.join(config.uploadDir, kind)),
      /invalid relative path|Unsafe|link/,
    );
  }
});
test('automatic updates run on an empty online server and defer occupied servers', async (t) => {
  const m = new BedrockManager();
  await oldServer(m);
  m.running = true;
  m.state.autoUpdate = true;
  t.mock.method(m, 'latestRelease', async () => ({ latest: release }));
  const install = t.mock.method(m, 'install', async () => ({ ok: true }));
  m.online.set('Player', {});
  await m.autoUpdateIfNeeded();
  assert.equal(install.mock.callCount(), 0);
  m.online.clear();
  await m.autoUpdateIfNeeded();
  assert.equal(install.mock.callCount(), 1);
  assert.equal(install.mock.calls[0].arguments[1].idleOnly, true);
  await fs.writeFile(
    m._versionPath(),
    JSON.stringify({ version: '1.27.0.22' }),
  );
  await m.autoUpdateIfNeeded();
  assert.equal(install.mock.callCount(), 1);
});
test('scheduler executes update work instead of only logging availability', (t) => {
  const m = new BedrockManager();
  let callback;
  t.mock.method(global, 'setInterval', (fn) => {
    callback = fn;
    return 1;
  });
  const update = t.mock.method(m, 'autoUpdateIfNeeded', async () => {});
  m.startUpdateScheduler();
  callback();
  assert.equal(update.mock.callCount(), 1);
});
test('failed download leaves the running server and world untouched', async (t) => {
  const m = new BedrockManager();
  await oldServer(m);
  await m.start();
  const pid = m.child.pid;
  t.mock.method(m, 'downloadFile', async () => {
    throw new Error('Network interrupted');
  });
  try {
    await assert.rejects(m.install(release), /Network interrupted/);
    assert.equal(m.running, true);
    assert.equal(m.child.pid, pid);
    assert.equal(m.installedVersion(), '1.26.62.1');
    assert.equal(m.installStatus.phase, 'failed');
  } finally {
    await m.shutdown();
  }
});
test('successful installation preserves worlds/settings, creates a backup and restarts', async (t) => {
  const m = new BedrockManager();
  await oldServer(m);
  await m.start();
  const zip = await archive();
  t.mock.method(m, 'downloadFile', async (_, dest) => {
    await fs.copyFile(zip, dest);
  });
  try {
    const before = await fs.readFile(
      path.join(config.serverDir, 'server.properties'),
      'utf8',
    );
    const result = await m.install(release);
    assert.equal(result.ok, true);
    assert.equal(m.running, true);
    assert.equal(m.installedVersion(), release.version);
    assert.equal(
      await fs.readFile(
        path.join(config.serverDir, 'worlds', 'Keep me', 'level.dat'),
        'utf8',
      ),
      'precious world',
    );
    assert.equal(
      await fs.readFile(
        path.join(config.serverDir, 'server.properties'),
        'utf8',
      ),
      before,
    );
    assert.equal((await m.listBackups()).length, 1);
    assert.equal(m.installStatus.phase, 'complete');
  } finally {
    await m.shutdown();
  }
});
test('a player joining during download defers installation without stopping the server', async (t) => {
  const m = new BedrockManager();
  await oldServer(m);
  await m.start();
  const pid = m.child.pid;
  const zip = await archive();
  t.mock.method(m, 'downloadFile', async (_, dest) => {
    await fs.copyFile(zip, dest);
    m.online.set('New player', {});
  });
  try {
    const result = await m.install(release, { idleOnly: true });
    assert.equal(result.deferred, true);
    assert.equal(m.child.pid, pid);
    assert.equal(m.installedVersion(), '1.26.62.1');
  } finally {
    await m.shutdown();
  }
});
test('failed new binary rolls back files and version and restarts the old server', async (t) => {
  const m = new BedrockManager();
  await oldServer(m);
  await m.start();
  const zip = await archive('#!/usr/bin/env node\nprocess.exit(1);');
  t.mock.method(m, 'downloadFile', async (_, dest) => {
    await fs.copyFile(zip, dest);
  });
  try {
    await assert.rejects(m.install(release), /exited during startup/);
    assert.equal(m.running, true);
    assert.equal(m.installedVersion(), '1.26.62.1');
    assert.equal(
      await fs.readFile(
        path.join(config.serverDir, 'worlds', 'Keep me', 'level.dat'),
        'utf8',
      ),
      'precious world',
    );
  } finally {
    await m.shutdown();
  }
});
test('concurrent starts only launch one server process', async () => {
  const m = new BedrockManager();
  await oldServer(m);
  try {
    const results = await Promise.all([m.start(), m.start(), m.start()]);
    assert.ok(results.every((r) => r.ok));
    assert.equal(
      m.logs.filter((l) => l.includes('Starting Bedrock')).length,
      1,
    );
  } finally {
    await m.shutdown();
  }
});
test('routes require auth and CSRF; install/version/auto-update avoid the action route', async (t) => {
  const { app } = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = new Map();
  async function request(route, options = {}) {
    const response = await fetch(base + route, {
      redirect: 'manual',
      ...options,
      headers: {
        Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
        ...options.headers,
      },
    });
    for (const value of response.headers.getSetCookie()) {
      const [key, ...rest] = value.split(';')[0].split('=');
      jar.set(key, rest.join('='));
    }
    return response;
  }
  try {
    assert.equal((await request('/api/stats')).status, 401);
    const login = await request('/login');
    const html = await login.text();
    const csrf = html.match(/name="_csrf" value="([^"]+)"/)[1];
    assert.equal(
      (
        await request('/login', {
          method: 'POST',
          body: new URLSearchParams({ password: config.panelPassword }),
        })
      ).status,
      403,
    );
    const signedIn = await request('/login', {
      method: 'POST',
      body: new URLSearchParams({
        password: config.panelPassword,
        _csrf: csrf,
      }),
    });
    assert.equal(signedIn.status, 302);
    for (const next of [
      '//example.invalid',
      '/\\example.invalid',
      '/\t/example.invalid',
    ]) {
      const response = await request('/login', {
        method: 'POST',
        body: new URLSearchParams({
          password: config.panelPassword,
          _csrf: csrf,
          next,
        }),
      });
      assert.equal(response.headers.get('location'), '/');
    }
    const deepLink = await request('/login', {
      method: 'POST',
      body: new URLSearchParams({
        password: config.panelPassword,
        _csrf: csrf,
        next: '/console',
      }),
    });
    assert.equal(deepLink.headers.get('location'), '/console');

    for (const route of [
      '/',
      '/settings',
      '/console',
      '/worlds',
      '/players',
      '/backups',
      '/files',
    ]) {
      const response = await request(route);
      assert.equal(response.status, 200, route);
      const page = await response.text();
      assert.ok(page.includes('name="_csrf"'), route);
    }
    assert.equal(
      (
        await request('/server/stop', {
          method: 'POST',
          body: new URLSearchParams(),
        })
      ).status,
      403,
    );
    const install = t.mock.method(manager, 'install', async () => ({
      ok: true,
    }));
    t.mock.method(manager, 'latestRelease', async () => ({
      latest: release,
      preview: null,
    }));
    for (const route of ['/server/install', '/server/version']) {
      const response = await request(route, {
        method: 'POST',
        body: new URLSearchParams({ _csrf: csrf, version: release.version }),
      });
      assert.equal(response.headers.get('location'), '/settings');
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(install.mock.callCount(), 2);
    const toggle = t.mock.method(manager, 'setAutoUpdate', () => {});
    await request('/server/auto-update', {
      method: 'POST',
      body: new URLSearchParams({ _csrf: csrf, enabled: 'on' }),
    });
    assert.equal(toggle.mock.callCount(), 1);
    // Background polling must not consume feedback intended for the next page.
    await request('/api/stats');
    const settings = await request('/settings');
    assert.match(await settings.text(), /Automatic updates enabled/);
    assert.equal(
      (
        await request('/server/unknown', {
          method: 'POST',
          body: new URLSearchParams({ _csrf: csrf }),
        })
      ).status,
      404,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('world exports use generated archive names rather than user-controlled process arguments', async () => {
  const m = new BedrockManager();
  const world = path.join(config.serverDir, 'worlds', '--example');
  await fs.mkdir(world, { recursive: true });
  await fs.writeFile(path.join(world, 'level.dat'), 'world data');
  const archive = await m.createWorldZip('--example');
  assert.match(path.basename(archive), /^world-export-[a-f0-9-]+\.zip$/);
  const extracted = path.join(config.uploadDir, 'export-check');
  await unzipTo(archive, extracted);
  assert.equal(
    await fs.readFile(path.join(extracted, 'level.dat'), 'utf8'),
    'world data',
  );
});

test('farm bot gates account access, prevents duplicate joins and leaves on server exit', async (t) => {
  const FarmBot = require('../src/farm-bot');
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');
  const m = new BedrockManager();
  await oldServer(m);
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.kill = () => child.emit('close', null);
  const launch = t.mock.fn(() => child);
  const bot = new FarmBot(m, launch);
  bot.binary = m.binaryPath();
  assert.match(await bot.join(30), /setup/);
  await fs.writeFile(bot.token, 'private-test-token');
  assert.match(await bot.join(30), /Start Bedrock/);
  m.running = true;
  assert.match(await bot.join(0), /length/);
  await Promise.all([bot.join(30), bot.join(30)]);
  assert.equal(launch.mock.callCount(), 1);
  assert.equal(
    launch.mock.calls[0].arguments[2].env.MC_PANEL_PASSWORD,
    undefined,
  );
  assert.equal(
    JSON.stringify(bot.status()).includes('private-test-token'),
    false,
  );
  child.stdout.write('joined\n');
  assert.equal(bot.status().message, 'In world');
  assert.ok(Date.parse(bot.status().until) > Date.now());
  m.emit('exit');
  assert.equal(bot.status().active, false);
  assert.equal(bot.status().until, null);
  child.stdout.end();
});

test('farm bot ends a timed session and never treats a failed sign-in as a join', async (t) => {
  const FarmBot = require('../src/farm-bot');
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');
  const m = new BedrockManager();
  await oldServer(m);
  m.running = true;
  let child;
  const bot = new FarmBot(m, () => {
    child = new EventEmitter();
    child.stdout = new PassThrough();
    child.kill = () => child.emit('close', null);
    return child;
  });
  bot.binary = m.binaryPath();
  await fs.writeFile(bot.token, 'fixture');
  await bot.join(60);
  child.emit('close', 2);
  assert.match(bot.status().message, /Sign in/);
  child.stdout.end();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await bot.join(30);
  child.stdout.write('joined\n');
  t.mock.timers.tick(1800000);
  assert.equal(bot.status().message, 'Session finished.');
  assert.equal(bot.status().active, false);
  child.stdout.end();
});
