const fs = require('node:fs/promises');

// One asynchronous writer, bounded pending data, and a fixed number of archives.
class ConsoleLog {
  constructor(file, { maxBytes, archives }) {
    Object.assign(this, { file, maxBytes, archives });
    this.queue = [];
    this.pendingBytes = 0;
    this.dropped = 0;
    this.closed = false;
    this.flushing = null;
  }

  write(line) {
    if (this.closed) return;
    const bytes = Buffer.from(`${String(line).slice(0, 16000)}\n`);
    if (this.pendingBytes + bytes.length > 1024 * 1024) {
      this.dropped++;
      return;
    }
    // A single huge entry must not exceed the configured file limit.
    const entry = bytes.subarray(0, this.maxBytes);
    this.queue.push(entry);
    this.pendingBytes += entry.length;
    if (!this.flushing) this.flushing = this.flush();
  }

  async rotate() {
    await fs.rm(`${this.file}.${this.archives}`, { force: true });
    for (let index = this.archives - 1; index >= 0; index--) {
      const source = index ? `${this.file}.${index}` : this.file;
      try {
        await fs.rename(source, `${this.file}.${index + 1}`);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }

  async flush() {
    let handle;
    try {
      let size = await fs
        .stat(this.file)
        .then((stat) => stat.size)
        .catch((error) => {
          if (error.code === 'ENOENT') return 0;
          throw error;
        });
      // Older versions could leave an unbounded file; retain only its tail.
      if (size > this.maxBytes) {
        handle = await fs.open(this.file, 'r+');
        const tail = Buffer.alloc(this.maxBytes);
        const { bytesRead } = await handle.read(
          tail,
          0,
          tail.length,
          size - tail.length,
        );
        await handle.write(tail, 0, bytesRead, 0);
        await handle.truncate(bytesRead);
        await handle.close();
        handle = null;
        size = bytesRead;
      }
      while (this.queue.length) {
        const entry = this.queue.shift();
        this.pendingBytes -= entry.length;
        if (size + entry.length > this.maxBytes) {
          await handle?.close();
          handle = null;
          await this.rotate();
          size = 0;
        }
        handle ||= await fs.open(this.file, 'a', 0o600);
        await handle.writeFile(entry);
        size += entry.length;
      }
    } catch {
      // A full or unavailable disk must not crash the Minecraft process manager.
      this.dropped += this.queue.length + 1;
      this.queue = [];
      this.pendingBytes = 0;
    } finally {
      await handle?.close().catch(() => {});
      this.flushing = null;
      if (this.queue.length) this.flushing = this.flush();
    }
  }

  async end() {
    this.closed = true;
    while (this.flushing) await this.flushing;
  }
}

module.exports = ConsoleLog;
