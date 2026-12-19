'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const { ChannelType, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { config } = require('./config');
const store = require('./db');
const { DEFAULT_SETTINGS } = require('./defaults');
const { client, isBotOnline, applyPresence } = require('./bot');

const ADMIN = 0x8n;
const MANAGE_GUILD = 0x20n;

// Scoped permission set the bot actually needs (NOT Administrator).
// Server owners can untick any of these on the invite screen, but the
// matching features then won't work. See SETUP.md for the breakdown.
const INVITE_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AddReactions,
  PermissionFlagsBits.UseExternalEmojis,
  PermissionFlagsBits.UseExternalStickers,
  PermissionFlagsBits.MentionEveryone, // stream/level announcements can ping roles
  PermissionFlagsBits.ManageMessages, // automod + /clear
  PermissionFlagsBits.ManageRoles, // reaction roles, role rewards, auto-role
  PermissionFlagsBits.ManageChannels, // /slowmode
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.ModerateMembers, // timeouts
  PermissionFlagsBits.Connect, // music
  PermissionFlagsBits.Speak, // music
  PermissionFlagsBits.UseVAD, // music
].reduce((acc, p) => acc | p, 0n);

// "Add to Server" OAuth2 invite URL, or null when CLIENT_ID isn't set up yet.
function inviteUrl() {
  if (!/^\d{5,25}$/.test(config.clientId || '')) return null;
  return 'https://discord.com/oauth2/authorize'
    + `?client_id=${encodeURIComponent(config.clientId)}`
    + '&scope=bot%20applications.commands'
    + `&permissions=${INVITE_PERMISSIONS.toString()}`;
}

function userCanManage(guildFromOAuth) {
  try {
    const perms = BigInt(guildFromOAuth.permissions || '0');
    return (perms & ADMIN) === ADMIN || (perms & MANAGE_GUILD) === MANAGE_GUILD;
  } catch {
    return false;
  }
}

// Coerce/validate incoming settings against the known schema.
// Unknown keys are dropped; wrong types fall back to defaults.
function sanitizeSettings(input) {
  const out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  if (!input || typeof input !== 'object') return out;
  for (const [section, defaults] of Object.entries(DEFAULT_SETTINGS)) {
    const incoming = input[section];
    if (!incoming || typeof incoming !== 'object') continue;
    for (const [key, def] of Object.entries(defaults)) {
      if (!(key in incoming)) continue;
      const value = incoming[key];
      if (typeof def === 'boolean') out[section][key] = Boolean(value);
      else if (typeof def === 'number') {
        const n = Number(value);
        out[section][key] = Number.isFinite(n) ? Math.max(0, Math.min(100000, n)) : def;
      } else if (typeof def === 'string') {
        out[section][key] = String(value).slice(0, 2000);
      } else if (Array.isArray(def)) {
        if (!Array.isArray(value)) continue;
        if (key === 'roleRewards') {
          out[section][key] = value.slice(0, 50)
            .filter((r) => r && Number.isFinite(Number(r.level)) && /^\d{5,25}$/.test(String(r.roleId || '')))
            .map((r) => ({ level: Math.max(0, Math.min(1000, Number(r.level))), roleId: String(r.roleId) }));
        } else if (key === 'youtubeChannels') {
          out[section][key] = value.slice(0, 50)
            .filter((c) => c && /^UC[\w-]{10,}$/.test(String(c.id || '').trim()))
            .map((c) => ({ id: String(c.id).trim(), name: String(c.name || '').slice(0, 100) }));
        } else {
          out[section][key] = value.slice(0, 200).map((v) => String(v).slice(0, 200)).filter(Boolean);
        }
      }
    }
  }
  // A few enum/length guards
  if (!['delete', 'warn', 'timeout'].includes(out.automod.action)) out.automod.action = 'delete';
  if (!out.customCommands.prefix) out.customCommands.prefix = '!';
  out.customCommands.prefix = out.customCommands.prefix.slice(0, 5);
  out.leveling.xpMin = Math.max(0, Math.min(1000, out.leveling.xpMin));
  out.leveling.xpMax = Math.max(out.leveling.xpMin, Math.min(1000, out.leveling.xpMax));
  out.starboard.threshold = Math.max(1, Math.min(100, out.starboard.threshold));
  out.starboard.emoji = (out.starboard.emoji || '⭐').slice(0, 10);
  return out;
}

// Role-based support-ticket access. The bot owner always has access; in
// addition, the owner can grant access to members of one chosen server who
// hold any of a chosen set of roles (configured in the dashboard, stored via
// store.getTicketAccess()). Checks go through the bot client and are cached
// briefly so dashboard page loads don't hammer Discord. Any failure — bot
// offline, server not found, user not a member — denies access.
// Factored with injectable dependencies so it can be unit-tested with mocks.
function createTicketRoleChecker({ getConfig, getGuild, isOnline, cacheTtlMs = 60 * 1000, now = Date.now }) {
  const cache = new Map(); // userId -> { allowed, expires, configKey }
  return {
    async hasTicketRole(userId) {
      if (!userId) return false;
      const access = getConfig() || { guildId: '', roleIds: [] };
      if (!access.guildId || !access.roleIds || !access.roleIds.length) return false;
      const configKey = `${access.guildId}:${access.roleIds.join(',')}`;
      const hit = cache.get(userId);
      if (hit && hit.configKey === configKey && hit.expires > now()) return hit.allowed;

      let allowed = false;
      try {
        if (isOnline()) {
          const guild = getGuild(access.guildId);
          if (guild) {
            const member = guild.members.cache.get(userId)
              || await guild.members.fetch(userId).catch(() => null);
            if (member) {
              allowed = access.roleIds.some((roleId) => member.roles.cache.has(roleId));
            }
          }
        }
      } catch {
        allowed = false;
      }
      cache.set(userId, { allowed, expires: now() + cacheTtlMs, configKey });
      if (cache.size > 1000) cache.clear(); // crude memory guard
      return allowed;
    },
    clearCache() {
      cache.clear();
    },
  };
}

function createDashboard() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));
  app.use(session({
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.baseUrl.startsWith('https://'),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  }));

  // ---- CSRF + Origin protection for mutating requests ----
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin && origin !== config.baseUrl) {
      return res.status(403).json({ error: 'Bad origin' });
    }
    // The public support form has no login session, so no CSRF token.
    // It is protected instead by origin check + rate limit + honeypot.
    if (req.method === 'POST' && (req.path === '/support/tickets' || req.path === '/api/support/tickets')) return next();
    if (!req.session.csrfToken || req.get('x-csrf-token') !== req.session.csrfToken) {
      return res.status(403).json({ error: 'Missing or invalid CSRF token. Refresh the page.' });
    }
    return next();
  });

  function requireLogin(req, res, next) {
    if (!req.session.user) return res.status(401).json({ error: 'Not logged in' });
    return next();
  }

  // Verify: logged in + admin/manage-server in guild + bot is in guild.
  function requireGuildAccess(req, res, next) {
    const guildId = req.params.guildId;
    const oauthGuild = (req.session.guilds || []).find((g) => g.id === guildId);
    if (!oauthGuild || !userCanManage(oauthGuild)) {
      return res.status(403).json({ error: 'You need Administrator or Manage Server permission in that server.' });
    }
    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
      return res.status(404).json({ error: 'The bot is not in that server (or is offline). Invite it first.' });
    }
    req.guild = guild;
    return next();
  }

  function isBotOwner(req) {
    if (!req.session.user) return false;
    if (config.ownerId) return req.session.user.id === config.ownerId;
    // No owner configured: any admin of a server the bot is in may edit identity.
    return (req.session.guilds || []).some((g) => userCanManage(g) && client.guilds.cache.has(g.id));
  }

  // Support-ticket access: bot owner, plus members holding a granted role
  // (see createTicketRoleChecker). Works whether or not BOT_OWNER_ID is set;
  // when it is unset the isBotOwner fallback above still applies as before.
  const ticketRoles = createTicketRoleChecker({
    getConfig: () => store.getTicketAccess(),
    getGuild: (guildId) => client.guilds.cache.get(guildId),
    isOnline: isBotOnline,
  });

  async function canViewTickets(req) {
    if (!req.session.user) return false;
    if (isBotOwner(req)) return true;
    return ticketRoles.hasTicketRole(req.session.user.id);
  }

  // ---------------- Auth routes ----------------
  app.get('/auth/login', (req, res) => {
    if (!config.clientId || !config.clientSecret) {
      return res.status(500).send('Dashboard login is not configured. Fill in CLIENT_ID and CLIENT_SECRET in .env (see README).');
    }
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: `${config.baseUrl}/auth/callback`,
      response_type: 'code',
      scope: 'identify guilds',
      state,
    });
    res.redirect(`https://discord.com/oauth2/authorize?${params}`);
  });

  app.get('/auth/callback', async (req, res) => {
    try {
      const { code, state } = req.query;
      if (!code || !state || state !== req.session.oauthState) {
        return res.status(400).send('Login failed (bad state). <a href="/dashboard">Try again</a>');
      }
      const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'authorization_code',
          code: String(code),
          redirect_uri: `${config.baseUrl}/auth/callback`,
        }),
      });
      if (!tokenRes.ok) throw new Error(`Discord token exchange failed (${tokenRes.status})`);
      const token = await tokenRes.json();
      const headers = { Authorization: `Bearer ${token.access_token}` };
      const [userRes, guildsRes] = await Promise.all([
        fetch('https://discord.com/api/users/@me', { headers }),
        fetch('https://discord.com/api/users/@me/guilds', { headers }),
      ]);
      if (!userRes.ok || !guildsRes.ok) throw new Error('Could not fetch your Discord profile/guilds');
      const user = await userRes.json();
      const guilds = await guildsRes.json();
      req.session.user = { id: user.id, username: user.username, avatar: user.avatar };
      req.session.guilds = guilds.map((g) => ({
        id: g.id, name: g.name, icon: g.icon, permissions: g.permissions,
      }));
      req.session.csrfToken = crypto.randomBytes(24).toString('hex');
      delete req.session.oauthState;
      return res.redirect('/dashboard');
    } catch (err) {
      console.error('[GeekBot] OAuth callback error:', err.message);
      return res.status(500).send('Login failed. Check CLIENT_ID/CLIENT_SECRET and that the redirect URL in the Developer Portal exactly matches BASE_URL + /auth/callback. <a href="/dashboard">Back</a>');
    }
  });

  app.post('/auth/logout', (req, res) => {
    req.session.destroy(() => res.json({ ok: true }));
  });

  // ---------------- API ----------------
  app.get('/api/status', (req, res) => {
    res.json({
      botOnline: isBotOnline(),
      botName: client.user ? client.user.username : store.kvGet('bot:name', 'GeekBot'),
      configured: Boolean(config.token && config.clientId && config.clientSecret),
    });
  });

  // Public stats for the website hero (no login needed).
  app.get('/api/stats', (req, res) => {
    const online = isBotOnline();
    let users = 0;
    if (online) {
      for (const guild of client.guilds.cache.values()) users += guild.memberCount || 0;
    }
    res.set('Cache-Control', 'no-store');
    res.json({
      online,
      botName: client.user ? client.user.username : store.kvGet('bot:name', 'GeekBot'),
      avatarUrl: client.user ? client.user.displayAvatarURL({ size: 256 }) : null,
      servers: online ? client.guilds.cache.size : 0,
      users,
      commandsRun: Number(store.kvGet('stats:commandsRun', '0')) || 0,
      inviteUrl: inviteUrl(),
    });
  });

  // ---------------- Support tickets ----------------
  const TICKET_CATEGORIES = ['general', 'setup', 'bug', 'feature', 'other'];
  const ticketHits = new Map(); // ip -> [timestamps]
  const TICKET_LIMIT = 3; // per IP per hour
  const TICKET_WINDOW_MS = 60 * 60 * 1000;

  function cleanText(value, maxLen, { multiline = false } = {}) {
    let text = String(value == null ? '' : value);
    // Strip control characters (keep newlines/tabs in the message body).
    text = multiline
      ? text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      : text.replace(/[\u0000-\u001F\u007F]/g, ' ');
    return text.trim().slice(0, maxLen);
  }

  // Public: submit a ticket from the website support form.
  app.post('/api/support/tickets', async (req, res) => {
    const body = req.body || {};
    // Honeypot: real visitors never see/fill this field. Pretend success.
    if (String(body.website || '').trim()) {
      return res.json({ ok: true, ticketId: null });
    }
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const hits = (ticketHits.get(ip) || []).filter((t) => now - t < TICKET_WINDOW_MS);
    if (hits.length >= TICKET_LIMIT) {
      return res.status(429).json({ error: 'Too many tickets from this connection. Please wait an hour and try again.' });
    }

    const name = cleanText(body.name, 80);
    const email = cleanText(body.email, 254);
    const category = TICKET_CATEGORIES.includes(body.category) ? body.category : 'general';
    const subject = cleanText(body.subject, 120);
    const message = cleanText(body.message, 4000, { multiline: true });

    if (name.length < 2) return res.status(400).json({ error: 'Please enter your name or Discord username.' });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'That email address does not look right (or leave it blank).' });
    }
    if (subject.length < 3) return res.status(400).json({ error: 'Please add a short subject.' });
    if (message.length < 10) return res.status(400).json({ error: 'Please describe your issue in a bit more detail.' });

    const ticketId = store.createTicket({ name, email, category, subject, message });
    hits.push(now);
    ticketHits.set(ip, hits);
    if (ticketHits.size > 10000) ticketHits.clear(); // crude memory guard

    // Optional Discord webhook ping so Paul sees new tickets right away.
    if (config.supportWebhookUrl) {
      fetch(config.supportWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          embeds: [{
            title: `🎫 New support ticket #${ticketId} (${category})`,
            description: `**${subject}**\n\n${message.slice(0, 1500)}`,
            fields: [
              { name: 'From', value: name, inline: true },
              { name: 'Email', value: email || '(not provided)', inline: true },
            ],
            color: 0x5865f2,
            timestamp: new Date().toISOString(),
          }],
        }),
      }).catch((err) => console.warn('[GeekBot] Support webhook failed:', err.message));
    }

    return res.json({ ok: true, ticketId });
  });

  // Ticket admin: the bot owner (BOT_OWNER_ID), plus anyone holding a role
  // the owner granted in the dashboard (Support Tickets card → "Who can
  // access tickets"). If BOT_OWNER_ID is unset, isBotOwner falls back to
  // "admin of a server the bot is in" — set BOT_OWNER_ID, see SETUP.md.
  async function requireSupportAdmin(req, res, next) {
    if (!(await canViewTickets(req))) {
      return res.status(403).json({
        error: 'You do not have access to support tickets. The bot owner can grant '
          + 'access to specific roles in the dashboard (Support Tickets card).',
      });
    }
    return next();
  }

  // Ticket-access config — bot owner only (granting access is owner business,
  // even for people who already have ticket access via a role).
  function requireBotOwner(req, res, next) {
    if (!isBotOwner(req)) {
      return res.status(403).json({ error: 'Only the bot owner can change who has access to support tickets.' });
    }
    return next();
  }

  function ticketAccessPayload() {
    const access = store.getTicketAccess();
    const guild = access.guildId ? client.guilds.cache.get(access.guildId) : null;
    return {
      ...access,
      guildName: guild ? guild.name : null,
      roles: guild
        ? access.roleIds.map((id) => {
          const role = guild.roles.cache.get(id);
          return { id, name: role ? role.name : null };
        })
        : access.roleIds.map((id) => ({ id, name: null })),
      ownerConfigured: Boolean(config.ownerId),
    };
  }

  app.get('/api/support/access', requireLogin, requireBotOwner, (req, res) => {
    res.json(ticketAccessPayload());
  });

  app.put('/api/support/access', requireLogin, requireBotOwner, (req, res) => {
    const body = req.body || {};
    const guildId = body.guildId == null ? '' : String(body.guildId);
    if (guildId && !/^\d{5,25}$/.test(guildId)) {
      return res.status(400).json({ error: 'Invalid server ID.' });
    }
    if (body.roleIds != null && !Array.isArray(body.roleIds)) {
      return res.status(400).json({ error: 'roleIds must be a list of role IDs.' });
    }
    const rawRoleIds = Array.isArray(body.roleIds) ? body.roleIds : [];
    if (rawRoleIds.length > store.MAX_TICKET_ACCESS_ROLES) {
      return res.status(400).json({ error: `Pick at most ${store.MAX_TICKET_ACCESS_ROLES} roles.` });
    }
    if (rawRoleIds.some((id) => !/^\d{5,25}$/.test(String(id || '')))) {
      return res.status(400).json({ error: 'Invalid role ID in list.' });
    }
    if (rawRoleIds.length && !guildId) {
      return res.status(400).json({ error: 'Pick a server before choosing roles.' });
    }
    store.saveTicketAccess({ guildId, roleIds: rawRoleIds.map(String) });
    ticketRoles.clearCache(); // grants/revokes apply immediately
    return res.json({ ok: true, ...ticketAccessPayload() });
  });

  app.get('/api/support/tickets', requireLogin, requireSupportAdmin, (req, res) => {
    const status = ['open', 'closed'].includes(req.query.status) ? req.query.status : null;
    const tickets = store.listTickets(status);
    res.json({
      tickets,
      openCount: store.listTickets('open').length,
      ownerConfigured: Boolean(config.ownerId),
      isBotOwner: isBotOwner(req),
    });
  });

  app.patch('/api/support/tickets/:id', requireLogin, requireSupportAdmin, (req, res) => {
    const status = (req.body || {}).status;
    if (!['open', 'closed'].includes(status)) {
      return res.status(400).json({ error: 'Status must be "open" or "closed".' });
    }
    if (!store.setTicketStatus(Number(req.params.id), status)) {
      return res.status(404).json({ error: 'Ticket not found.' });
    }
    return res.json({ ok: true, ticket: store.getTicket(Number(req.params.id)) });
  });

  app.delete('/api/support/tickets/:id', requireLogin, requireSupportAdmin, (req, res) => {
    if (!store.deleteTicket(Number(req.params.id))) {
      return res.status(404).json({ error: 'Ticket not found.' });
    }
    return res.json({ ok: true });
  });

  app.get('/api/me', requireLogin, async (req, res) => {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(24).toString('hex');
    res.json({
      user: req.session.user,
      csrfToken: req.session.csrfToken,
      isBotOwner: isBotOwner(req),
      canViewTickets: await canViewTickets(req),
      botOnline: isBotOnline(),
    });
  });

  app.get('/api/guilds', requireLogin, (req, res) => {
    const guilds = (req.session.guilds || [])
      .filter(userCanManage)
      .map((g) => ({
        id: g.id,
        name: g.name,
        icon: g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png` : null,
        botPresent: client.guilds.cache.has(g.id),
      }))
      .sort((a, b) => Number(b.botPresent) - Number(a.botPresent) || a.name.localeCompare(b.name));
    res.json({ guilds, botOnline: isBotOnline(), clientId: config.clientId, inviteUrl: inviteUrl() });
  });

  app.get('/api/guilds/:guildId', requireLogin, requireGuildAccess, (req, res) => {
    const guild = req.guild;
    const channels = guild.channels.cache
      .filter((c) => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement)
      .map((c) => ({ id: c.id, name: c.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const roles = guild.roles.cache
      .filter((r) => r.id !== guild.id && !r.managed)
      .map((r) => ({ id: r.id, name: r.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({
      guild: { id: guild.id, name: guild.name, memberCount: guild.memberCount },
      settings: store.getSettings(guild.id),
      channels,
      roles,
      customCommands: store.listCustomCommands(guild.id),
      panels: store.listPanels(guild.id),
      leaderboard: store.leaderboard(guild.id, 10),
    });
  });

  app.put('/api/guilds/:guildId/settings', requireLogin, requireGuildAccess, (req, res) => {
    const clean = sanitizeSettings(req.body && req.body.settings);
    const saved = store.saveSettings(req.guild.id, clean);
    res.json({ ok: true, settings: saved });
  });

  // Custom commands CRUD
  app.post('/api/guilds/:guildId/custom-commands', requireLogin, requireGuildAccess, (req, res) => {
    const trigger = String((req.body || {}).trigger || '').trim().toLowerCase().replace(/\s+/g, '');
    const response = String((req.body || {}).response || '').trim();
    if (!trigger || trigger.length > 50 || !response || response.length > 2000) {
      return res.status(400).json({ error: 'Trigger (max 50 chars, no spaces) and response (max 2000 chars) are required.' });
    }
    store.upsertCustomCommand(req.guild.id, trigger, response);
    return res.json({ ok: true, customCommands: store.listCustomCommands(req.guild.id) });
  });

  app.delete('/api/guilds/:guildId/custom-commands/:id', requireLogin, requireGuildAccess, (req, res) => {
    store.deleteCustomCommand(req.guild.id, Number(req.params.id));
    res.json({ ok: true, customCommands: store.listCustomCommands(req.guild.id) });
  });

  // Reaction role panels
  app.post('/api/guilds/:guildId/panels', requireLogin, requireGuildAccess, async (req, res) => {
    try {
      const { channelId, title, description, mappings } = req.body || {};
      const channel = req.guild.channels.cache.get(String(channelId || ''));
      if (!channel || !channel.isTextBased()) return res.status(400).json({ error: 'Pick a valid text channel.' });
      if (!title || String(title).length > 200) return res.status(400).json({ error: 'Title is required (max 200 chars).' });
      const cleanMappings = (Array.isArray(mappings) ? mappings : [])
        .filter((m) => m && m.emoji && /^\d{5,25}$/.test(String(m.roleId || '')))
        .slice(0, 20)
        .map((m) => ({ emoji: String(m.emoji).slice(0, 50), roleId: String(m.roleId) }));
      if (!cleanMappings.length) return res.status(400).json({ error: 'Add at least one emoji → role mapping.' });

      const lines = cleanMappings.map((m) => {
        const role = req.guild.roles.cache.get(m.roleId);
        return `${m.emoji} — ${role ? `<@&${role.id}>` : 'Unknown role'}`;
      });
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(String(title))
        .setDescription(`${description ? `${String(description).slice(0, 1000)}\n\n` : ''}${lines.join('\n')}\n\nReact to get the role, remove your reaction to lose it.`);
      const message = await channel.send({ embeds: [embed] });
      for (const m of cleanMappings) {
        await message.react(m.emoji).catch(() => {});
      }
      const id = store.createPanel(req.guild.id, channel.id, String(title), String(description || ''), cleanMappings);
      store.setPanelMessage(id, message.id);
      return res.json({ ok: true, panels: store.listPanels(req.guild.id) });
    } catch (err) {
      console.error('[GeekBot] panel create failed:', err.message);
      return res.status(500).json({ error: `Could not post panel: ${err.message}` });
    }
  });

  app.delete('/api/guilds/:guildId/panels/:id', requireLogin, requireGuildAccess, async (req, res) => {
    const panel = store.deletePanel(req.guild.id, Number(req.params.id));
    if (panel && panel.message_id) {
      const channel = req.guild.channels.cache.get(panel.channel_id);
      if (channel && channel.isTextBased()) {
        const message = await channel.messages.fetch(panel.message_id).catch(() => null);
        if (message) await message.delete().catch(() => {});
      }
    }
    res.json({ ok: true, panels: store.listPanels(req.guild.id) });
  });

  // Leveling admin
  app.post('/api/guilds/:guildId/reset-xp', requireLogin, requireGuildAccess, (req, res) => {
    const userId = (req.body || {}).userId ? String(req.body.userId) : null;
    if (userId && !/^\d{5,25}$/.test(userId)) return res.status(400).json({ error: 'Invalid user ID.' });
    store.resetXp(req.guild.id, userId);
    return res.json({ ok: true });
  });

  // Bot identity (global) — owner only
  app.get('/api/bot', requireLogin, (req, res) => {
    res.json({
      online: isBotOnline(),
      username: client.user ? client.user.username : store.kvGet('bot:name', 'GeekBot'),
      avatarUrl: client.user ? client.user.displayAvatarURL({ size: 256 }) : null,
      statusText: store.kvGet('bot:statusText', ''),
      activityType: store.kvGet('bot:activityType', 'Playing'),
      presence: store.kvGet('bot:presence', 'online'),
      isBotOwner: isBotOwner(req),
    });
  });

  app.put('/api/bot', requireLogin, async (req, res) => {
    if (!isBotOwner(req)) {
      return res.status(403).json({ error: 'Only the bot owner can change the bot identity. Set BOT_OWNER_ID in .env to your Discord user ID.' });
    }
    if (!isBotOnline()) return res.status(503).json({ error: 'Bot is offline — check the token in .env and restart.' });
    const { username, avatarUrl, statusText, activityType, presence } = req.body || {};
    const changes = [];
    try {
      if (username && String(username).trim() && String(username).trim() !== client.user.username) {
        const name = String(username).trim().slice(0, 32);
        await client.user.setUsername(name);
        store.kvSet('bot:name', name);
        changes.push(`username → ${name}`);
      }
      if (avatarUrl && String(avatarUrl).trim()) {
        const value = String(avatarUrl).trim();
        if (!/^https:\/\//.test(value) && !value.startsWith('data:image/')) {
          return res.status(400).json({ error: 'Avatar must be an https:// image URL or an uploaded image.' });
        }
        await client.user.setAvatar(value);
        changes.push('avatar updated');
      }
      if (typeof statusText === 'string') store.kvSet('bot:statusText', statusText.slice(0, 128));
      if (['Playing', 'Watching', 'Listening', 'Competing'].includes(activityType)) {
        store.kvSet('bot:activityType', activityType);
      }
      if (['online', 'idle', 'dnd', 'invisible'].includes(presence)) {
        store.kvSet('bot:presence', presence);
      }
      applyPresence();
      changes.push('status updated');
      return res.json({ ok: true, changes, username: client.user.username });
    } catch (err) {
      console.error('[GeekBot] identity update failed:', err.message);
      const hint = /rate|too many/i.test(err.message)
        ? ' Discord rate-limits username changes to about 2 per hour — wait and try again.'
        : '';
      return res.status(500).json({ error: `Update failed: ${err.message}.${hint}` });
    }
  });

  // ---------------- Pages ----------------
  // /            -> public website (showcase, stats, setup, support form)
  // /dashboard   -> admin dashboard (login with Discord)
  // /admin/tickets -> support ticket inbox (bot owner + granted roles)
  const publicDir = path.join(__dirname, '..', 'public');
  app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'site.html')));
  app.get('/dashboard', (req, res) => res.sendFile(path.join(publicDir, 'dashboard.html')));
  app.get('/admin/tickets', (req, res) => res.sendFile(path.join(publicDir, 'tickets.html')));
  app.get('/setup', (req, res) => res.redirect('/#setup'));
  app.get('/support', (req, res) => res.redirect('/#support'));
  app.use(express.static(publicDir, { index: false }));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
      return res.status(404).json({ error: 'Not found' });
    }
    return res.sendFile(path.join(publicDir, 'site.html'));
  });

  return app;
}

function startDashboard() {
  const app = createDashboard();
  app.listen(config.port, () => {
    console.log(`[GeekBot] Website + dashboard running at ${config.baseUrl} (port ${config.port})`);
    console.log(`[GeekBot]   Website:   ${config.baseUrl}/`);
    console.log(`[GeekBot]   Dashboard: ${config.baseUrl}/dashboard`);
  });
}

module.exports = { startDashboard, createDashboard, sanitizeSettings, inviteUrl, INVITE_PERMISSIONS, createTicketRoleChecker };
