'use strict';

// Support ticket inbox (bot owner + roles the owner granted). Uses the same Discord login as the dashboard.

const app = document.getElementById('app');
let csrfToken = null;
let currentFilter = 'open';

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3000);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function load() {
  try {
    const me = await api('/api/me');
    csrfToken = me.csrfToken;
    document.getElementById('user-area').textContent = `Logged in as ${me.user.username}`;
  } catch (err) {
    if (err.status === 401) {
      app.innerHTML = `<div class="hero">
        <h1>🎫 Support tickets</h1>
        <p>Log in with Discord to view support tickets. Only the bot owner
        (the <code>BOT_OWNER_ID</code> in <code>.env</code>) and members holding a
        role the owner granted in the dashboard can see them.</p>
        <a class="btn" href="/auth/login">Log in with Discord</a>
      </div>`;
      return;
    }
    app.innerHTML = `<div class="hero"><h1>Something went wrong</h1><p>${esc(err.message)}</p></div>`;
    return;
  }
  await renderTickets();
}

async function renderTickets() {
  let data;
  try {
    const query = currentFilter === 'all' ? '' : `?status=${currentFilter}`;
    data = await api(`/api/support/tickets${query}`);
  } catch (err) {
    app.innerHTML = `<div class="hero"><h1>🎫 Support tickets</h1><p>${esc(err.message)}</p>
      <p><a href="/dashboard">← Back to dashboard</a></p></div>`;
    return;
  }

  const filterBtn = (value, label) =>
    `<button class="btn small ${currentFilter === value ? '' : 'secondary'}"
       onclick="setFilter('${value}')">${label}</button>`;

  app.innerHTML = `
    <h1>🎫 Support tickets</h1>
    <p style="color:var(--muted)">${data.openCount} open ticket(s).
    ${data.ownerConfigured ? '' : '<strong style="color:#f0b232">⚠️ BOT_OWNER_ID is not set in .env — ' +
      'any server admin the bot serves (plus any roles granted ticket access) can see these tickets. Set BOT_OWNER_ID to your Discord user ID and restart.</strong>'}</p>
    <div class="filters">
      ${filterBtn('open', 'Open')}
      ${filterBtn('closed', 'Closed')}
      ${filterBtn('all', 'All')}
    </div>
    ${data.tickets.length ? data.tickets.map(ticketCard).join('')
      : '<p style="color:var(--muted)">No tickets here. 🎉</p>'}
  `;
}

function ticketCard(t) {
  const when = new Date(t.created_at).toLocaleString();
  return `<article class="ticket-card ${t.status}">
    <div class="ticket-head">
      <strong>#${t.id} — ${esc(t.subject)}</strong>
      <span class="badge ${t.status}">${esc(t.status)}</span>
    </div>
    <div class="ticket-meta">
      ${esc(t.category)} · from <strong>${esc(t.name)}</strong>
      ${t.email ? `· <a href="mailto:${esc(t.email)}">${esc(t.email)}</a>` : '· no email given'}
      · ${esc(when)}
    </div>
    <p class="ticket-msg">${esc(t.message)}</p>
    <div class="ticket-actions">
      ${t.status === 'open'
        ? `<button class="btn small" onclick="setStatus(${t.id}, 'closed')">Mark closed</button>`
        : `<button class="btn small secondary" onclick="setStatus(${t.id}, 'open')">Reopen</button>`}
      <button class="btn small danger" onclick="deleteTicket(${t.id})">Delete</button>
    </div>
  </article>`;
}

window.setFilter = function setFilter(value) {
  currentFilter = value;
  renderTickets();
};

window.setStatus = async function setStatus(id, status) {
  try {
    await api(`/api/support/tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    toast(`Ticket #${id} marked ${status}.`);
    await renderTickets();
  } catch (err) {
    toast(err.message);
  }
};

window.deleteTicket = async function deleteTicket(id) {
  if (!window.confirm(`Delete ticket #${id} permanently?`)) return;
  try {
    await api(`/api/support/tickets/${id}`, { method: 'DELETE' });
    toast(`Ticket #${id} deleted.`);
    await renderTickets();
  } catch (err) {
    toast(err.message);
  }
};

load();
