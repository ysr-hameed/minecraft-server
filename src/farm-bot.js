const os = require('node:os');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

const durations = [30, 60, 120, 240, 480];
class FarmBot {
  constructor(manager, launch = spawn) {
    this.manager = manager;
    this.launch = launch;
    this.binary = path.join(config.root, 'bin', 'farmbot');
    this.token = path.join(config.runtimeDir, 'farm-account.json');
    this.message = 'Offline';
    manager.on('exit', () => this.leave());
  }
  status() {
    const installed = fs.existsSync(this.binary);
    const linked = fs.existsSync(this.token);
    return {
      installed,
      linked,
      active: Boolean(this.child),
      message: !installed
        ? 'Bot helper unavailable'
        : !linked
          ? 'Account setup required'
          : this.message,
      until: this.until || null,
      durations,
    };
  }
  async join(minutes) {
    if (!durations.includes(minutes)) return 'Choose a listed session length.';
    const { linked, installed } = this.status();
    if (!linked || !installed) return 'Complete the account setup first.';
    const props = await this.manager.getProperties();
    if (this.child) return 'A farm session is already active.';
    if (
      !this.manager.running ||
      this.manager.stopping ||
      this.manager.shuttingDown ||
      this.manager.installPromise ||
      this.manager.backupPromise
    )
      return 'Start Bedrock and wait for maintenance to finish.';
    if (props.transport !== 'nethernet' || props['online-mode'] !== 'true')
      return 'The farm bot requires authenticated NetherNet.';
    const port = Number(props['server-port']);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      return 'Check the server port.';
    const child = this.launch(this.binary, [String(port), this.token], {
      stdio: ['ignore', 'pipe', 'ignore'],
      env: {
        PATH: process.env.PATH,
        HOME: os.homedir(),
        GOMEMLIMIT: '70MiB',
        GOMAXPROCS: '1',
      },
    });
    this.child = child;
    this.message = 'Connecting…';
    this.until = null;
    const lines = createInterface({ input: child.stdout });
    this.timer = setTimeout(() => this.leave('Connection timed out.'), 130000);
    lines.on('line', (line) => {
      if (
        line !== 'joined' ||
        this.child !== child ||
        this.until ||
        this.leaving
      )
        return;
      clearTimeout(this.timer);
      this.message = 'In world';
      this.until = new Date(Date.now() + minutes * 60000).toISOString();
      this.timer = setTimeout(
        () => this.leave('Session finished.'),
        minutes * 60000,
      );
    });
    child.once('error', () => {
      this.leaving = 'Unable to start the bot helper.';
    });
    child.once('close', (code) => {
      if (this.child !== child) return;
      clearTimeout(this.timer);
      this.child = null;
      this.until = null;
      this.message =
        this.leaving ||
        {
          2: 'Sign in again from the VPS.',
          3: 'Could not connect. Check account access and version compatibility.',
          4: 'World entry failed.',
          5: 'Bedrock protocol changed. Update the farm helper.',
        }[code] ||
        'Disconnected';
      this.leaving = null;
    });
    return null;
  }
  leave(reason = 'Offline') {
    if (!this.child) return;
    clearTimeout(this.timer);
    this.leaving = reason;
    this.message = 'Leaving…';
    this.child.kill();
  }
}
module.exports = FarmBot;
