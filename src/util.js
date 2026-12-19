'use strict';
const { EmbedBuilder } = require('discord.js');
const store = require('./db');

const COLOR = 0x5865f2; // Discord blurple

function embed(title, description) {
  const e = new EmbedBuilder().setColor(COLOR);
  if (title) e.setTitle(title);
  if (description) e.setDescription(description);
  return e;
}

// MEE6-style leveling curve: XP needed to go from level L to L+1.
function xpForNextLevel(level) {
  return 5 * level * level + 50 * level + 100;
}

function levelFromXp(totalXp) {
  let level = 0;
  let remaining = totalXp;
  while (remaining >= xpForNextLevel(level)) {
    remaining -= xpForNextLevel(level);
    level++;
  }
  return { level, intoLevel: remaining, neededForNext: xpForNextLevel(level) };
}

// Parse "10m", "2h", "1d", "30s", "1h30m" into milliseconds. Returns null if invalid.
function parseDuration(text) {
  if (!text) return null;
  const matches = String(text).toLowerCase().matchAll(/(\d+)\s*(d|h|m|s)/g);
  let total = 0;
  let found = false;
  for (const [, num, unit] of matches) {
    found = true;
    const n = parseInt(num, 10);
    total += n * { d: 86400000, h: 3600000, m: 60000, s: 1000 }[unit];
  }
  return found && total > 0 ? total : null;
}

function formatDuration(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'}`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'}`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'}`;
}

// Post to the server's mod-log channel if one is configured.
async function modLog(guild, title, description) {
  try {
    const settings = store.getSettings(guild.id);
    const channelId = settings.moderation.modLogChannelId;
    if (!channelId) return;
    const channel = guild.channels.cache.get(channelId);
    if (channel && channel.isTextBased()) {
      await channel.send({ embeds: [embed(title, description).setTimestamp()] });
    }
  } catch (err) {
    console.error('[GeekBot] mod-log failed:', err.message);
  }
}

// Post to the server's logging channel if enabled.
async function serverLog(guild, kind, title, description) {
  try {
    const settings = store.getSettings(guild.id);
    if (!settings.logging.enabled || !settings.logging.channelId) return;
    if (kind && settings.logging[kind] === false) return;
    const channel = guild.channels.cache.get(settings.logging.channelId);
    if (channel && channel.isTextBased()) {
      await channel.send({ embeds: [embed(title, description).setTimestamp()] });
    }
  } catch (err) {
    console.error('[GeekBot] server log failed:', err.message);
  }
}

module.exports = { COLOR, embed, xpForNextLevel, levelFromXp, parseDuration, formatDuration, modLog, serverLog };
