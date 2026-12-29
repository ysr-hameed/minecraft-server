'use strict';
document.documentElement.classList.add('js');
const menu = document.getElementById('menu-toggle');
menu?.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  menu.setAttribute('aria-expanded', String(open));
  document.getElementById('main-nav').classList.toggle('is-open', open);
  menu.querySelector('span').textContent = open ? 'Close' : 'Menu';
});
document.addEventListener('keydown', (event) => {
  if (
    event.key === 'Escape' &&
    menu?.getAttribute('aria-expanded') === 'true'
  ) {
    menu.click();
    menu.focus();
  }
});
document.querySelectorAll('form').forEach((form) => {
  form.addEventListener('submit', (event) => {
    if (form.dataset.confirm && !window.confirm(form.dataset.confirm)) {
      event.preventDefault();
      return;
    }
    if (form.dataset.submitting) {
      event.preventDefault();
      return;
    }
    form.dataset.submitting = 'true';
    form.setAttribute('aria-busy', 'true');
    const button = event.submitter;
    if (button) {
      button.dataset.originalLabel = button.textContent;
      button.textContent = 'Working…';
    }
  });
});
window.addEventListener('pageshow', () => {
  document.querySelectorAll('form[data-submitting]').forEach((form) => {
    delete form.dataset.submitting;
    form.removeAttribute('aria-busy');
    form.querySelectorAll('[data-original-label]').forEach((button) => {
      button.textContent = button.dataset.originalLabel;
    });
  });
});
document.querySelectorAll('[data-copy]').forEach((button) => {
  button.addEventListener('click', async () => {
    const input = document.getElementById(button.dataset.copy);
    try {
      if (navigator.clipboard && window.isSecureContext)
        await navigator.clipboard.writeText(input.value);
      else {
        input.select();
        if (!document.execCommand('copy'))
          throw new Error('Select and copy the address');
      }
      button.querySelector('span').textContent = 'Copied';
    } catch {
      input.focus();
      input.select();
      button.querySelector('span').textContent = 'Select & copy';
    }
    setTimeout(() => {
      button.querySelector('span').textContent = 'Copy address';
    }, 2200);
  });
});

const connection = document.getElementById('connection-state');
const log = document.getElementById('console-log');
let paused = false;
let logs = log?.textContent.split('\n') || [];
let busy = false;
let lastStats = 0;
function paintLogs() {
  if (!log) return;
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const search = document.getElementById('log-filter').value.toLowerCase();
  log.textContent =
    logs.filter((line) => line.toLowerCase().includes(search)).join('\n') ||
    'No matching log lines.';
  if (nearBottom) log.scrollTop = log.scrollHeight;
}
document.getElementById('log-filter')?.addEventListener('input', paintLogs);
document.getElementById('pause-logs')?.addEventListener('click', (event) => {
  paused = !paused;
  event.currentTarget.textContent = paused ? 'Resume logs' : 'Pause logs';
  event.currentTarget.setAttribute('aria-pressed', String(paused));
  if (!paused) void refresh();
});
document.getElementById('download-logs')?.addEventListener('click', () => {
  const url = URL.createObjectURL(
    new Blob([logs.join('\n')], { type: 'text/plain' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bedrock-console.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
document.querySelectorAll('[data-cmd]').forEach((button) =>
  button.addEventListener('click', () => {
    const input = document.getElementById('command-input');
    input.value = button.dataset.cmd;
    input.focus();
  }),
);
async function getJson(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401) {
    window.location.assign('/login');
    throw new Error('Session expired');
  }
  if (!response.ok) throw new Error('Connection lost');
  return response.json();
}
function paintAutomation(updates, recovery) {
  document.querySelectorAll('[data-update]').forEach((node) => {
    const key = node.dataset.update;
    const value = updates?.[key];
    if (key === 'enabled') node.textContent = value ? 'Enabled' : 'Paused';
    else if (key.endsWith('At')) {
      node.textContent = value
        ? new Date(value).toLocaleString()
        : key === 'nextCheckAt'
          ? 'Not scheduled'
          : 'Not checked yet';
    } else node.textContent = value || 'Not checked yet';
  });
  document.querySelectorAll('[data-update-error]').forEach((node) => {
    node.hidden = !updates?.error;
    node.textContent = updates?.error
      ? `Check failed: ${updates.error}. Retrying on the next scheduled check.`
      : '';
  });
  document.querySelectorAll('[data-recovery-message]').forEach((node) => {
    node.textContent = recovery?.message || '';
  });
}
async function refresh() {
  if (!connection || document.hidden || busy) return;
  busy = true;
  try {
    if (Date.now() - lastStats >= 4500) {
      const data = await getJson('/api/stats');
      paintAutomation(data.updates, data.recovery);
      const farm = document.querySelector('[data-farm-status]');
      if (farm && data.farmBot) {
        const bot = data.farmBot;
        farm.textContent = bot.message;
        document.querySelector('[data-farm-until]').textContent = bot.until
          ? 'Leaves at ' + new Date(bot.until).toLocaleString()
          : '';
        document.querySelector('[data-farm-join]').disabled =
          bot.active ||
          !bot.linked ||
          !bot.installed ||
          data.state !== 'Online';
        document.querySelector('[data-farm-leave]').disabled = !bot.active;
      }
      lastStats = Date.now();
      connection.textContent = `${data.state} · connected`;
      const dot = document.getElementById('nav-status');
      dot.classList.toggle('online', data.running);
      dot.classList.toggle('offline', !data.running);
      document.querySelectorAll('[data-stat]').forEach((node) => {
        if (data[node.dataset.stat] != null)
          node.textContent = data[node.dataset.stat];
      });
      document.querySelectorAll('[data-meter]').forEach((node) => {
        node.value = data[node.dataset.meter] || 0;
      });
      document.querySelectorAll('[data-action]').forEach((node) => {
        node.disabled =
          data.installing ||
          ['Starting', 'Stopping'].includes(data.state) ||
          (node.dataset.action === 'start'
            ? data.running
            : node.dataset.action === 'stop'
              ? !data.running && !data.recovery?.nextAttemptAt
              : false);
      });
      document.querySelectorAll('[data-server-badge]').forEach((node) => {
        node.classList.toggle('badge-green', data.running);
        node.classList.toggle('badge-red', !data.running);
      });
      const players = document.getElementById('players-summary');
      if (players)
        players.textContent =
          data.players_online.join(', ') || 'The world is quiet right now.';
      const progress = document.getElementById('install-progress');
      progress.hidden = !data.install || data.install.phase === 'idle';
      if (!progress.hidden) {
        document.getElementById('install-phase').textContent =
          data.install.phase.replaceAll('-', ' ');
        document.getElementById('install-message').textContent =
          data.install.message;
        progress.classList.toggle(
          'notice-error',
          data.install.phase === 'failed',
        );
      }
    }
    if (log && !paused) {
      const data = await getJson('/api/logs');
      logs = data.logs;
      paintLogs();
      document.getElementById('console-status-text').textContent = data.running
        ? 'ONLINE'
        : 'OFFLINE';
      const badge = document.getElementById('console-status');
      badge.classList.toggle('badge-green', data.running);
      badge.classList.toggle('badge-red', !data.running);
      document.getElementById('console-players').textContent =
        data.player_count;
      document.getElementById('console-uptime').textContent = data.uptime
        ? `${Math.floor(data.uptime / 60)}m`
        : '—';
      const chips = document.getElementById('online-chips');
      chips.replaceChildren();
      for (const name of data.players) {
        const chip = document.createElement('span');
        chip.className = 'chip';
        chip.textContent = name;
        chips.append(chip);
      }
      if (!data.players.length) chips.textContent = 'No players connected.';
    }
  } catch {
    connection.textContent = 'Connection lost · retrying';
  } finally {
    busy = false;
  }
}
if (connection) {
  void refresh();
  setInterval(refresh, log ? 2000 : 5000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      lastStats = 0;
      void refresh();
    }
  });
}
if (log) log.scrollTop = log.scrollHeight;
