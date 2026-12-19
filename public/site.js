'use strict';

// Public website logic: live stats, bot name/avatar, invite button, ticket form.

function fmt(n) {
  return Number(n || 0).toLocaleString('en-US');
}

async function loadStats() {
  try {
    const res = await fetch('/api/stats');
    if (!res.ok) throw new Error('stats unavailable');
    const s = await res.json();

    if (s.botName) {
      document.querySelectorAll('[data-bot-name]').forEach((el) => { el.textContent = s.botName; });
      document.title = `${s.botName} — Free Discord Bot with Leveling, AutoMod & Stream Alerts`;
    }
    if (s.avatarUrl) {
      const hero = document.getElementById('hero-avatar');
      const nav = document.getElementById('nav-avatar');
      hero.src = s.avatarUrl;
      nav.src = s.avatarUrl;
      hero.classList.remove('hidden');
      nav.classList.remove('hidden');
      document.getElementById('hero-emoji').classList.add('hidden');
      document.getElementById('nav-emoji').classList.add('hidden');
    }

    document.getElementById('stat-servers').textContent = fmt(s.servers);
    document.getElementById('stat-users').textContent = fmt(s.users);
    document.getElementById('stat-commands').textContent = fmt(s.commandsRun);
    const status = document.getElementById('stat-status');
    status.textContent = s.online ? '🟢 Online' : '🔴 Offline';
    status.className = `stat-number ${s.online ? 'online' : 'offline'}`;
    document.getElementById('stats-note').classList.toggle('hidden', s.online && s.servers > 0);

    // Invite buttons: real link when configured, setup-needed state otherwise.
    const note = document.getElementById('invite-note');
    document.querySelectorAll('[data-invite]').forEach((btn) => {
      if (s.inviteUrl) {
        btn.href = s.inviteUrl;
        btn.target = '_blank';
        btn.rel = 'noopener';
        btn.classList.remove('disabled');
        btn.removeAttribute('aria-disabled');
      } else {
        btn.href = '#setup';
        btn.removeAttribute('target');
        btn.classList.add('disabled');
        btn.setAttribute('aria-disabled', 'true');
        btn.title = 'Invite link not set up yet — the bot owner needs to finish setup.';
      }
    });
    note.classList.toggle('hidden', Boolean(s.inviteUrl));
  } catch {
    const status = document.getElementById('stat-status');
    if (status) status.textContent = '–';
  }
}

loadStats();
setInterval(loadStats, 60 * 1000); // refresh stats every minute, no reload

// ---------- Support ticket form ----------
const form = document.getElementById('ticket-form');
if (form) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const result = document.getElementById('ticket-result');
    const submit = document.getElementById('ticket-submit');
    const data = Object.fromEntries(new FormData(form).entries());

    result.className = 'ticket-result hidden';
    submit.disabled = true;
    submit.textContent = 'Sending…';
    try {
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || 'Something went wrong. Please try again.');
      form.reset();
      result.textContent = payload.ticketId
        ? `✅ Ticket #${payload.ticketId} received! Thanks — we'll take a look. Keep that number handy if you follow up.`
        : '✅ Ticket received! Thanks — we\'ll take a look.';
      result.className = 'ticket-result success';
    } catch (err) {
      result.textContent = `⚠️ ${err.message}`;
      result.className = 'ticket-result error';
    } finally {
      submit.disabled = false;
      submit.textContent = 'Send ticket';
    }
  });
}
