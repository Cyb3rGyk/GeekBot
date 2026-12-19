'use strict';
const fs = require('fs');
const path = require('path');
const { mergeSettings } = require('./defaults');

// Uses Node's built-in SQLite (Node 22+). No native modules to compile.
let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch (err) {
  console.error('[GeekBot] This bot needs Node.js 22 or newer (built-in SQLite). You have ' + process.version);
  console.error('[GeekBot] Download the latest LTS from https://nodejs.org and try again.');
  process.exit(1);
}

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'geekbot.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS guild_settings (
    guild_id TEXT PRIMARY KEY,
    settings TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS xp (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 0,
    messages INTEGER NOT NULL DEFAULT 0,
    last_xp_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS warnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS custom_commands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    trigger TEXT NOT NULL,
    response TEXT NOT NULL,
    UNIQUE (guild_id, trigger)
  );
  CREATE TABLE IF NOT EXISTS reaction_panels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    mappings TEXT NOT NULL DEFAULT '[]'
  );
  CREATE TABLE IF NOT EXISTS giveaways (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    prize TEXT NOT NULL,
    winners INTEGER NOT NULL DEFAULT 1,
    host_id TEXT NOT NULL,
    ends_at INTEGER NOT NULL,
    ended INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS birthdays (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    month INTEGER NOT NULL,
    day INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    guild_id TEXT,
    channel_id TEXT NOT NULL,
    text TEXT NOT NULL,
    remind_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS starboard (
    guild_id TEXT NOT NULL,
    original_message_id TEXT NOT NULL,
    star_message_id TEXT NOT NULL,
    PRIMARY KEY (guild_id, original_message_id)
  );
  CREATE TABLE IF NOT EXISTS kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS guild_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL UNIQUE,
    opener_id TEXT NOT NULL,
    number INTEGER NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    claimed_by TEXT,
    welcome_message_id TEXT,
    created_at INTEGER NOT NULL,
    closed_at INTEGER,
    closed_by TEXT,
    close_reason TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_guild_tickets_open
    ON guild_tickets (guild_id, status, opener_id);
  CREATE TABLE IF NOT EXISTS support_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'general',
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
`);

// ---------- Settings (with in-memory cache; dashboard saves update it live) ----------
const settingsCache = new Map();

function getSettings(guildId) {
  if (settingsCache.has(guildId)) return settingsCache.get(guildId);
  const row = db.prepare('SELECT settings FROM guild_settings WHERE guild_id = ?').get(guildId);
  let parsed = null;
  if (row) {
    try { parsed = JSON.parse(row.settings); } catch { parsed = null; }
  }
  const settings = mergeSettings(parsed);
  settingsCache.set(guildId, settings);
  return settings;
}

function saveSettings(guildId, settings) {
  const merged = mergeSettings(settings);
  db.prepare(
    'INSERT INTO guild_settings (guild_id, settings) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET settings = excluded.settings'
  ).run(guildId, JSON.stringify(merged));
  settingsCache.set(guildId, merged);
  return merged;
}

function allGuildIdsWithSettings() {
  return db.prepare('SELECT guild_id FROM guild_settings').all().map((r) => r.guild_id);
}

// ---------- XP / leveling ----------
function getXpRow(guildId, userId) {
  return (
    db.prepare('SELECT * FROM xp WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ||
    { guild_id: guildId, user_id: userId, xp: 0, level: 0, messages: 0, last_xp_at: 0 }
  );
}

function setXpRow(guildId, userId, xp, level, messages, lastXpAt) {
  db.prepare(
    `INSERT INTO xp (guild_id, user_id, xp, level, messages, last_xp_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET xp = excluded.xp, level = excluded.level,
       messages = excluded.messages, last_xp_at = excluded.last_xp_at`
  ).run(guildId, userId, xp, level, messages, lastXpAt);
}

function leaderboard(guildId, limit = 10) {
  return db
    .prepare('SELECT * FROM xp WHERE guild_id = ? ORDER BY xp DESC LIMIT ?')
    .all(guildId, limit);
}

function xpRank(guildId, userId) {
  const row = db
    .prepare('SELECT COUNT(*) AS c FROM xp WHERE guild_id = ? AND xp > (SELECT COALESCE((SELECT xp FROM xp WHERE guild_id = ? AND user_id = ?), 0))')
    .get(guildId, guildId, userId);
  return row.c + 1;
}

function resetXp(guildId, userId) {
  if (userId) db.prepare('DELETE FROM xp WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  else db.prepare('DELETE FROM xp WHERE guild_id = ?').run(guildId);
}

// ---------- Warnings ----------
function addWarning(guildId, userId, moderatorId, reason) {
  const info = db
    .prepare('INSERT INTO warnings (guild_id, user_id, moderator_id, reason, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(guildId, userId, moderatorId, reason, Date.now());
  return Number(info.lastInsertRowid);
}

function listWarnings(guildId, userId) {
  return db
    .prepare('SELECT * FROM warnings WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC')
    .all(guildId, userId);
}

function clearWarnings(guildId, userId) {
  db.prepare('DELETE FROM warnings WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
}

// ---------- Custom commands ----------
function listCustomCommands(guildId) {
  return db.prepare('SELECT * FROM custom_commands WHERE guild_id = ? ORDER BY trigger').all(guildId);
}

function getCustomCommand(guildId, trigger) {
  return db
    .prepare('SELECT * FROM custom_commands WHERE guild_id = ? AND trigger = ?')
    .get(guildId, trigger.toLowerCase());
}

function upsertCustomCommand(guildId, trigger, response) {
  db.prepare(
    `INSERT INTO custom_commands (guild_id, trigger, response) VALUES (?, ?, ?)
     ON CONFLICT(guild_id, trigger) DO UPDATE SET response = excluded.response`
  ).run(guildId, trigger.toLowerCase(), response);
}

function deleteCustomCommand(guildId, id) {
  db.prepare('DELETE FROM custom_commands WHERE guild_id = ? AND id = ?').run(guildId, id);
}

// ---------- Reaction role panels ----------
function listPanels(guildId) {
  return db.prepare('SELECT * FROM reaction_panels WHERE guild_id = ? ORDER BY id DESC').all(guildId)
    .map((p) => ({ ...p, mappings: safeJson(p.mappings, []) }));
}

function getPanelByMessage(messageId) {
  const p = db.prepare('SELECT * FROM reaction_panels WHERE message_id = ?').get(messageId);
  return p ? { ...p, mappings: safeJson(p.mappings, []) } : null;
}

function createPanel(guildId, channelId, title, description, mappings) {
  const info = db
    .prepare('INSERT INTO reaction_panels (guild_id, channel_id, title, description, mappings) VALUES (?, ?, ?, ?, ?)')
    .run(guildId, channelId, title, description, JSON.stringify(mappings));
  return Number(info.lastInsertRowid);
}

function setPanelMessage(id, messageId) {
  db.prepare('UPDATE reaction_panels SET message_id = ? WHERE id = ?').run(messageId, id);
}

function deletePanel(guildId, id) {
  const p = db.prepare('SELECT * FROM reaction_panels WHERE guild_id = ? AND id = ?').get(guildId, id);
  db.prepare('DELETE FROM reaction_panels WHERE guild_id = ? AND id = ?').run(guildId, id);
  return p || null;
}

// ---------- Giveaways ----------
function createGiveaway(guildId, channelId, messageId, prize, winners, hostId, endsAt) {
  const info = db
    .prepare('INSERT INTO giveaways (guild_id, channel_id, message_id, prize, winners, host_id, ends_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(guildId, channelId, messageId, prize, winners, hostId, endsAt);
  return Number(info.lastInsertRowid);
}

function dueGiveaways(now) {
  return db.prepare('SELECT * FROM giveaways WHERE ended = 0 AND ends_at <= ?').all(now);
}

function getGiveawayByMessage(messageId) {
  return db.prepare('SELECT * FROM giveaways WHERE message_id = ?').get(messageId) || null;
}

function markGiveawayEnded(id) {
  db.prepare('UPDATE giveaways SET ended = 1 WHERE id = ?').run(id);
}

// ---------- Birthdays ----------
function setBirthday(guildId, userId, month, day) {
  db.prepare(
    `INSERT INTO birthdays (guild_id, user_id, month, day) VALUES (?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET month = excluded.month, day = excluded.day`
  ).run(guildId, userId, month, day);
}

function removeBirthday(guildId, userId) {
  db.prepare('DELETE FROM birthdays WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
}

function birthdaysOn(month, day) {
  return db.prepare('SELECT * FROM birthdays WHERE month = ? AND day = ?').all(month, day);
}

// ---------- Reminders ----------
function addReminder(userId, guildId, channelId, text, remindAt) {
  db.prepare('INSERT INTO reminders (user_id, guild_id, channel_id, text, remind_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, guildId, channelId, text, remindAt);
}

function dueReminders(now) {
  const rows = db.prepare('SELECT * FROM reminders WHERE remind_at <= ?').all(now);
  if (rows.length) db.prepare('DELETE FROM reminders WHERE remind_at <= ?').run(now);
  return rows;
}

// ---------- Starboard ----------
function getStarboardEntry(guildId, originalMessageId) {
  return db
    .prepare('SELECT * FROM starboard WHERE guild_id = ? AND original_message_id = ?')
    .get(guildId, originalMessageId) || null;
}

function setStarboardEntry(guildId, originalMessageId, starMessageId) {
  db.prepare(
    `INSERT INTO starboard (guild_id, original_message_id, star_message_id) VALUES (?, ?, ?)
     ON CONFLICT(guild_id, original_message_id) DO UPDATE SET star_message_id = excluded.star_message_id`
  ).run(guildId, originalMessageId, starMessageId);
}

function deleteStarboardEntry(guildId, originalMessageId) {
  db.prepare('DELETE FROM starboard WHERE guild_id = ? AND original_message_id = ?').run(guildId, originalMessageId);
}

// ---------- Key/value (bot identity, notification state, etc.) ----------
function kvGet(key, fallback = null) {
  const row = db.prepare('SELECT value FROM kv WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function kvSet(key, value) {
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}

// ---------- In-server Discord tickets (private channels) ----------
function nextGuildTicketNumber(guildId) {
  const key = `tickets:counter:${guildId}`;
  const next = (Number(kvGet(key, '0')) || 0) + 1;
  kvSet(key, String(next));
  return next;
}

function createGuildTicket({ guildId, channelId, openerId, number, subject = '' }) {
  const info = db.prepare(
    `INSERT INTO guild_tickets
       (guild_id, channel_id, opener_id, number, subject, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'open', ?)`
  ).run(guildId, channelId, openerId, number, subject, Date.now());
  return getGuildTicketById(Number(info.lastInsertRowid));
}

function getGuildTicketById(id) {
  return db.prepare('SELECT * FROM guild_tickets WHERE id = ?').get(id) || null;
}

function getGuildTicketByChannel(channelId) {
  return db.prepare('SELECT * FROM guild_tickets WHERE channel_id = ?').get(channelId) || null;
}

function countOpenGuildTickets(guildId, openerId = null) {
  if (openerId) {
    return db.prepare(
      "SELECT COUNT(*) AS c FROM guild_tickets WHERE guild_id = ? AND opener_id = ? AND status = 'open'"
    ).get(guildId, openerId).c;
  }
  return db.prepare(
    "SELECT COUNT(*) AS c FROM guild_tickets WHERE guild_id = ? AND status = 'open'"
  ).get(guildId).c;
}

function listOpenGuildTickets(guildId, openerId = null) {
  if (openerId) {
    return db.prepare(
      "SELECT * FROM guild_tickets WHERE guild_id = ? AND opener_id = ? AND status = 'open' ORDER BY number"
    ).all(guildId, openerId);
  }
  return db.prepare(
    "SELECT * FROM guild_tickets WHERE guild_id = ? AND status = 'open' ORDER BY number"
  ).all(guildId);
}

function setGuildTicketWelcomeMessage(id, messageId) {
  db.prepare('UPDATE guild_tickets SET welcome_message_id = ? WHERE id = ?').run(messageId, id);
}

function claimGuildTicket(id, userId) {
  const info = db.prepare(
    "UPDATE guild_tickets SET claimed_by = ? WHERE id = ? AND status = 'open' AND claimed_by IS NULL"
  ).run(userId, id);
  return info.changes > 0 ? getGuildTicketById(id) : null;
}

function closeGuildTicket(id, closedBy, reason = '') {
  const info = db.prepare(
    `UPDATE guild_tickets
        SET status = 'closed', closed_at = ?, closed_by = ?, close_reason = ?
      WHERE id = ? AND status = 'open'`
  ).run(Date.now(), closedBy, reason, id);
  return info.changes > 0 ? getGuildTicketById(id) : null;
}

function markGuildTicketChannelDeleted(channelId) {
  const ticket = getGuildTicketByChannel(channelId);
  if (!ticket || ticket.status !== 'open') return ticket;
  return closeGuildTicket(ticket.id, null, 'Ticket channel was deleted manually.');
}

// ---------- Support tickets (from the public website) ----------
function createTicket({ name, email, category, subject, message }) {
  const now = Date.now();
  const info = db
    .prepare(
      `INSERT INTO support_tickets (name, email, category, subject, message, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`
    )
    .run(name, email, category, subject, message, now, now);
  return Number(info.lastInsertRowid);
}

function listTickets(status = null) {
  if (status) {
    return db.prepare('SELECT * FROM support_tickets WHERE status = ? ORDER BY created_at DESC').all(status);
  }
  return db.prepare('SELECT * FROM support_tickets ORDER BY created_at DESC').all();
}

function getTicket(id) {
  return db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id) || null;
}

function setTicketStatus(id, status) {
  const info = db
    .prepare('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?')
    .run(status, Date.now(), id);
  return info.changes > 0;
}

function deleteTicket(id) {
  const info = db.prepare('DELETE FROM support_tickets WHERE id = ?').run(id);
  return info.changes > 0;
}

function safeJson(text, fallback) {
  try { return JSON.parse(text); } catch { return fallback; }
}

module.exports = {
  db,
  getSettings, saveSettings, allGuildIdsWithSettings,
  getXpRow, setXpRow, leaderboard, xpRank, resetXp,
  addWarning, listWarnings, clearWarnings,
  listCustomCommands, getCustomCommand, upsertCustomCommand, deleteCustomCommand,
  listPanels, getPanelByMessage, createPanel, setPanelMessage, deletePanel,
  createGiveaway, dueGiveaways, getGiveawayByMessage, markGiveawayEnded,
  setBirthday, removeBirthday, birthdaysOn,
  addReminder, dueReminders,
  getStarboardEntry, setStarboardEntry, deleteStarboardEntry,
  kvGet, kvSet, safeJson,
  nextGuildTicketNumber, createGuildTicket, getGuildTicketById,
  getGuildTicketByChannel, countOpenGuildTickets, listOpenGuildTickets,
  setGuildTicketWelcomeMessage, claimGuildTicket, closeGuildTicket,
  markGuildTicketChannelDeleted,
  createTicket, listTickets, getTicket, setTicketStatus, deleteTicket,
};
