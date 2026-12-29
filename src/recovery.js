// Bounded retries for unexpected process exits. Intentional stops cancel the timer.
class CrashRecovery {
  constructor({ enabled, delayMs, maxAttempts, restart, canRestart }) {
    Object.assign(this, { enabled, delayMs, maxAttempts, restart, canRestart });
    this.attempts = 0;
    this.generation = 0;
    this.timer = null;
    this.nextAttemptAt = null;
    this.message = enabled
      ? 'Ready if the server exits unexpectedly'
      : 'Disabled';
  }

  status() {
    return {
      enabled: this.enabled,
      attempts: this.attempts,
      maxAttempts: this.maxAttempts,
      nextAttemptAt: this.nextAttemptAt,
      message: this.message,
    };
  }

  cancel(reset = false) {
    clearTimeout(this.timer);
    this.timer = null;
    this.nextAttemptAt = null;
    this.generation++;
    if (reset) this.attempts = 0;
    this.message = this.enabled
      ? 'Ready if the server exits unexpectedly'
      : 'Disabled';
  }

  schedule(stable = false) {
    if (!this.enabled || this.timer) return;
    if (stable) this.attempts = 0;
    if (this.attempts >= this.maxAttempts) {
      this.message =
        'Retry limit reached. Check the console, then press Start.';
      return;
    }
    const delay = Math.min(this.delayMs * 2 ** this.attempts, 300000);
    const generation = this.generation;
    this.nextAttemptAt = new Date(Date.now() + delay).toISOString();
    this.message = `Restart scheduled · attempt ${this.attempts + 1} of ${this.maxAttempts}`;
    this.timer = setTimeout(() => {
      void this.run(generation);
    }, delay);
    this.timer.unref?.();
  }

  async run(generation) {
    if (generation !== this.generation) return;
    this.timer = null;
    this.nextAttemptAt = null;
    if (!this.canRestart()) {
      this.schedule();
      return;
    }
    this.attempts++;
    this.message = `Restarting · attempt ${this.attempts} of ${this.maxAttempts}`;
    try {
      const result = await this.restart();
      if (generation !== this.generation) return;
      if (result.ok)
        this.message = 'Server recovered. Monitoring for another exit.';
      else this.schedule();
    } catch {
      if (generation === this.generation) this.schedule();
    }
  }
}

module.exports = CrashRecovery;
