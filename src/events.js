'use strict';
const store = require('./db');
const { fillTemplate } = require('./defaults');
const { embed, levelFromXp, modLog, serverLog } = require('./util');

// Spam tracking: `${guildId}:${userId}` -> [timestamps]
const spamTracker = new Map();

function memberVars(member) {
  return {
    user: `<@${member.id}>`,
    username: member.user.username,
    server: member.guild.name,
    membercount: member.guild.memberCount,
  };
}

// ---------------- AutoMod ----------------
async function runAutomod(message, settings) {
  const cfg = settings.automod;
  if (!cfg.enabled) return false;
  if (message.member.permissions.has('ManageMessages')) return false; // mods are exempt
  if (cfg.ignoredChannels.includes(message.channelId)) return false;
  if (message.member.roles.cache.some((r) => cfg.ignoredRoles.includes(r.id))) return false;

  const content = message.content;
  const lower = content.toLowerCase();
  let violation = null;

  if (!violation && cfg.badWords.length) {
    const hit = cfg.badWords.find((w) => w && lower.includes(String(w).toLowerCase()));
    if (hit) violation = 'using a blocked word';
  }
  if (!violation && cfg.blockInvites && /(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\//i.test(content)) {
    violation = 'posting a Discord invite link';
  }
  if (!violation && cfg.blockLinks && /https?:\/\/\S+/i.test(content)) {
    violation = 'posting a link';
  }
  if (!violation && cfg.capsEnabled && content.length >= 10) {
    const letters = content.replace(/[^a-zA-Z]/g, '');
    if (letters.length >= 10) {
      const caps = letters.replace(/[^A-Z]/g, '').length;
      if ((caps / letters.length) * 100 >= cfg.capsPercent) violation = 'excessive caps';
    }
  }
  if (!violation && cfg.massMentions > 0) {
    const mentions = message.mentions.users.size + message.mentions.roles.size;
    if (mentions > cfg.massMentions) violation = 'mass mentioning';
  }
  if (!violation && cfg.spamEnabled) {
    const key = `${message.guildId}:${message.author.id}`;
    const now = Date.now();
    const windowMs = cfg.spamWindowSec * 1000;
    const recent = (spamTracker.get(key) || []).filter((t) => now - t < windowMs);
    recent.push(now);
    spamTracker.set(key, recent);
    if (recent.length > cfg.spamCount) {
      violation = 'spamming';
      spamTracker.set(key, []);
    }
  }

  if (!violation) return false;

  await message.delete().catch(() => {});
  const warning = await message.channel
    .send(`⚠️ <@${message.author.id}>, your message was removed for ${violation}.`)
    .catch(() => null);
  if (warning) setTimeout(() => warning.delete().catch(() => {}), 6000);

  if (cfg.action === 'warn') {
    store.addWarning(message.guildId, message.author.id, message.client.user.id, `AutoMod: ${violation}`);
  } else if (cfg.action === 'timeout') {
    await message.member.timeout(cfg.timeoutMinutes * 60000, `AutoMod: ${violation}`).catch(() => {});
  }
  await modLog(message.guild, '🤖 AutoMod action',
    `<@${message.author.id}> in <#${message.channelId}>: ${violation}\nAction: ${cfg.action}`);
  return true;
}

// ---------------- Leveling ----------------
async function runLeveling(message, settings) {
  const cfg = settings.leveling;
  if (!cfg.enabled) return;
  if (cfg.ignoredChannels.includes(message.channelId)) return;
  if (message.member.roles.cache.some((r) => cfg.ignoredRoles.includes(r.id))) return;

  const row = store.getXpRow(message.guildId, message.author.id);
  const now = Date.now();
  const messages = row.messages + 1;
  if (now - row.last_xp_at < cfg.cooldownSec * 1000) {
    store.setXpRow(message.guildId, message.author.id, row.xp, row.level, messages, row.last_xp_at);
    return;
  }
  const gain = Math.floor(Math.random() * (cfg.xpMax - cfg.xpMin + 1)) + cfg.xpMin;
  const newXp = row.xp + gain;
  const { level: newLevel } = levelFromXp(newXp);
  store.setXpRow(message.guildId, message.author.id, newXp, newLevel, messages, now);

  if (newLevel > row.level) {
    // Role rewards
    for (const reward of cfg.roleRewards || []) {
      if (reward.level <= newLevel && reward.roleId) {
        const role = message.guild.roles.cache.get(reward.roleId);
        if (role && !message.member.roles.cache.has(role.id)) {
          await message.member.roles.add(role).catch(() => {});
        }
      }
    }
    const text = fillTemplate(cfg.announceMessage, {
      user: `<@${message.author.id}>`,
      username: message.author.username,
      level: newLevel,
      server: message.guild.name,
    });
    const targetChannel = cfg.announceChannelId
      ? message.guild.channels.cache.get(cfg.announceChannelId)
      : message.channel;
    if (targetChannel && targetChannel.isTextBased()) {
      await targetChannel.send(text).catch(() => {});
    }
  }
}

// ---------------- Custom commands ----------------
async function runCustomCommand(message, settings) {
  const cfg = settings.customCommands;
  if (!cfg.enabled) return;
  const prefix = cfg.prefix || '!';
  if (!message.content.startsWith(prefix)) return;
  const trigger = message.content.slice(prefix.length).trim().split(/\s+/)[0].toLowerCase();
  if (!trigger) return;
  const cmd = store.getCustomCommand(message.guildId, trigger);
  if (!cmd) return;
  const text = fillTemplate(cmd.response, {
    user: `<@${message.author.id}>`,
    username: message.author.username,
    server: message.guild.name,
    membercount: message.guild.memberCount,
    channel: `<#${message.channelId}>`,
  });
  await message.channel.send(text).catch(() => {});
}

// ---------------- Register all event handlers ----------------
function registerEvents(client) {
  client.on('messageCreate', async (message) => {
    try {
      if (!message.guild || message.author.bot) return;
      const settings = store.getSettings(message.guildId);
      const removed = await runAutomod(message, settings);
      if (removed) return;
      await runCustomCommand(message, settings);
      await runLeveling(message, settings);
    } catch (err) {
      console.error('[GeekBot] messageCreate error:', err.message);
    }
  });

  client.on('guildMemberAdd', async (member) => {
    try {
      const settings = store.getSettings(member.guild.id);
      if (settings.welcome.autoRoleId) {
        const role = member.guild.roles.cache.get(settings.welcome.autoRoleId);
        if (role) await member.roles.add(role).catch(() => {});
      }
      if (settings.welcome.enabled && settings.welcome.channelId) {
        const channel = member.guild.channels.cache.get(settings.welcome.channelId);
        if (channel && channel.isTextBased()) {
          await channel.send(fillTemplate(settings.welcome.message, memberVars(member))).catch(() => {});
        }
      }
      if (settings.welcome.dmEnabled && settings.welcome.dmMessage) {
        await member.send(fillTemplate(settings.welcome.dmMessage, memberVars(member))).catch(() => {});
      }
      await serverLog(member.guild, 'memberJoin', '📥 Member joined',
        `<@${member.id}> (${member.user.tag}) joined. Member count: ${member.guild.memberCount}`);
    } catch (err) {
      console.error('[GeekBot] guildMemberAdd error:', err.message);
    }
  });

  client.on('guildMemberRemove', async (member) => {
    try {
      const settings = store.getSettings(member.guild.id);
      if (settings.goodbye.enabled && settings.goodbye.channelId) {
        const channel = member.guild.channels.cache.get(settings.goodbye.channelId);
        if (channel && channel.isTextBased()) {
          await channel.send(fillTemplate(settings.goodbye.message, {
            user: member.user.username,
            username: member.user.username,
            server: member.guild.name,
            membercount: member.guild.memberCount,
          })).catch(() => {});
        }
      }
      await serverLog(member.guild, 'memberLeave', '📤 Member left',
        `${member.user.tag} left. Member count: ${member.guild.memberCount}`);
    } catch (err) {
      console.error('[GeekBot] guildMemberRemove error:', err.message);
    }
  });

  client.on('messageDelete', async (message) => {
    try {
      if (!message.guild || (message.author && message.author.bot)) return;
      const author = message.author ? `<@${message.author.id}>` : 'Unknown';
      const content = message.content ? message.content.slice(0, 1000) : '(content not cached)';
      await serverLog(message.guild, 'messageDelete', '🗑️ Message deleted',
        `Author: ${author} in <#${message.channelId}>\n${content}`);
    } catch (err) {
      console.error('[GeekBot] messageDelete error:', err.message);
    }
  });

  client.on('messageUpdate', async (oldMessage, newMessage) => {
    try {
      if (!newMessage.guild || (newMessage.author && newMessage.author.bot)) return;
      if (oldMessage.content === newMessage.content) return;
      await serverLog(newMessage.guild, 'messageEdit', '✏️ Message edited',
        `Author: <@${newMessage.author.id}> in <#${newMessage.channelId}>\n` +
        `**Before:** ${(oldMessage.content || '(not cached)').slice(0, 500)}\n` +
        `**After:** ${(newMessage.content || '').slice(0, 500)}`);
    } catch (err) {
      console.error('[GeekBot] messageUpdate error:', err.message);
    }
  });

  client.on('guildMemberUpdate', async (oldMember, newMember) => {
    try {
      const added = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
      const removed = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));
      if (!added.size && !removed.size) return;
      const parts = [];
      if (added.size) parts.push(`Added: ${added.map((r) => `<@&${r.id}>`).join(' ')}`);
      if (removed.size) parts.push(`Removed: ${removed.map((r) => `<@&${r.id}>`).join(' ')}`);
      await serverLog(newMember.guild, 'roleChanges', '🎭 Roles changed',
        `<@${newMember.id}>\n${parts.join('\n')}`);
    } catch (err) {
      console.error('[GeekBot] guildMemberUpdate error:', err.message);
    }
  });

  // Reaction roles + starboard
  async function handleReaction(reaction, user, added) {
    try {
      if (user.bot) return;
      if (reaction.partial) await reaction.fetch().catch(() => null);
      const message = reaction.message;
      if (!message.guild) return;
      const settings = store.getSettings(message.guildId);
      const emojiKey = reaction.emoji.id || reaction.emoji.name;

      // Reaction roles
      if (settings.reactionRoles.enabled) {
        const panel = store.getPanelByMessage(message.id);
        if (panel && panel.guild_id === message.guildId) {
          const mapping = panel.mappings.find((m) => m.emoji === emojiKey || m.emoji === reaction.emoji.name);
          if (mapping) {
            const member = await message.guild.members.fetch(user.id).catch(() => null);
            if (member) {
              if (added) await member.roles.add(mapping.roleId).catch(() => {});
              else await member.roles.remove(mapping.roleId).catch(() => {});
            }
          }
          return;
        }
      }

      // Starboard
      const sb = settings.starboard;
      if (sb.enabled && sb.channelId && reaction.emoji.name === sb.emoji && message.channelId !== sb.channelId) {
        const count = reaction.count || 0;
        const existing = store.getStarboardEntry(message.guildId, message.id);
        const sbChannel = message.guild.channels.cache.get(sb.channelId);
        if (!sbChannel || !sbChannel.isTextBased()) return;
        if (count >= sb.threshold) {
          const e = embed(null, message.content || '(no text)')
            .setAuthor({ name: message.author ? message.author.username : 'Unknown', iconURL: message.author ? message.author.displayAvatarURL() : undefined })
            .addFields({ name: 'Source', value: `[Jump to message](${message.url})` })
            .setFooter({ text: `${sb.emoji} ${count} • #${message.channel.name}` })
            .setTimestamp(message.createdTimestamp);
          const image = message.attachments.find((a) => a.contentType && a.contentType.startsWith('image/'));
          if (image) e.setImage(image.url);
          if (existing) {
            const starMsg = await sbChannel.messages.fetch(existing.star_message_id).catch(() => null);
            if (starMsg) await starMsg.edit({ content: `${sb.emoji} **${count}** <#${message.channelId}>`, embeds: [e] }).catch(() => {});
            else {
              const sent = await sbChannel.send({ content: `${sb.emoji} **${count}** <#${message.channelId}>`, embeds: [e] });
              store.setStarboardEntry(message.guildId, message.id, sent.id);
            }
          } else {
            const sent = await sbChannel.send({ content: `${sb.emoji} **${count}** <#${message.channelId}>`, embeds: [e] });
            store.setStarboardEntry(message.guildId, message.id, sent.id);
          }
        } else if (existing) {
          const starMsg = await sbChannel.messages.fetch(existing.star_message_id).catch(() => null);
          if (starMsg) await starMsg.delete().catch(() => {});
          store.deleteStarboardEntry(message.guildId, message.id);
        }
      }
    } catch (err) {
      console.error('[GeekBot] reaction handler error:', err.message);
    }
  }

  // If a ticket channel is deleted by hand, close its DB record so the
  // opener is not stuck at their open-ticket limit forever.
  client.on('channelDelete', (channel) => {
    try {
      if (channel && channel.id) store.markGuildTicketChannelDeleted(channel.id);
    } catch (err) {
      console.error('[GeekBot] ticket channelDelete cleanup error:', err.message);
    }
  });

  client.on('messageReactionAdd', (reaction, user) => handleReaction(reaction, user, true));
  client.on('messageReactionRemove', (reaction, user) => handleReaction(reaction, user, false));
}

module.exports = { registerEvents };
