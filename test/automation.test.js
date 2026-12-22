const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setImmediate: settle } = require('node:timers/promises');
const CrashRecovery = require('../src/recovery');
const ConsoleLog = require('../src/console-log');

test('crash recovery backs off, stops at its limit, and resets after stable uptime', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let restarts = 0;
  const recovery = new CrashRecovery({
    enabled: true,
    delayMs: 1000,
    maxAttempts: 2,
    canRestart: () => true,
    restart: async () => {
      restarts++;
      return { ok: false };
    },
  });
  recovery.schedule();
  t.mock.timers.tick(999);
  assert.equal(restarts, 0);
  t.mock.timers.tick(1);
  await settle();
  assert.equal(restarts, 1);
  assert.equal(new Date(recovery.nextAttemptAt).getTime(), 3000);
  t.mock.timers.tick(2000);
  await settle();
  assert.equal(restarts, 2);
  assert.equal(recovery.nextAttemptAt, null);
  assert.match(recovery.message, /Retry limit/);
  t.mock.timers.tick(300000);
  assert.equal(restarts, 2);
  recovery.schedule(true);
  assert.equal(recovery.attempts, 0);
  assert.ok(recovery.nextAttemptAt);
  recovery.cancel();
});

test('recovery waits for maintenance and cancellation prevents a pending restart', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  let available = false;
  let restarts = 0;
  const recovery = new CrashRecovery({
    enabled: true,
    delayMs: 1000,
    maxAttempts: 2,
    canRestart: () => available,
    restart: async () => {
      restarts++;
      return { ok: true };
    },
  });
  recovery.schedule();
  t.mock.timers.tick(1000);
  await settle();
  assert.equal(recovery.attempts, 0);
  available = true;
  recovery.cancel();
  t.mock.timers.tick(2000);
  await settle();
  assert.equal(restarts, 0);
  recovery.schedule();
  t.mock.timers.tick(1000);
  await settle();
  assert.equal(restarts, 1);
  assert.match(recovery.message, /recovered/);
  recovery.cancel(true);
  assert.equal(recovery.attempts, 0);
});

test('console rotation preserves ordered recent output with bounded files and queue', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'panel-logs-'));
  const file = path.join(dir, 'console.log');
  const log = new ConsoleLog(file, { maxBytes: 24, archives: 2 });
  try {
    for (let i = 0; i < 20; i++)
      log.write(`line-${String(i).padStart(2, '0')}`);
    await log.end();
    const files = await fs.readdir(dir);
    assert.deepEqual(files.sort(), [
      'console.log',
      'console.log.1',
      'console.log.2',
    ]);
    for (const name of files)
      assert.ok((await fs.stat(path.join(dir, name))).size <= 24);
    const combined = (
      await Promise.all(
        ['.2', '.1', ''].map((suffix) => fs.readFile(file + suffix, 'utf8')),
      )
    ).join('');
    assert.equal(
      combined,
      Array.from({ length: 8 }, (_, i) => `line-${i + 12}\n`).join(''),
    );
    log.write('ignored after close');
    assert.equal(log.pendingBytes, 0);
    const flooded = new ConsoleLog(path.join(dir, 'flood.log'), {
      maxBytes: 65536,
      archives: 1,
    });
    for (let i = 0; i < 1000; i++) flooded.write('x'.repeat(20000));
    assert.ok(flooded.pendingBytes <= 1024 * 1024);
    assert.ok(flooded.dropped > 0);
    await flooded.end();
    assert.ok((await fs.stat(path.join(dir, 'flood.log'))).size <= 65536);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('oversized legacy logs retain their tail and disk errors do not reject writes', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'panel-logs-'));
  const file = path.join(dir, 'console.log');
  try {
    await fs.writeFile(file, 'x'.repeat(100) + 'latest\n');
    const log = new ConsoleLog(file, { maxBytes: 16, archives: 1 });
    log.write('next');
    await log.end();
    assert.equal((await fs.stat(file + '.1')).size, 16);
    assert.ok((await fs.readFile(file + '.1', 'utf8')).endsWith('latest\n'));
    assert.equal(await fs.readFile(file, 'utf8'), 'next\n');
    const broken = new ConsoleLog(path.join(dir, 'missing', 'console.log'), {
      maxBytes: 16,
      archives: 1,
    });
    broken.write('test');
    await broken.end();
    assert.ok(broken.dropped > 0);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
