const fs = require('fs/promises');
const { run } = require('./util');

const ENDPOINTS = [
  'https://net-secondary.web.minecraft-services.net/api/v1.0/download/links',
  'https://net.web.minecraft-services.net/api/v1.0/download/links',
];
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function parseRelease(url) {
  const parsed = new URL(url);
  const match = parsed.pathname.match(
    /^\/bedrockdedicatedserver\/bin-linux(?:-preview)?\/bedrock-server-(\d+(?:\.\d+){2,3})\.zip$/,
  );
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'www.minecraft.net' ||
    parsed.port ||
    parsed.username ||
    parsed.password ||
    !match
  ) {
    throw new Error('Expected an official Minecraft Linux server download URL');
  }
  return { version: match[1], url: parsed.href };
}

function compareVersions(a, b) {
  const left = String(a).split('.').map(Number);
  const right = String(b).split('.').map(Number);
  if ([...left, ...right].some((value) => !Number.isFinite(value))) return 0;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const delta = (left[i] || 0) - (right[i] || 0);
    if (delta) return Math.sign(delta);
  }
  return 0;
}

async function discover(fetchImpl = fetch) {
  const errors = [];
  for (const endpoint of ENDPOINTS) {
    try {
      const response = await fetchImpl(endpoint, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const links = data?.result?.links;
      if (!Array.isArray(links))
        throw new Error('Invalid download API response');
      const pick = (type) => {
        const item = links.find((link) => link.downloadType === type);
        return item ? parseRelease(item.downloadUrl) : null;
      };
      const latest = pick('serverBedrockLinux');
      if (!latest || new URL(latest.url).pathname.includes('-preview/'))
        throw new Error('Stable Linux download is missing');
      let preview = null;
      try {
        preview = pick('serverBedrockPreviewLinux');
      } catch {
        /* A bad preview must not block stable updates. */
      }
      return { latest, preview, fetchedAt: Date.now() };
    } catch (error) {
      errors.push(error.message);
    }
  }
  throw new Error(
    `Cannot check official releases: ${errors.join('; ')}. Try again shortly.`,
  );
}

async function download(url, destination, signal) {
  parseRelease(url);
  // curl handles the official CDN reliably and streams to disk on small VPSes.
  await run(
    'curl',
    [
      '--fail',
      '--silent',
      '--show-error',
      '--location',
      '--max-redirs',
      '3',
      '--proto',
      '=https',
      '--proto-redir',
      '=https',
      '--connect-timeout',
      '15',
      '--max-time',
      '600',
      '--retry',
      '2',
      '--retry-delay',
      '2',
      '--retry-max-time',
      '620',
      '--user-agent',
      USER_AGENT,
      '--output',
      destination,
      url,
    ],
    { timeout: 660000, signal },
  );
  const stat = await fs.stat(destination);
  if (stat.size < 10 * 1024 * 1024)
    throw new Error('Downloaded archive is unexpectedly small');
  await run('unzip', ['-tq', destination], { timeout: 120000 });
  return stat.size;
}

module.exports = { discover, download, parseRelease, compareVersions };
