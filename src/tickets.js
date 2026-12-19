'use strict';
const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle,
  ChannelType, PermissionFlagsBits,
} = require('discord.js');
const store = require('./db');
const { fillTemplate } = require('./defaults');
const { embed, formatDuration } = require('./util');

const BUTTON_PREFIX = 'geekbot:ticket:';
const openingLocks = new Set(); // `${guildId}:${userId}` while a channel is being created
const closingLocks = new Set(); // ticket ids currently closing

class TicketError extends Error {}

function ticketSettings(guildId) {
  return store.getSettings(guildId).tickets;
}

function sanitizeChannelName(format, username, number) {
  const safeUser = String(username || 'user')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'user';
  let name = String(format || 'ticket-{number}')
    .replace(/\{username\}/gi, safeUser)
    .replace(/\{number\}/gi, String(number))
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 100);
  if (!name) name = `ticket-${number}`;
  return name;
}

function canOpenMore(openCount, maxOpenPerUser) {
  const max = Math.max(1, Math.min(10, Number(maxOpenPerUser) || 1));
  return Number(openCount || 0) < max;
}

function isTicketStaff(member, settings) {
  if (!member) return false;
  if (member.permissions?.has?.(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions?.has?.(PermissionFlagsBits.ManageGuild)) return true;
  const staffRoleIds = settings?.staffRoleIds || [];
  return Boolean(member.roles?.cache?.some?.((role) => staffRoleIds.includes(role.id)));
}

function panelPayload(settings) {
  const e = embed(
    String(settings.panelTitle || '🎫 Need help?').slice(0, 256),
    String(settings.panelDescription || 'Click the button below to open a private ticket.').slice(0, 4096)
  );
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}open`)
      .setLabel(String(settings.panelButtonLabel || 'Open a ticket').slice(0, 80))
      .setEmoji('🎫')
      .setStyle(ButtonStyle.Primary)
  );
  return { embeds: [e], components: [row] };
}

function ticketButtons(ticket, settings) {
  const buttons = [];
  if (settings.claimEnabled && !ticket.claimed_by) {
    buttons.push(new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}claim:${ticket.id}`)
      .setLabel('Claim')
      .setEmoji('🙋')
      .setStyle(ButtonStyle.Secondary));
  }
  buttons.push(new ButtonBuilder()
    .setCustomId(`${BUTTON_PREFIX}close:${ticket.id}`)
    .setLabel('Close ticket')
    .setEmoji('🔒')
    .setStyle(ButtonStyle.Danger));
  return [new ActionRowBuilder().addComponents(buttons)];
}

function welcomePayload(ticket, settings, guild, opener) {
  const description = fillTemplate(settings.welcomeMessage, {
    user: `<@${opener.id}>`,
    username: opener.username,
    server: guild.name,
    ticket: ticket.number,
  });
  const e = embed(`🎫 Ticket #${ticket.number}`, description)
    .addFields(
      { name: 'Opened by', value: `<@${ticket.opener_id}>`, inline: true },
      { name: 'Claimed by', value: ticket.claimed_by ? `<@${ticket.claimed_by}>` : 'Not claimed yet', inline: true }
    )
    .setFooter({ text: 'Staff and the ticket opener can close this ticket.' })
    .setTimestamp(ticket.created_at);
  if (ticket.subject) e.addFields({ name: 'Subject', value: String(ticket.subject).slice(0, 1024) });
  const staffMentions = (settings.staffRoleIds || [])
    .filter((id) => guild.roles.cache.has(id))
    .map((id) => `<@&${id}>`);
  return {
    content: [`<@${opener.id}>`, ...staffMentions].join(' '),
    embeds: [e],
    components: ticketButtons(ticket, settings),
    allowedMentions: { users: [opener.id], roles: settings.staffRoleIds || [] },
  };
}

async function postTicketPanel(guild) {
  const settings = ticketSettings(guild.id);
  if (!settings.enabled) {
    throw new TicketError('Tickets are turned off for this server. Turn them on and save first.');
  }
  if (!settings.panelChannelId) {
    throw new TicketError('Choose a panel channel in the dashboard, save, then post the panel.');
  }
  const channel = guild.channels.cache.get(settings.panelChannelId);
  if (!channel || !channel.isTextBased()) {
    throw new TicketError('The chosen panel channel could not be found. Pick another channel and save.');
  }
  const me = guild.members.me;
  const perms = channel.permissionsFor(me);
  if (!perms?.has(PermissionFlagsBits.ViewChannel) || !perms?.has(PermissionFlagsBits.SendMessages)) {
    throw new TicketError(`I cannot post in #${channel.name}. Give the bot View Channel + Send Messages there.`);
  }

  let message = null;
  if (settings.panelMessageId) {
    message = await channel.messages.fetch(settings.panelMessageId).catch(() => null);
  }
  if (message) {
    await message.edit(panelPayload(settings));
  } else {
    message = await channel.send(panelPayload(settings));
    const all = store.getSettings(guild.id);
    all.tickets.panelMessageId = message.id;
    store.saveSettings(guild.id, all);
  }
  return { channel, message, openCount: store.countOpenGuildTickets(guild.id) };
}

async function openTicket({ guild, user, member, subject = '' }) {
  const settings = ticketSettings(guild.id);
  if (!settings.enabled) {
    throw new TicketError('Tickets are turned off on this server.');
  }
  const lockKey = `${guild.id}:${user.id}`;
  if (openingLocks.has(lockKey)) {
    throw new TicketError('Your ticket is already being created — give it a second.');
  }
  openingLocks.add(lockKey);
  let channel = null;
  try {
    const openCount = store.countOpenGuildTickets(guild.id, user.id);
    if (!canOpenMore(openCount, settings.maxOpenPerUser)) {
      const existing = store.listOpenGuildTickets(guild.id, user.id);
      const links = existing.map((t) => `<#${t.channel_id}>`).join(', ');
      throw new TicketError(
        `You already have ${openCount} open ticket${openCount === 1 ? '' : 's'} here (${links}). ` +
        'Please use that ticket or close it before opening another.'
      );
    }

    const me = guild.members.me;
    if (!me?.permissions?.has(PermissionFlagsBits.ManageChannels)) {
      throw new TicketError('I need the **Manage Channels** permission to create ticket channels. Ask a server admin to grant it (or re-invite the bot).');
    }

    let parent = null;
    if (settings.categoryId) {
      parent = guild.channels.cache.get(settings.categoryId);
      if (!parent || parent.type !== ChannelType.GuildCategory) {
        throw new TicketError('The configured ticket category no longer exists. Ask an admin to pick a new category in the dashboard.');
      }
      if (parent.children.cache.size >= 50) {
        throw new TicketError('That ticket category is full (Discord allows 50 channels per category). Ask staff to close some tickets.');
      }
    }

    const number = store.nextGuildTicketNumber(guild.id);
    const name = sanitizeChannelName(settings.channelNameFormat, user.username, number);
    const allow = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.AttachFiles,
      PermissionFlagsBits.EmbedLinks,
    ];
    const overwrites = [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: user.id, allow },
      {
        id: me.id,
        allow: [...allow, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages],
      },
    ];
    for (const roleId of settings.staffRoleIds || []) {
      if (guild.roles.cache.has(roleId)) overwrites.push({ id: roleId, allow });
    }

    channel = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: parent ? parent.id : undefined,
      topic: `Ticket #${number} • Opened by ${user.username} (${user.id})`,
      permissionOverwrites: overwrites,
      reason: `GeekBot ticket #${number} opened by ${user.tag || user.username}`,
    });

    const ticket = store.createGuildTicket({
      guildId: guild.id,
      channelId: channel.id,
      openerId: user.id,
      number,
      subject: String(subject || '').trim().slice(0, 200),
    });
    const welcome = await channel.send(welcomePayload(ticket, settings, guild, user));
    store.setGuildTicketWelcomeMessage(ticket.id, welcome.id);
    return { ticket: store.getGuildTicketById(ticket.id), channel };
  } catch (err) {
    if (channel) await channel.delete('GeekBot ticket creation failed').catch(() => {});
    if (err instanceof TicketError) throw err;
    console.error('[GeekBot] ticket open failed:', err.message);
    throw new TicketError(`Could not create your ticket: ${err.message}`);
  } finally {
    openingLocks.delete(lockKey);
  }
}

function formatTranscript({ ticket, guildName, messages, closedByTag = '', reason = '' }) {
  const lines = [
    `GeekBot ticket transcript`,
    `Server: ${guildName}`,
    `Ticket: #${ticket.number} (ID ${ticket.id})`,
    `Opened by: ${ticket.opener_id}`,
    `Claimed by: ${ticket.claimed_by || 'nobody'}`,
    `Opened: ${new Date(ticket.created_at).toISOString()}`,
    `Closed: ${ticket.closed_at ? new Date(ticket.closed_at).toISOString() : new Date().toISOString()}`,
    `Closed by: ${closedByTag || ticket.closed_by || 'unknown'}`,
    `Reason: ${reason || ticket.close_reason || 'No reason given'}`,
    '',
    '----------------------------------------',
    '',
  ];
  for (const message of messages) {
    const when = new Date(message.createdTimestamp || message.created_at || Date.now()).toISOString();
    const author = message.author?.tag || message.author?.username || message.author_id || 'Unknown';
    const content = message.content || '';
    lines.push(`[${when}] ${author}: ${content}`);
    const attachments = message.attachments
      ? [...(message.attachments.values ? message.attachments.values() : message.attachments)]
      : [];
    for (const attachment of attachments) {
      if (attachment?.url) lines.push(`  Attachment: ${attachment.url}`);
    }
    const embeds = message.embeds || [];
    for (const e of embeds) {
      const title = e.title || e.data?.title;
      const description = e.description || e.data?.description;
      if (title || description) lines.push(`  [Embed] ${[title, description].filter(Boolean).join(' — ')}`);
    }
  }
  if (!messages.length) lines.push('(No messages were found in the ticket channel.)');
  return lines.join('\n');
}

async function fetchTranscriptMessages(channel, limit = 500) {
  const collected = [];
  let before;
  while (collected.length < limit) {
    const batch = await channel.messages.fetch({ limit: Math.min(100, limit - collected.length), before })
      .catch(() => null);
    if (!batch || batch.size === 0) break;
    const rows = [...batch.values()];
    collected.push(...rows);
    before = rows[rows.length - 1].id;
    if (batch.size < 100) break;
  }
  return collected.reverse();
}

async function closeTicket({ guild, channel, closer, closerMember, reason = '' }) {
  const ticket = store.getGuildTicketByChannel(channel.id);
  if (!ticket || ticket.guild_id !== guild.id) {
    throw new TicketError('This channel is not an open GeekBot ticket.');
  }
  if (ticket.status !== 'open') throw new TicketError('This ticket is already closed.');
  if (closingLocks.has(ticket.id)) throw new TicketError('This ticket is already closing.');

  const settings = ticketSettings(guild.id);
  const isOpener = closer.id === ticket.opener_id;
  if (!isOpener && !isTicketStaff(closerMember, settings)) {
    throw new TicketError('Only the ticket opener or ticket staff can close this ticket.');
  }

  closingLocks.add(ticket.id);
  try {
    const messages = await fetchTranscriptMessages(channel).catch(() => []);
    const closed = store.closeGuildTicket(ticket.id, closer.id, String(reason || '').trim().slice(0, 500));
    if (!closed) throw new TicketError('This ticket is already closed.');

    const transcriptText = formatTranscript({
      ticket: closed,
      guildName: guild.name,
      messages,
      closedByTag: closer.tag || closer.username,
      reason,
    });
    const attachment = new AttachmentBuilder(Buffer.from(transcriptText, 'utf8'), {
      name: `ticket-${closed.number}-transcript.txt`,
    });
    const duration = formatDuration(Math.max(0, (closed.closed_at || Date.now()) - closed.created_at));

    if (settings.logChannelId) {
      const logChannel = guild.channels.cache.get(settings.logChannelId);
      if (logChannel?.isTextBased()) {
        const e = embed(`🎫 Ticket #${closed.number} closed`)
          .addFields(
            { name: 'Opened by', value: `<@${closed.opener_id}>`, inline: true },
            { name: 'Closed by', value: `<@${closer.id}>`, inline: true },
            { name: 'Claimed by', value: closed.claimed_by ? `<@${closed.claimed_by}>` : 'Nobody', inline: true },
            { name: 'Duration', value: duration, inline: true },
            { name: 'Messages', value: String(messages.length), inline: true },
            { name: 'Reason', value: String(reason || 'No reason given').slice(0, 1024) }
          )
          .setTimestamp(closed.closed_at);
        if (closed.subject) e.addFields({ name: 'Subject', value: closed.subject.slice(0, 1024) });
        await logChannel.send({ embeds: [e], files: [attachment] }).catch((err) => {
          console.error('[GeekBot] ticket transcript log failed:', err.message);
        });
      }
    }

    if (settings.dmOnClose) {
      const opener = await guild.client.users.fetch(closed.opener_id).catch(() => null);
      if (opener) {
        const dmAttachment = new AttachmentBuilder(Buffer.from(transcriptText, 'utf8'), {
          name: `ticket-${closed.number}-transcript.txt`,
        });
        await opener.send({
          embeds: [embed(`🎫 Ticket #${closed.number} closed`,
            `Your ticket in **${guild.name}** was closed by <@${closer.id}>.\n` +
            `Reason: ${reason || 'No reason given'}\nDuration: ${duration}`)],
          files: [dmAttachment],
        }).catch(() => {});
      }
    }

    await channel.send('🔒 This ticket is closed. The channel will be deleted in 5 seconds.').catch(() => {});
    setTimeout(() => {
      channel.delete(`GeekBot ticket #${closed.number} closed`).catch(() => {});
    }, 5000);
    return closed;
  } finally {
    closingLocks.delete(ticket.id);
  }
}

async function claimTicket(interaction, ticketId) {
  const ticket = store.getGuildTicketById(ticketId);
  if (!ticket || ticket.guild_id !== interaction.guildId || ticket.status !== 'open') {
    return interaction.reply({ content: 'This ticket is no longer open.', ephemeral: true });
  }
  const settings = ticketSettings(interaction.guildId);
  if (!settings.claimEnabled) {
    return interaction.reply({ content: 'Claiming is turned off for this server.', ephemeral: true });
  }
  if (!isTicketStaff(interaction.member, settings)) {
    return interaction.reply({ content: 'Only ticket staff can claim tickets.', ephemeral: true });
  }
  if (ticket.claimed_by) {
    return interaction.reply({ content: `This ticket is already claimed by <@${ticket.claimed_by}>.`, ephemeral: true });
  }
  const claimed = store.claimGuildTicket(ticket.id, interaction.user.id);
  if (!claimed) {
    return interaction.reply({ content: 'Someone else just claimed this ticket.', ephemeral: true });
  }
  const opener = await interaction.client.users.fetch(claimed.opener_id).catch(() => ({ id: claimed.opener_id, username: 'member' }));
  if (claimed.welcome_message_id) {
    const welcome = await interaction.channel.messages.fetch(claimed.welcome_message_id).catch(() => null);
    if (welcome) {
      const payload = welcomePayload(claimed, settings, interaction.guild, opener);
      await welcome.edit({ embeds: payload.embeds, components: payload.components }).catch(() => {});
    }
  }
  return interaction.reply(`🙋 <@${interaction.user.id}> claimed ticket #${claimed.number}.`);
}

async function handleTicketButton(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[2];
  const ticketId = Number(parts[3] || 0);

  if (action === 'open') {
    await interaction.deferReply({ ephemeral: true });
    try {
      const { ticket, channel } = await openTicket({
        guild: interaction.guild,
        user: interaction.user,
        member: interaction.member,
      });
      return interaction.editReply(`🎫 Your ticket is ready: <#${channel.id}> (ticket #${ticket.number}).`);
    } catch (err) {
      return interaction.editReply(err.message);
    }
  }

  if (action === 'claim') return claimTicket(interaction, ticketId);

  if (action === 'close') {
    const ticket = store.getGuildTicketById(ticketId);
    if (!ticket || ticket.status !== 'open' || ticket.channel_id !== interaction.channelId) {
      return interaction.reply({ content: 'This ticket is no longer open.', ephemeral: true });
    }
    const settings = ticketSettings(interaction.guildId);
    if (interaction.user.id !== ticket.opener_id && !isTicketStaff(interaction.member, settings)) {
      return interaction.reply({ content: 'Only the ticket opener or ticket staff can close this ticket.', ephemeral: true });
    }
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}confirm-close:${ticket.id}`)
        .setLabel('Yes, close it')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`${BUTTON_PREFIX}cancel-close:${ticket.id}`)
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({
      content: `Close ticket #${ticket.number}? The channel will be deleted${settings.logChannelId ? ' and a transcript saved to the log channel' : ''}.`,
      components: [row],
      ephemeral: true,
    });
  }

  if (action === 'cancel-close') {
    return interaction.update({ content: 'Ticket left open.', components: [] });
  }

  if (action === 'confirm-close') {
    await interaction.deferUpdate().catch(() => {});
    try {
      const closed = await closeTicket({
        guild: interaction.guild,
        channel: interaction.channel,
        closer: interaction.user,
        closerMember: interaction.member,
      });
      return interaction.editReply({
        content: `🔒 Ticket #${closed.number} closed. This channel will be deleted in a few seconds.`,
        components: [],
      }).catch(() => {});
    } catch (err) {
      return interaction.editReply({ content: err.message, components: [] }).catch(() => {});
    }
  }

  return interaction.reply({ content: 'Unknown ticket action.', ephemeral: true });
}

module.exports = {
  BUTTON_PREFIX,
  TicketError,
  ticketSettings,
  sanitizeChannelName,
  canOpenMore,
  isTicketStaff,
  panelPayload,
  postTicketPanel,
  openTicket,
  closeTicket,
  formatTranscript,
  handleTicketButton,
};
