'use strict';
/* GeekBot dashboard — plain JS, no build step. */

const app = document.getElementById('app');
let csrfToken = '';
let me = null;
let guildData = null; // { guild, settings, channels, roles, customCommands, panels, leaderboard }

// ---------- Helpers ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function toast(message, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 3500);
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// ---------- Settings schema (drives the forms) ----------
const SECTIONS = [
  {
    id: 'leveling', icon: '🏆', title: 'Leveling / XP',
    desc: 'Members earn XP for chatting and level up. Commands: /rank, /leaderboard.',
    fields: [
      { key: 'xpMin', label: 'Minimum XP per message', type: 'number' },
      { key: 'xpMax', label: 'Maximum XP per message', type: 'number' },
      { key: 'cooldownSec', label: 'Cooldown between XP gains (seconds)', type: 'number' },
      { key: 'announceChannelId', label: 'Level-up announcement channel (blank = same channel)', type: 'channel', allowBlank: true },
      { key: 'announceMessage', label: 'Level-up message', type: 'text', hint: 'Placeholders: {user} {username} {level} {server}' },
      { key: 'ignoredChannels', label: 'Ignored channels (no XP)', type: 'channels' },
      { key: 'ignoredRoles', label: 'Ignored roles (no XP)', type: 'roles' },
      { key: 'roleRewards', label: 'Role rewards — give a role when a member reaches a level', type: 'rewards' },
    ],
  },
  {
    id: 'welcome', icon: '👋', title: 'Welcome messages',
    desc: 'Greet new members when they join.',
    fields: [
      { key: 'channelId', label: 'Welcome channel', type: 'channel', allowBlank: true },
      { key: 'message', label: 'Welcome message', type: 'textarea', hint: 'Placeholders: {user} {username} {server} {membercount}' },
      { key: 'dmEnabled', label: 'Also send a DM to new members', type: 'toggle' },
      { key: 'dmMessage', label: 'DM message', type: 'textarea', hint: 'Placeholders: {user} {username} {server} {membercount}' },
      { key: 'autoRoleId', label: 'Auto-role on join (optional)', type: 'role', allowBlank: true },
    ],
  },
  {
    id: 'goodbye', icon: '🚪', title: 'Goodbye messages',
    desc: 'Post a message when a member leaves.',
    fields: [
      { key: 'channelId', label: 'Goodbye channel', type: 'channel', allowBlank: true },
      { key: 'message', label: 'Goodbye message', type: 'textarea', hint: 'Placeholders: {user} {username} {server} {membercount}' },
    ],
  },
  {
    id: 'automod', icon: '🤖', title: 'AutoMod',
    desc: 'Automatically removes bad words, invite links, spam, excessive caps and mass mentions. Members with Manage Messages are exempt.',
    fields: [
      { key: 'badWords', label: 'Blocked words (one per line)', type: 'list' },
      { key: 'blockInvites', label: 'Block Discord invite links', type: 'toggle' },
      { key: 'blockLinks', label: 'Block all links', type: 'toggle' },
      { key: 'spamEnabled', label: 'Spam detection', type: 'toggle' },
      { key: 'spamCount', label: 'Spam: max messages…', type: 'number' },
      { key: 'spamWindowSec', label: '…within this many seconds', type: 'number' },
      { key: 'capsEnabled', label: 'Excessive caps detection', type: 'toggle' },
      { key: 'capsPercent', label: 'Caps threshold (% of letters)', type: 'number' },
      { key: 'massMentions', label: 'Max @mentions per message (0 = off)', type: 'number' },
      { key: 'action', label: 'Action on violation', type: 'select', options: [['delete', 'Delete message'], ['warn', 'Delete + warn'], ['timeout', 'Delete + timeout']] },
      { key: 'timeoutMinutes', label: 'Timeout length (minutes, if action = timeout)', type: 'number' },
      { key: 'ignoredChannels', label: 'Ignored channels', type: 'channels' },
      { key: 'ignoredRoles', label: 'Ignored roles', type: 'roles' },
    ],
  },
  {
    id: 'moderation', icon: '🛡️', title: 'Moderation commands',
    desc: 'Commands: /kick /ban /unban /timeout /warn /warnings /clearwarnings /clear /slowmode.',
    fields: [
      { key: 'modLogChannelId', label: 'Mod-log channel (where actions are recorded)', type: 'channel', allowBlank: true },
    ],
  },
  {
    id: 'reactionRoles', icon: '🎭', title: 'Reaction roles',
    desc: 'Panels are created in the Reaction Role Panels section below. Members react to get a role.',
    fields: [],
  },
  {
    id: 'customCommands', icon: '💬', title: 'Custom commands',
    desc: 'Create your own commands in the Custom Commands section below.',
    fields: [
      { key: 'prefix', label: 'Command prefix', type: 'text', hint: 'Example: with prefix ! a command called "rules" is used as !rules' },
    ],
  },
  {
    id: 'notifications', icon: '🔔', title: 'Stream & upload notifications',
    desc: 'Announce Twitch streams, YouTube uploads and TikTok Lives. YouTube needs no keys. Twitch needs free API keys in .env (see README). TikTok is unofficial/best-effort and may occasionally break if TikTok changes things.',
    fields: [
      { key: 'announceChannelId', label: 'Announcement channel', type: 'channel', allowBlank: true },
      { key: 'twitchChannels', label: 'Twitch channels to watch (one username per line)', type: 'list' },
      { key: 'twitchMessage', label: 'Twitch live message', type: 'textarea', hint: 'Placeholders: {channel} {title} {game} {url}' },
      { key: 'youtubeChannels', label: 'YouTube channels (one per line: ChannelID | Name)', type: 'youtube', hint: 'Channel ID starts with UC. Find it on the channel page URL or in YouTube Studio settings.' },
      { key: 'youtubeMessage', label: 'YouTube upload message', type: 'textarea', hint: 'Placeholders: {channel} {title} {url}' },
      { key: 'tiktokUsernames', label: 'TikTok usernames to watch (one per line, without @)', type: 'list' },
      { key: 'tiktokMessage', label: 'TikTok live message', type: 'textarea', hint: 'Placeholders: {username} {title} {url}' },
    ],
  },
  {
    id: 'giveaways', icon: '🎉', title: 'Giveaways',
    desc: 'Commands: /giveaway start, /giveaway end, /giveaway reroll. Members enter by reacting 🎉.',
    fields: [],
  },
  {
    id: 'polls', icon: '📊', title: 'Polls',
    desc: 'Command: /poll — options separated by | (2–5 options), voted with buttons.',
    fields: [],
  },
  {
    id: 'starboard', icon: '⭐', title: 'Starboard',
    desc: 'Messages that get enough star reactions are showcased in a channel.',
    fields: [
      { key: 'channelId', label: 'Starboard channel', type: 'channel', allowBlank: true },
      { key: 'emoji', label: 'Emoji', type: 'text' },
      { key: 'threshold', label: 'Reactions needed', type: 'number' },
    ],
  },
  {
    id: 'birthdays', icon: '🎂', title: 'Birthdays',
    desc: 'Members set theirs with /birthday set. The bot announces on the day.',
    fields: [
      { key: 'channelId', label: 'Announcement channel', type: 'channel', allowBlank: true },
      { key: 'message', label: 'Birthday message', type: 'textarea', hint: 'Placeholders: {user} {server}' },
    ],
  },
  {
    id: 'logging', icon: '📜', title: 'Server logging',
    desc: 'Log events to a channel (make it private for mods).',
    fields: [
      { key: 'channelId', label: 'Log channel', type: 'channel', allowBlank: true },
      { key: 'messageDelete', label: 'Log deleted messages', type: 'toggle' },
      { key: 'messageEdit', label: 'Log edited messages', type: 'toggle' },
      { key: 'memberJoin', label: 'Log member joins', type: 'toggle' },
      { key: 'memberLeave', label: 'Log member leaves', type: 'toggle' },
      { key: 'roleChanges', label: 'Log role changes', type: 'toggle' },
    ],
  },
  {
    id: 'music', icon: '🎵', title: 'Music (experimental)',
    desc: 'Commands: /play /skip /stop /queue. Music depends on YouTube and may break when YouTube changes things — if it does, everything else keeps working.',
    fields: [],
  },
];

// ---------- Field rendering ----------
function channelOptions(selected, allowBlank) {
  let html = allowBlank ? `<option value="" ${!selected ? 'selected' : ''}>— none —</option>` : '';
  for (const c of guildData.channels) {
    html += `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>#${esc(c.name)}</option>`;
  }
  return html;
}

function roleOptions(selected, allowBlank) {
  let html = allowBlank ? `<option value="" ${!selected ? 'selected' : ''}>— none —</option>` : '';
  for (const r of guildData.roles) {
    html += `<option value="${r.id}" ${r.id === selected ? 'selected' : ''}>${esc(r.name)}</option>`;
  }
  return html;
}

function renderField(sectionId, field, value) {
  const attrs = `data-section="${sectionId}" data-key="${field.key}" data-type="${field.type}"`;
  const hint = field.hint ? `<div class="hint">${esc(field.hint)}</div>` : '';
  let control = '';
  switch (field.type) {
    case 'toggle':
      control = `<label class="switch"><input type="checkbox" ${attrs} ${value ? 'checked' : ''}><span class="slider"></span></label>`;
      return `<div class="field"><label>${esc(field.label)}</label>${control}${hint}</div>`;
    case 'number':
      control = `<input type="number" ${attrs} value="${esc(value)}">`;
      break;
    case 'textarea':
      control = `<textarea ${attrs}>${esc(value)}</textarea>`;
      break;
    case 'channel':
      control = `<select ${attrs}>${channelOptions(value, field.allowBlank)}</select>`;
      break;
    case 'role':
      control = `<select ${attrs}>${roleOptions(value, field.allowBlank)}</select>`;
      break;
    case 'select':
      control = `<select ${attrs}>${field.options.map(([v, label]) =>
        `<option value="${v}" ${v === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
      break;
    case 'list':
      control = `<textarea ${attrs}>${esc((value || []).join('\n'))}</textarea>`;
      break;
    case 'youtube':
      control = `<textarea ${attrs}>${esc((value || []).map((c) => `${c.id} | ${c.name || ''}`).join('\n'))}</textarea>`;
      break;
    case 'channels':
    case 'roles': {
      const items = field.type === 'channels' ? guildData.channels : guildData.roles;
      const prefix = field.type === 'channels' ? '#' : '@';
      control = `<div class="check-list" ${attrs}>` + (items.length
        ? items.map((i) => `<label><input type="checkbox" value="${i.id}" ${(value || []).includes(i.id) ? 'checked' : ''}> ${prefix}${esc(i.name)}</label>`).join('')
        : '<span class="hint">None found (is the bot online?)</span>') + '</div>';
      break;
    }
    case 'rewards': {
      const rows = (value || []).map((r) => rewardRow(r.level, r.roleId)).join('');
      control = `<div id="reward-rows">${rows}</div>
        <button type="button" class="btn secondary small" onclick="addRewardRow()">+ Add role reward</button>`;
      break;
    }
    default:
      control = `<input type="text" ${attrs} value="${esc(value)}">`;
  }
  return `<div class="field"><label>${esc(field.label)}</label>${control}${hint}</div>`;
}

function rewardRow(level, roleId) {
  return `<div class="list-row reward-row">
    <span>Level</span>
    <input type="number" class="reward-level" value="${esc(level)}" min="0">
    <span>→ role</span>
    <select class="reward-role">${roleOptions(roleId, false)}</select>
    <button type="button" class="btn danger small" onclick="this.parentElement.remove()">Remove</button>
  </div>`;
}
window.addRewardRow = function () {
  document.getElementById('reward-rows').insertAdjacentHTML('beforeend', rewardRow(5, ''));
};

function collectSettings() {
  const settings = JSON.parse(JSON.stringify(guildData.settings));
  document.querySelectorAll('[data-section]').forEach((el) => {
    const { section, key, type } = el.dataset;
    if (!settings[section]) return;
    if (type === 'toggle') settings[section][key] = el.checked;
    else if (type === 'number') settings[section][key] = Number(el.value) || 0;
    else if (type === 'list') settings[section][key] = el.value.split('\n').map((s) => s.trim()).filter(Boolean);
    else if (type === 'youtube') {
      settings[section][key] = el.value.split('\n').map((line) => {
        const [id, ...rest] = line.split('|');
        return { id: (id || '').trim(), name: rest.join('|').trim() };
      }).filter((c) => c.id);
    } else if (type === 'channels' || type === 'roles') {
      settings[section][key] = [...el.querySelectorAll('input:checked')].map((i) => i.value);
    } else settings[section][key] = el.value;
  });
  // Role rewards
  const rewards = [...document.querySelectorAll('.reward-row')].map((row) => ({
    level: Number(row.querySelector('.reward-level').value) || 0,
    roleId: row.querySelector('.reward-role').value,
  })).filter((r) => r.roleId);
  if (settings.leveling) settings.leveling.roleRewards = rewards;
  return settings;
}

async function saveSettings() {
  try {
    const settings = collectSettings();
    const data = await api(`/api/guilds/${guildData.guild.id}/settings`, {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    });
    guildData.settings = data.settings;
    toast('✅ Settings saved — they take effect immediately.');
  } catch (err) {
    toast(err.message, true);
  }
}
window.saveSettings = saveSettings;

// ---------- Views ----------
async function renderLogin() {
  const status = await api('/api/status').catch(() => ({ botName: 'GeekBot', botOnline: false }));
  document.getElementById('bot-name').textContent = status.botName || 'GeekBot';
  document.getElementById('offline-banner').classList.toggle('hidden', status.botOnline);
  app.innerHTML = `
    <div class="hero">
      <h1>🤖 ${esc(status.botName || 'GeekBot')}</h1>
      <p>Your free, self-hosted Discord bot — leveling, AutoMod, welcome messages, giveaways,
      stream notifications and more. Log in with Discord to manage your servers.
      You need Administrator or Manage Server permission.</p>
      <a class="btn" href="/auth/login">Log in with Discord</a>
    </div>`;
}

async function renderGuildPicker() {
  const data = await api('/api/guilds');
  document.getElementById('offline-banner').classList.toggle('hidden', data.botOnline);
  const inviteUrl = data.inviteUrl || '#';
  if (!data.guilds.length) {
    app.innerHTML = `${me.canViewTickets ? ticketsCard() : ''}
      <div class="hero"><h1>No servers found</h1>
      <p>You don't have Administrator or Manage Server permission in any server, or Discord didn't return your servers. Try logging out and back in.</p></div>`;
    if (me.canViewTickets) { loadTicketCounts(); if (me.isBotOwner) loadTicketAccessEditor(); }
    return;
  }
  app.innerHTML = `
    ${me.canViewTickets ? ticketsCard() : ''}
    <h1>Choose a server</h1>
    <p style="color:var(--muted)">Servers where you are an admin or can manage the server.</p>
    <div class="guild-grid">
      ${data.guilds.map((g) => `
        <div class="guild-card">
          ${g.icon ? `<img src="${esc(g.icon)}" alt="">` : `<div class="guild-icon-fallback">${esc(g.name.charAt(0))}</div>`}
          <h3>${esc(g.name)}</h3>
          <div class="status">${g.botPresent ? '✅ Bot is in this server' : '❌ Bot not invited yet'}</div>
          ${g.botPresent
            ? `<button class="btn" onclick="openGuild('${g.id}')">Manage</button>`
            : `<a class="btn secondary" href="${inviteUrl}" target="_blank" rel="noopener">Invite bot</a>`}
        </div>`).join('')}
    </div>`;
  if (me.canViewTickets) { loadTicketCounts(); if (me.isBotOwner) loadTicketAccessEditor(); }
}

window.openGuild = async function (guildId) {
  app.innerHTML = '<div class="loading">Loading server settings…</div>';
  try {
    guildData = await api(`/api/guilds/${guildId}`);
    renderGuildPage();
  } catch (err) {
    toast(err.message, true);
    renderGuildPicker();
  }
};

function renderGuildPage() {
  const s = guildData.settings;
  let html = `
    <a href="#" class="back-link" onclick="event.preventDefault(); renderGuildPicker()">← All servers</a>
    <h1>${esc(guildData.guild.name)}</h1>
    <p style="color:var(--muted)">${guildData.guild.memberCount} members. Changes save when you click a Save button and apply immediately.</p>`;

  if (me.isBotOwner) html += identityCard();
  if (me.canViewTickets) html += ticketsCard();

  for (const section of SECTIONS) {
    const values = s[section.id] || {};
    html += `
    <div class="card">
      <div class="card-head">
        <h2>${section.icon} ${esc(section.title)}</h2>
        <label class="switch" title="Enable/disable">
          <input type="checkbox" data-section="${section.id}" data-key="enabled" data-type="toggle" ${values.enabled ? 'checked' : ''}>
          <span class="slider"></span>
        </label>
      </div>
      <p class="desc">${esc(section.desc)}</p>
      ${section.fields.map((f) => renderField(section.id, f, values[f.key])).join('')}
      <button class="btn" onclick="saveSettings()">Save ${esc(section.title)}</button>
    </div>`;
    if (section.id === 'customCommands') html += customCommandsCard();
    if (section.id === 'reactionRoles') html += panelsCard();
    if (section.id === 'leveling') html += leaderboardCard();
  }
  app.innerHTML = html;
  if (me.isBotOwner) loadIdentity();
  if (me.canViewTickets) { loadTicketCounts(); if (me.isBotOwner) loadTicketAccessEditor(); }
}


// ---------- Support tickets section ----------
function ticketsCard() {
  return `
  <div class="card" id="tickets-card">
    <div class="card-head">
      <h2>🎫 Support tickets</h2>
      <span id="tickets-open-count" class="status">Loading…</span>
    </div>
    <p class="desc">Tickets submitted through the support form on the website.
    Open the inbox to read, close, reopen, or delete them.</p>
    <a class="btn" href="/admin/tickets">Open ticket inbox</a>
    ${me.isBotOwner ? '<div id="ticket-access-editor" style="margin-top:18px"><p class="desc">Loading ticket access settings…</p></div>' : ''}
  </div>`;
}

// Owner-only editor: pick a server + roles whose members may also use the
// ticket inbox. The bot owner always has access.
let ticketAccess = { guildId: '', roleIds: [] };
let ticketAccessGuilds = [];

async function loadTicketAccessEditor() {
  const box = document.getElementById('ticket-access-editor');
  if (!box) return;
  try {
    const [access, guildData] = await Promise.all([
      api('/api/support/access'),
      api('/api/guilds'),
    ]);
    ticketAccess = { guildId: access.guildId || '', roleIds: access.roleIds || [] };
    ticketAccessGuilds = (guildData.guilds || []).filter((g) => g.botPresent);
    // Keep the configured server selectable even if it isn't in the list
    // (e.g. bot was removed, or you lost Manage Server there).
    if (ticketAccess.guildId && !ticketAccessGuilds.some((g) => g.id === ticketAccess.guildId)) {
      ticketAccessGuilds.unshift({
        id: ticketAccess.guildId,
        name: access.guildName || `Server ${ticketAccess.guildId}`,
        botPresent: false,
      });
    }
    box.innerHTML = `
      <h3 style="margin:0 0 4px">Who can access tickets</h3>
      <p class="desc">You (the bot owner) always have access. Optionally, let members
      of one server who hold any of the roles you tick below use the ticket inbox too.
      They'll need to log in here with Discord. Untick everything and save to go back
      to owner-only.</p>
      <div class="field"><label>Server</label>
        <select id="ticket-access-guild" onchange="ticketAccessGuildChanged()">
          <option value="" ${!ticketAccess.guildId ? 'selected' : ''}>— owner only (no extra access) —</option>
          ${ticketAccessGuilds.map((g) => `
            <option value="${g.id}" ${g.id === ticketAccess.guildId ? 'selected' : ''}>${esc(g.name)}${g.botPresent ? '' : ' (bot not in server)'}</option>`).join('')}
        </select>
        ${ticketAccessGuilds.length ? '' : '<div class="hint">No servers with the bot found yet — invite the bot to a server first.</div>'}
      </div>
      <div class="field" id="ticket-access-roles-field">
        <label>Roles that can access tickets</label>
        <div class="check-list" id="ticket-access-roles"><span class="hint">Pick a server above.</span></div>
      </div>
      <button class="btn" onclick="saveTicketAccess()">Save ticket access</button>`;
    if (ticketAccess.guildId) await loadTicketAccessRoles(ticketAccess.guildId);
  } catch (err) {
    box.innerHTML = `<p class="desc">Could not load ticket access settings: ${esc(err.message)}</p>`;
  }
}

async function loadTicketAccessRoles(guildId) {
  const list = document.getElementById('ticket-access-roles');
  if (!list) return;
  list.innerHTML = '<span class="hint">Loading roles…</span>';
  try {
    // Reuse the guild endpoint for its role list. On a server settings page
    // we may already have them.
    const roles = (guildData && guildData.guild.id === guildId)
      ? guildData.roles
      : (await api(`/api/guilds/${guildId}`)).roles;
    const checked = guildId === ticketAccess.guildId ? ticketAccess.roleIds : [];
    list.innerHTML = roles.length
      ? roles.map((r) => `<label><input type="checkbox" value="${r.id}" ${checked.includes(r.id) ? 'checked' : ''}> @${esc(r.name)}</label>`).join('')
      : '<span class="hint">No roles found in that server (is the bot online?).</span>';
  } catch (err) {
    list.innerHTML = `<span class="hint">Could not load roles: ${esc(err.message)} `
      + 'You need Administrator or Manage Server in that server, and the bot must be in it.</span>';
  }
}

window.ticketAccessGuildChanged = function () {
  const guildId = document.getElementById('ticket-access-guild').value;
  const list = document.getElementById('ticket-access-roles');
  if (!guildId) {
    list.innerHTML = '<span class="hint">Pick a server above.</span>';
    return;
  }
  loadTicketAccessRoles(guildId);
};

window.saveTicketAccess = async function () {
  try {
    const guildId = document.getElementById('ticket-access-guild').value;
    const roleIds = guildId
      ? [...document.querySelectorAll('#ticket-access-roles input:checked')].map((i) => i.value)
      : [];
    const data = await api('/api/support/access', {
      method: 'PUT',
      body: JSON.stringify({ guildId, roleIds }),
    });
    ticketAccess = { guildId: data.guildId || '', roleIds: data.roleIds || [] };
    toast(ticketAccess.roleIds.length
      ? `✅ Ticket access saved — ${ticketAccess.roleIds.length} role(s) can now use the inbox.`
      : '✅ Ticket access saved — owner only.');
  } catch (err) {
    toast(err.message, true);
  }
};

async function loadTicketCounts() {
  try {
    const data = await api('/api/support/tickets?status=open');
    const n = data.openCount ?? (data.tickets || []).length;
    const label = n === 0 ? '✅ No open tickets' : `🔴 ${n} open ticket${n === 1 ? '' : 's'}`;
    const el = document.getElementById('tickets-open-count');
    if (el) el.textContent = label;
    const badge = document.getElementById('tickets-badge');
    if (badge) {
      badge.textContent = n > 0 ? String(n) : '';
      badge.classList.toggle('hidden', n === 0);
    }
  } catch {
    const el = document.getElementById('tickets-open-count');
    if (el) el.textContent = '';
  }
}

function identityCard() {
  return `
  <div class="card">
    <h2>🪪 Bot identity</h2>
    <p class="desc">Change the bot's name, avatar and status. <strong>Note:</strong> Discord only allows
    about <strong>2 username changes per hour</strong> — if it fails, wait and try again.</p>
    <div class="field-row">
      <div class="field"><label>Bot username</label><input type="text" id="bot-username" maxlength="32"></div>
      <div class="field"><label>Status text</label><input type="text" id="bot-status-text" maxlength="128" placeholder="e.g. with your server"></div>
    </div>
    <div class="field-row">
      <div class="field"><label>Activity type</label>
        <select id="bot-activity-type">
          <option>Playing</option><option>Watching</option><option>Listening</option><option>Competing</option>
        </select></div>
      <div class="field"><label>Presence</label>
        <select id="bot-presence">
          <option value="online">Online</option><option value="idle">Idle</option>
          <option value="dnd">Do not disturb</option><option value="invisible">Invisible</option>
        </select></div>
    </div>
    <div class="field"><label>Avatar image URL (https://…) — or upload below</label>
      <input type="text" id="bot-avatar-url" placeholder="Leave blank to keep current avatar"></div>
    <div class="field"><label>Upload avatar image</label>
      <input type="file" id="bot-avatar-file" accept="image/*"></div>
    <img id="bot-avatar-preview" class="avatar-preview hidden" alt="Current avatar">
    <div style="margin-top:14px"><button class="btn" onclick="saveIdentity()">Save bot identity</button></div>
  </div>`;
}

async function loadIdentity() {
  try {
    const bot = await api('/api/bot');
    document.getElementById('bot-username').value = bot.username || '';
    document.getElementById('bot-status-text').value = bot.statusText || '';
    document.getElementById('bot-activity-type').value = bot.activityType || 'Playing';
    document.getElementById('bot-presence').value = bot.presence || 'online';
    if (bot.avatarUrl) {
      const img = document.getElementById('bot-avatar-preview');
      img.src = bot.avatarUrl;
      img.classList.remove('hidden');
    }
  } catch (err) {
    toast(err.message, true);
  }
}

window.saveIdentity = async function () {
  try {
    let avatarUrl = document.getElementById('bot-avatar-url').value.trim();
    const file = document.getElementById('bot-avatar-file').files[0];
    if (file) {
      avatarUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
    const data = await api('/api/bot', {
      method: 'PUT',
      body: JSON.stringify({
        username: document.getElementById('bot-username').value.trim(),
        avatarUrl,
        statusText: document.getElementById('bot-status-text').value,
        activityType: document.getElementById('bot-activity-type').value,
        presence: document.getElementById('bot-presence').value,
      }),
    });
    document.getElementById('bot-name').textContent = data.username;
    toast('✅ Bot identity updated: ' + data.changes.join(', '));
    loadIdentity();
  } catch (err) {
    toast(err.message, true);
  }
};

function customCommandsCard() {
  const prefix = guildData.settings.customCommands.prefix || '!';
  return `
  <div class="card">
    <h2>💬 Your custom commands</h2>
    <p class="desc">Members type <code>${esc(prefix)}trigger</code> and the bot replies.
    Placeholders: {user} {username} {server} {membercount} {channel}</p>
    <table><thead><tr><th>Command</th><th>Response</th><th></th></tr></thead>
    <tbody>
      ${guildData.customCommands.map((c) => `
        <tr><td><code>${esc(prefix)}${esc(c.trigger)}</code></td><td>${esc(c.response)}</td>
        <td><button class="btn danger small" onclick="deleteCustomCommand(${c.id})">Delete</button></td></tr>`).join('')
        || '<tr><td colspan="3">No custom commands yet.</td></tr>'}
    </tbody></table>
    <div class="field-row" style="margin-top:16px">
      <div class="field"><label>Trigger word (no spaces)</label><input type="text" id="cc-trigger" placeholder="rules"></div>
      <div class="field"><label>Response</label><input type="text" id="cc-response" placeholder="Be nice to each other, {user}!"></div>
    </div>
    <button class="btn" onclick="addCustomCommand()">Add / update command</button>
  </div>`;
}

window.addCustomCommand = async function () {
  try {
    const data = await api(`/api/guilds/${guildData.guild.id}/custom-commands`, {
      method: 'POST',
      body: JSON.stringify({
        trigger: document.getElementById('cc-trigger').value,
        response: document.getElementById('cc-response').value,
      }),
    });
    guildData.customCommands = data.customCommands;
    renderGuildPage();
    toast('✅ Custom command saved.');
  } catch (err) { toast(err.message, true); }
};

window.deleteCustomCommand = async function (id) {
  try {
    const data = await api(`/api/guilds/${guildData.guild.id}/custom-commands/${id}`, { method: 'DELETE' });
    guildData.customCommands = data.customCommands;
    renderGuildPage();
    toast('Deleted.');
  } catch (err) { toast(err.message, true); }
};

function panelsCard() {
  return `
  <div class="card">
    <h2>🎭 Reaction role panels</h2>
    <p class="desc">Create a message members can react to for roles. The bot posts it for you.</p>
    <table><thead><tr><th>Title</th><th>Mappings</th><th></th></tr></thead>
    <tbody>
      ${guildData.panels.map((p) => `
        <tr><td>${esc(p.title)}</td>
        <td>${p.mappings.map((m) => `${esc(m.emoji)} → ${esc((guildData.roles.find((r) => r.id === m.roleId) || {}).name || m.roleId)}`).join('<br>')}</td>
        <td><button class="btn danger small" onclick="deletePanel(${p.id})">Delete</button></td></tr>`).join('')
        || '<tr><td colspan="3">No panels yet.</td></tr>'}
    </tbody></table>
    <div class="field" style="margin-top:16px"><label>Channel to post in</label>
      <select id="panel-channel">${channelOptions('', false)}</select></div>
    <div class="field"><label>Panel title</label><input type="text" id="panel-title" placeholder="Pick your roles!"></div>
    <div class="field"><label>Description (optional)</label><textarea id="panel-description"></textarea></div>
    <div class="field"><label>Emoji → role mappings</label>
      <div id="panel-rows"></div>
      <button type="button" class="btn secondary small" onclick="addPanelRow()">+ Add mapping</button>
    </div>
    <button class="btn" onclick="createPanel()">Post panel</button>
  </div>`;
}

window.addPanelRow = function () {
  document.getElementById('panel-rows').insertAdjacentHTML('beforeend', `
    <div class="list-row panel-row">
      <input type="text" class="panel-emoji" placeholder="🎮" style="width:80px;flex:none">
      <span>→</span>
      <select class="panel-role">${roleOptions('', false)}</select>
      <button type="button" class="btn danger small" onclick="this.parentElement.remove()">Remove</button>
    </div>`);
};

window.createPanel = async function () {
  try {
    const mappings = [...document.querySelectorAll('.panel-row')].map((row) => ({
      emoji: row.querySelector('.panel-emoji').value.trim(),
      roleId: row.querySelector('.panel-role').value,
    })).filter((m) => m.emoji && m.roleId);
    const data = await api(`/api/guilds/${guildData.guild.id}/panels`, {
      method: 'POST',
      body: JSON.stringify({
        channelId: document.getElementById('panel-channel').value,
        title: document.getElementById('panel-title').value,
        description: document.getElementById('panel-description').value,
        mappings,
      }),
    });
    guildData.panels = data.panels;
    renderGuildPage();
    toast('✅ Panel posted to Discord.');
  } catch (err) { toast(err.message, true); }
};

window.deletePanel = async function (id) {
  if (!confirm('Delete this panel and its Discord message?')) return;
  try {
    const data = await api(`/api/guilds/${guildData.guild.id}/panels/${id}`, { method: 'DELETE' });
    guildData.panels = data.panels;
    renderGuildPage();
    toast('Panel deleted.');
  } catch (err) { toast(err.message, true); }
};

function leaderboardCard() {
  return `
  <div class="card">
    <h2>🏆 Top members by XP</h2>
    <table><thead><tr><th>#</th><th>User ID</th><th>XP</th><th>Messages</th></tr></thead>
    <tbody>
      ${guildData.leaderboard.map((r, i) => `
        <tr><td>${i + 1}</td><td>${esc(r.user_id)}</td><td>${r.xp}</td><td>${r.messages}</td></tr>`).join('')
        || '<tr><td colspan="4">No XP yet.</td></tr>'}
    </tbody></table>
    <div class="field" style="margin-top:16px"><label>Reset XP for one user (paste their user ID)</label>
      <input type="text" id="reset-user-id" placeholder="123456789012345678"></div>
    <button class="btn secondary" onclick="resetXp(false)">Reset that user</button>
    <button class="btn danger" onclick="resetXp(true)">Reset EVERYONE's XP</button>
  </div>`;
}

window.resetXp = async function (everyone) {
  if (everyone && !confirm('Really reset XP for EVERYONE in this server? This cannot be undone.')) return;
  try {
    await api(`/api/guilds/${guildData.guild.id}/reset-xp`, {
      method: 'POST',
      body: JSON.stringify({ userId: everyone ? null : document.getElementById('reset-user-id').value.trim() }),
    });
    toast('✅ XP reset.');
    openGuild(guildData.guild.id);
  } catch (err) { toast(err.message, true); }
};

window.renderGuildPicker = renderGuildPicker;

// ---------- Boot ----------
async function boot() {
  try {
    me = await api('/api/me');
    csrfToken = me.csrfToken;
    document.getElementById('user-area').innerHTML =
      `<span>👤 ${esc(me.user.username)}</span>
       <button class="btn secondary small" onclick="logout()">Log out</button>`;
    const status = await api('/api/status').catch(() => ({}));
    if (status.botName) document.getElementById('bot-name').textContent = status.botName;
    const ticketsLink = document.getElementById('tickets-nav-link');
    if (ticketsLink) ticketsLink.style.display = me.canViewTickets ? '' : 'none';
    renderGuildPicker();
  } catch {
    renderLogin();
  }
}

window.logout = async function () {
  await fetch('/auth/logout', { method: 'POST' }).catch(() => {});
  location.reload();
};

boot();
