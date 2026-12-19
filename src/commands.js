'use strict';
const {
  SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const store = require('./db');
const { embed, levelFromXp, parseDuration, formatDuration, modLog } = require('./util');
const music = require('./music');
const tickets = require('./tickets');

// ---------------- Slash command definitions ----------------
function buildCommands() {
  const mod = PermissionFlagsBits.ModerateMembers;
  return [
    new SlashCommandBuilder().setName('ping').setDescription('Check if the bot is alive'),
    new SlashCommandBuilder().setName('rank').setDescription('Show your (or someone else\'s) level and XP')
      .addUserOption((o) => o.setName('user').setDescription('Whose rank to show')),
    new SlashCommandBuilder().setName('leaderboard').setDescription('Show the top 10 members by XP'),
    new SlashCommandBuilder().setName('userinfo').setDescription('Info about a member')
      .addUserOption((o) => o.setName('user').setDescription('The member')),
    new SlashCommandBuilder().setName('serverinfo').setDescription('Info about this server'),
    new SlashCommandBuilder().setName('avatar').setDescription('Show a member\'s avatar')
      .addUserOption((o) => o.setName('user').setDescription('The member')),
    new SlashCommandBuilder().setName('remind').setDescription('Set a reminder')
      .addStringOption((o) => o.setName('when').setDescription('e.g. 10m, 2h, 1d').setRequired(true))
      .addStringOption((o) => o.setName('text').setDescription('What to remind you about').setRequired(true)),
    new SlashCommandBuilder().setName('custom').setDescription('List this server\'s custom commands'),
    new SlashCommandBuilder().setName('birthday').setDescription('Set or remove your birthday')
      .addSubcommand((s) => s.setName('set').setDescription('Set your birthday')
        .addIntegerOption((o) => o.setName('month').setDescription('Month (1-12)').setRequired(true).setMinValue(1).setMaxValue(12))
        .addIntegerOption((o) => o.setName('day').setDescription('Day (1-31)').setRequired(true).setMinValue(1).setMaxValue(31)))
      .addSubcommand((s) => s.setName('remove').setDescription('Remove your birthday')),
    new SlashCommandBuilder().setName('poll').setDescription('Start a poll')
      .addStringOption((o) => o.setName('question').setDescription('The question').setRequired(true))
      .addStringOption((o) => o.setName('options').setDescription('Options separated by |  (2-5 options)').setRequired(true)),
    new SlashCommandBuilder().setName('giveaway').setDescription('Manage giveaways')
      .setDefaultMemberPermissions(mod)
      .addSubcommand((s) => s.setName('start').setDescription('Start a giveaway')
        .addStringOption((o) => o.setName('prize').setDescription('What is being given away').setRequired(true))
        .addStringOption((o) => o.setName('duration').setDescription('e.g. 1h, 2d').setRequired(true))
        .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners').setMinValue(1).setMaxValue(20)))
      .addSubcommand((s) => s.setName('end').setDescription('End a giveaway early')
        .addStringOption((o) => o.setName('message_id').setDescription('ID of the giveaway message').setRequired(true)))
      .addSubcommand((s) => s.setName('reroll').setDescription('Pick new winner(s) for an ended giveaway')
        .addStringOption((o) => o.setName('message_id').setDescription('ID of the giveaway message').setRequired(true))),
    new SlashCommandBuilder().setName('kick').setDescription('Kick a member')
      .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
      .addUserOption((o) => o.setName('user').setDescription('Member to kick').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason')),
    new SlashCommandBuilder().setName('ban').setDescription('Ban a member')
      .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
      .addUserOption((o) => o.setName('user').setDescription('Member to ban').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason')),
    new SlashCommandBuilder().setName('unban').setDescription('Unban a user by ID')
      .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
      .addStringOption((o) => o.setName('user_id').setDescription('The user ID to unban').setRequired(true)),
    new SlashCommandBuilder().setName('timeout').setDescription('Timeout (mute) a member')
      .setDefaultMemberPermissions(mod)
      .addUserOption((o) => o.setName('user').setDescription('Member to timeout').setRequired(true))
      .addStringOption((o) => o.setName('duration').setDescription('e.g. 10m, 1h, 1d').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason')),
    new SlashCommandBuilder().setName('warn').setDescription('Warn a member')
      .setDefaultMemberPermissions(mod)
      .addUserOption((o) => o.setName('user').setDescription('Member to warn').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true)),
    new SlashCommandBuilder().setName('warnings').setDescription('List a member\'s warnings')
      .setDefaultMemberPermissions(mod)
      .addUserOption((o) => o.setName('user').setDescription('The member').setRequired(true)),
    new SlashCommandBuilder().setName('clearwarnings').setDescription('Clear a member\'s warnings')
      .setDefaultMemberPermissions(mod)
      .addUserOption((o) => o.setName('user').setDescription('The member').setRequired(true)),
    new SlashCommandBuilder().setName('clear').setDescription('Bulk-delete recent messages')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addIntegerOption((o) => o.setName('amount').setDescription('How many (1-100)').setRequired(true).setMinValue(1).setMaxValue(100)),
    new SlashCommandBuilder().setName('slowmode').setDescription('Set channel slowmode (0 = off)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .addIntegerOption((o) => o.setName('seconds').setDescription('Seconds between messages').setRequired(true).setMinValue(0).setMaxValue(21600)),
    new SlashCommandBuilder().setName('play').setDescription('Play music (experimental — enable in dashboard)')
      .addStringOption((o) => o.setName('query').setDescription('Song name or YouTube URL').setRequired(true)),
    new SlashCommandBuilder().setName('skip').setDescription('Skip the current song'),
    new SlashCommandBuilder().setName('stop').setDescription('Stop music and leave voice'),
    new SlashCommandBuilder().setName('queue').setDescription('Show the music queue'),
    new SlashCommandBuilder().setName('ticket').setDescription('Open or manage a private support ticket')
      .addSubcommand((s) => s.setName('open').setDescription('Open a private ticket channel')
        .addStringOption((o) => o.setName('subject').setDescription('What do you need help with?').setMaxLength(200)))
      .addSubcommand((s) => s.setName('close').setDescription('Close this ticket channel')
        .addStringOption((o) => o.setName('reason').setDescription('Reason for closing').setMaxLength(500)))
      .addSubcommand((s) => s.setName('claim').setDescription('Claim this ticket (staff only)'))
      .addSubcommand((s) => s.setName('panel').setDescription('Post or refresh the ticket panel (admins only)')),
  ].map((c) => c.toJSON());
}

// ---------------- Poll state (in memory) ----------------
const polls = new Map(); // messageId -> { question, options, votes: Map(userId -> optionIndex) }

function pollEmbed(poll) {
  const counts = poll.options.map(() => 0);
  for (const idx of poll.votes.values()) counts[idx]++;
  const total = poll.votes.size;
  const lines = poll.options.map((opt, i) => {
    const pct = total ? Math.round((counts[i] / total) * 100) : 0;
    const bar = '█'.repeat(Math.round(pct / 10)).padEnd(10, '░');
    return `**${i + 1}. ${opt}**\n${bar} ${counts[i]} vote${counts[i] === 1 ? '' : 's'} (${pct}%)`;
  });
  return embed(`📊 ${poll.question}`, lines.join('\n\n')).setFooter({ text: `${total} total votes • Click a button to vote` });
}

async function handlePollButton(interaction) {
  const poll = polls.get(interaction.message.id);
  if (!poll) return interaction.reply({ content: 'This poll has ended (the bot restarted).', ephemeral: true });
  const idx = parseInt(interaction.customId.split(':')[1], 10);
  poll.votes.set(interaction.user.id, idx);
  await interaction.update({ embeds: [pollEmbed(poll)] });
}

// ---------------- Giveaway helpers (shared with tasks.js) ----------------
async function pickGiveawayWinners(client, giveaway) {
  const guild = client.guilds.cache.get(giveaway.guild_id);
  if (!guild) return null;
  const channel = guild.channels.cache.get(giveaway.channel_id);
  if (!channel || !channel.isTextBased()) return null;
  const message = await channel.messages.fetch(giveaway.message_id).catch(() => null);
  if (!message) return null;
  const reaction = message.reactions.cache.get('🎉');
  if (!reaction) return { message, winners: [] };
  const users = await reaction.users.fetch().catch(() => null);
  if (!users) return { message, winners: [] };
  const entrants = [...users.values()].filter((u) => !u.bot);
  const winners = [];
  const pool = [...entrants];
  while (winners.length < Math.min(giveaway.winners, pool.length)) {
    const i = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(i, 1)[0]);
  }
  return { message, winners };
}

async function finishGiveaway(client, giveaway) {
  store.markGiveawayEnded(giveaway.id);
  const result = await pickGiveawayWinners(client, giveaway);
  if (!result) return;
  const { message, winners } = result;
  const e = embed('🎉 Giveaway ended!', `Prize: **${giveaway.prize}**\n` +
    (winners.length
      ? `Winner${winners.length > 1 ? 's' : ''}: ${winners.map((w) => `<@${w.id}>`).join(', ')} — congratulations!`
      : 'Nobody entered, so there is no winner.'));
  await message.edit({ embeds: [e] }).catch(() => {});
  if (winners.length) {
    await message.channel.send(
      `🎉 ${winners.map((w) => `<@${w.id}>`).join(', ')} won **${giveaway.prize}**!`
    ).catch(() => {});
  }
}

// ---------------- Command handlers ----------------
async function handleCommand(interaction) {
  const { commandName, guild, user } = interaction;
  const settings = guild ? store.getSettings(guild.id) : null;

  switch (commandName) {
    case 'ping': {
      const sent = await interaction.reply({ content: 'Pinging…', fetchReply: true });
      const ms = sent.createdTimestamp - interaction.createdTimestamp;
      return interaction.editReply(`🏓 Pong! Round-trip: **${ms}ms** • Gateway: **${Math.round(interaction.client.ws.ping)}ms**`);
    }
    case 'rank': {
      if (!settings.leveling.enabled) return interaction.reply({ content: 'Leveling is disabled on this server.', ephemeral: true });
      const target = interaction.options.getUser('user') || user;
      const row = store.getXpRow(guild.id, target.id);
      const { level, intoLevel, neededForNext } = levelFromXp(row.xp);
      const rank = store.xpRank(guild.id, target.id);
      const bar = '█'.repeat(Math.round((intoLevel / neededForNext) * 10)).padEnd(10, '░');
      return interaction.reply({
        embeds: [embed(`🏆 ${target.username}'s rank`)
          .setThumbnail(target.displayAvatarURL())
          .addFields(
            { name: 'Level', value: String(level), inline: true },
            { name: 'Rank', value: `#${rank}`, inline: true },
            { name: 'Total XP', value: String(row.xp), inline: true },
            { name: 'Progress to next level', value: `${bar} ${intoLevel} / ${neededForNext} XP` },
            { name: 'Messages', value: String(row.messages), inline: true }
          )],
      });
    }
    case 'leaderboard': {
      if (!settings.leveling.enabled) return interaction.reply({ content: 'Leveling is disabled on this server.', ephemeral: true });
      const rows = store.leaderboard(guild.id, 10);
      if (!rows.length) return interaction.reply('Nobody has earned XP yet. Start chatting!');
      const lines = [];
      for (let i = 0; i < rows.length; i++) {
        const member = await guild.members.fetch(rows[i].user_id).catch(() => null);
        const name = member ? member.displayName : `Unknown (${rows[i].user_id})`;
        const { level } = levelFromXp(rows[i].xp);
        lines.push(`**${i + 1}.** ${name} — Level ${level} (${rows[i].xp} XP)`);
      }
      return interaction.reply({ embeds: [embed('🏆 Leaderboard', lines.join('\n'))] });
    }
    case 'userinfo': {
      const target = interaction.options.getUser('user') || user;
      const member = await guild.members.fetch(target.id).catch(() => null);
      const e = embed(`👤 ${target.username}`).setThumbnail(target.displayAvatarURL())
        .addFields(
          { name: 'User ID', value: target.id, inline: true },
          { name: 'Account created', value: `<t:${Math.floor(target.createdTimestamp / 1000)}:R>`, inline: true }
        );
      if (member) {
        e.addFields(
          { name: 'Joined server', value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true },
          { name: 'Roles', value: member.roles.cache.filter((r) => r.id !== guild.id).map((r) => `<@&${r.id}>`).join(' ') || 'None' }
        );
      }
      return interaction.reply({ embeds: [e] });
    }
    case 'serverinfo': {
      const e = embed(`🏠 ${guild.name}`)
        .setThumbnail(guild.iconURL() || null)
        .addFields(
          { name: 'Members', value: String(guild.memberCount), inline: true },
          { name: 'Channels', value: String(guild.channels.cache.size), inline: true },
          { name: 'Roles', value: String(guild.roles.cache.size), inline: true },
          { name: 'Owner', value: `<@${guild.ownerId}>`, inline: true },
          { name: 'Created', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:R>`, inline: true },
          { name: 'Boost level', value: String(guild.premiumTier), inline: true }
        );
      return interaction.reply({ embeds: [e] });
    }
    case 'avatar': {
      const target = interaction.options.getUser('user') || user;
      return interaction.reply({
        embeds: [embed(`🖼️ ${target.username}'s avatar`).setImage(target.displayAvatarURL({ size: 1024 }))],
      });
    }
    case 'remind': {
      const ms = parseDuration(interaction.options.getString('when', true));
      const text = interaction.options.getString('text', true);
      if (!ms || ms > 365 * 86400000) {
        return interaction.reply({ content: 'Use a duration like `10m`, `2h`, or `1d` (max 1 year).', ephemeral: true });
      }
      store.addReminder(user.id, guild ? guild.id : null, interaction.channelId, text, Date.now() + ms);
      return interaction.reply({ content: `⏰ Got it — I'll remind you in **${formatDuration(ms)}**: ${text}`, ephemeral: true });
    }
    case 'custom': {
      if (!settings.customCommands.enabled) return interaction.reply({ content: 'Custom commands are disabled on this server.', ephemeral: true });
      const list = store.listCustomCommands(guild.id);
      if (!list.length) return interaction.reply('No custom commands yet. An admin can add them in the dashboard.');
      const prefix = settings.customCommands.prefix || '!';
      return interaction.reply({
        embeds: [embed('🤖 Custom commands', list.map((c) => `\`${prefix}${c.trigger}\``).join(', '))],
      });
    }
    case 'birthday': {
      if (!settings.birthdays.enabled) return interaction.reply({ content: 'Birthdays are disabled on this server.', ephemeral: true });
      const sub = interaction.options.getSubcommand();
      if (sub === 'set') {
        const month = interaction.options.getInteger('month', true);
        const day = interaction.options.getInteger('day', true);
        const check = new Date(2024, month - 1, day);
        if (check.getMonth() !== month - 1 || check.getDate() !== day) {
          return interaction.reply({ content: 'That is not a real date.', ephemeral: true });
        }
        store.setBirthday(guild.id, user.id, month, day);
        return interaction.reply({ content: `🎂 Birthday saved: **${month}/${day}**. We'll celebrate in this server!`, ephemeral: true });
      }
      store.removeBirthday(guild.id, user.id);
      return interaction.reply({ content: 'Birthday removed.', ephemeral: true });
    }
    case 'poll': {
      if (!settings.polls.enabled) return interaction.reply({ content: 'Polls are disabled on this server.', ephemeral: true });
      const question = interaction.options.getString('question', true);
      const options = interaction.options.getString('options', true).split('|').map((s) => s.trim()).filter(Boolean);
      if (options.length < 2 || options.length > 5) {
        return interaction.reply({ content: 'Give 2–5 options separated by `|`, e.g. `Cats | Dogs | Birds`', ephemeral: true });
      }
      const poll = { question, options, votes: new Map() };
      const row = new ActionRowBuilder().addComponents(
        options.map((opt, i) =>
          new ButtonBuilder().setCustomId(`poll:${i}`).setLabel(opt.slice(0, 80)).setStyle(ButtonStyle.Primary))
      );
      const msg = await interaction.reply({ embeds: [pollEmbed(poll)], components: [row], fetchReply: true });
      polls.set(msg.id, poll);
      return undefined;
    }
    case 'giveaway': {
      if (!settings.giveaways.enabled) return interaction.reply({ content: 'Giveaways are disabled on this server.', ephemeral: true });
      const sub = interaction.options.getSubcommand();
      if (sub === 'start') {
        const prize = interaction.options.getString('prize', true);
        const ms = parseDuration(interaction.options.getString('duration', true));
        const winners = interaction.options.getInteger('winners') || 1;
        if (!ms || ms > 30 * 86400000) {
          return interaction.reply({ content: 'Use a duration like `1h` or `2d` (max 30 days).', ephemeral: true });
        }
        const endsAt = Date.now() + ms;
        const e = embed('🎉 GIVEAWAY 🎉',
          `Prize: **${prize}**\nReact with 🎉 to enter!\nWinners: **${winners}**\nEnds: <t:${Math.floor(endsAt / 1000)}:R>\nHosted by <@${user.id}>`);
        const msg = await interaction.reply({ embeds: [e], fetchReply: true });
        await msg.react('🎉').catch(() => {});
        store.createGiveaway(guild.id, interaction.channelId, msg.id, prize, winners, user.id, endsAt);
        return undefined;
      }
      const messageId = interaction.options.getString('message_id', true);
      const giveaway = store.getGiveawayByMessage(messageId);
      if (!giveaway || giveaway.guild_id !== guild.id) {
        return interaction.reply({ content: 'No giveaway found with that message ID.', ephemeral: true });
      }
      if (sub === 'end') {
        if (giveaway.ended) return interaction.reply({ content: 'That giveaway already ended. Use reroll instead.', ephemeral: true });
        await interaction.reply({ content: 'Ending giveaway…', ephemeral: true });
        await finishGiveaway(interaction.client, giveaway);
        return undefined;
      }
      // reroll
      await interaction.deferReply();
      const result = await pickGiveawayWinners(interaction.client, giveaway);
      if (!result || !result.winners.length) return interaction.editReply('No entrants to pick from.');
      return interaction.editReply(`🎉 Reroll! New winner${result.winners.length > 1 ? 's' : ''} for **${giveaway.prize}**: ${result.winners.map((w) => `<@${w.id}>`).join(', ')}`);
    }
    case 'kick':
    case 'ban':
    case 'timeout':
    case 'warn': {
      if (!settings.moderation.enabled) return interaction.reply({ content: 'Moderation commands are disabled on this server.', ephemeral: true });
      const target = interaction.options.getUser('user', true);
      const reason = interaction.options.getString('reason') || 'No reason given';
      const member = await guild.members.fetch(target.id).catch(() => null);
      if (target.id === user.id) return interaction.reply({ content: "You can't moderate yourself.", ephemeral: true });
      if (commandName === 'warn') {
        store.addWarning(guild.id, target.id, user.id, reason);
        const count = store.listWarnings(guild.id, target.id).length;
        target.send(`⚠️ You were warned in **${guild.name}**: ${reason} (warning #${count})`).catch(() => {});
        await modLog(guild, '⚠️ Member warned', `<@${target.id}> warned by <@${user.id}>\nReason: ${reason}\nTotal warnings: ${count}`);
        return interaction.reply(`⚠️ Warned <@${target.id}> (warning #${count}): ${reason}`);
      }
      if (!member) return interaction.reply({ content: 'That user is not in this server.', ephemeral: true });
      if (member.roles.highest.position >= interaction.member.roles.highest.position && guild.ownerId !== user.id) {
        return interaction.reply({ content: 'You cannot moderate someone with an equal or higher role.', ephemeral: true });
      }
      try {
        if (commandName === 'kick') {
          await member.kick(reason);
          await modLog(guild, '👢 Member kicked', `<@${target.id}> kicked by <@${user.id}>\nReason: ${reason}`);
          return interaction.reply(`👢 Kicked <@${target.id}>: ${reason}`);
        }
        if (commandName === 'ban') {
          await member.ban({ reason });
          await modLog(guild, '🔨 Member banned', `<@${target.id}> banned by <@${user.id}>\nReason: ${reason}`);
          return interaction.reply(`🔨 Banned <@${target.id}>: ${reason}`);
        }
        // timeout
        const ms = parseDuration(interaction.options.getString('duration', true));
        if (!ms || ms > 28 * 86400000) {
          return interaction.reply({ content: 'Use a duration like `10m`, `1h`, `1d` (max 28 days).', ephemeral: true });
        }
        await member.timeout(ms, reason);
        await modLog(guild, '🔇 Member timed out', `<@${target.id}> timed out for ${formatDuration(ms)} by <@${user.id}>\nReason: ${reason}`);
        return interaction.reply(`🔇 Timed out <@${target.id}> for **${formatDuration(ms)}**: ${reason}`);
      } catch (err) {
        return interaction.reply({ content: `Couldn't do that: ${err.message}. Check the bot's role is above theirs and it has permission.`, ephemeral: true });
      }
    }
    case 'unban': {
      const id = interaction.options.getString('user_id', true).trim();
      try {
        await guild.members.unban(id);
        await modLog(guild, '✅ Member unbanned', `<@${id}> unbanned by <@${user.id}>`);
        return interaction.reply(`✅ Unbanned <@${id}>.`);
      } catch {
        return interaction.reply({ content: 'Could not unban that ID — are they actually banned?', ephemeral: true });
      }
    }
    case 'warnings': {
      const target = interaction.options.getUser('user', true);
      const list = store.listWarnings(guild.id, target.id);
      if (!list.length) return interaction.reply(`<@${target.id}> has no warnings. 🎉`);
      const lines = list.map((w, i) => `**${i + 1}.** ${w.reason} — by <@${w.moderator_id}> <t:${Math.floor(w.created_at / 1000)}:R>`);
      return interaction.reply({ embeds: [embed(`⚠️ Warnings for ${target.username}`, lines.join('\n'))] });
    }
    case 'clearwarnings': {
      const target = interaction.options.getUser('user', true);
      store.clearWarnings(guild.id, target.id);
      return interaction.reply(`Cleared all warnings for <@${target.id}>.`);
    }
    case 'clear': {
      const amount = interaction.options.getInteger('amount', true);
      const deleted = await interaction.channel.bulkDelete(amount, true).catch(() => null);
      if (!deleted) return interaction.reply({ content: 'Could not delete messages (they may be older than 14 days).', ephemeral: true });
      await modLog(guild, '🧹 Messages cleared', `<@${user.id}> deleted ${deleted.size} messages in <#${interaction.channelId}>`);
      return interaction.reply({ content: `🧹 Deleted **${deleted.size}** messages.`, ephemeral: true });
    }
    case 'slowmode': {
      const seconds = interaction.options.getInteger('seconds', true);
      await interaction.channel.setRateLimitPerUser(seconds).catch(() => {});
      return interaction.reply(seconds === 0 ? 'Slowmode turned off.' : `🐌 Slowmode set to **${seconds}s**.`);
    }
    case 'play': return music.handlePlay(interaction);
    case 'skip': return music.handleSkip(interaction);
    case 'stop': return music.handleStop(interaction);
    case 'queue': return music.handleQueue(interaction);
    case 'ticket': {
      const sub = interaction.options.getSubcommand();
      try {
        if (sub === 'open') {
          await interaction.deferReply({ ephemeral: true });
          const { ticket, channel } = await tickets.openTicket({
            guild,
            user,
            member: interaction.member,
            subject: interaction.options.getString('subject') || '',
          });
          return interaction.editReply(`🎫 Your ticket is ready: <#${channel.id}> (ticket #${ticket.number}).`);
        }
        if (sub === 'panel') {
          if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild) &&
              !interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
            return interaction.reply({ content: 'Only server admins (Manage Server) can post the ticket panel.', ephemeral: true });
          }
          await interaction.deferReply({ ephemeral: true });
          const { channel } = await tickets.postTicketPanel(guild);
          return interaction.editReply(`🎫 Ticket panel posted/refreshed in <#${channel.id}>.`);
        }
        const ticket = store.getGuildTicketByChannel(interaction.channelId);
        if (!ticket || ticket.status !== 'open') {
          return interaction.reply({ content: 'Use this command inside an open ticket channel.', ephemeral: true });
        }
        if (sub === 'claim') {
          const settings = tickets.ticketSettings(guild.id);
          if (!settings.claimEnabled) {
            return interaction.reply({ content: 'Claiming is turned off for this server.', ephemeral: true });
          }
          if (!tickets.isTicketStaff(interaction.member, settings)) {
            return interaction.reply({ content: 'Only ticket staff can claim tickets.', ephemeral: true });
          }
          if (ticket.claimed_by) {
            return interaction.reply({ content: `This ticket is already claimed by <@${ticket.claimed_by}>.`, ephemeral: true });
          }
          const claimed = store.claimGuildTicket(ticket.id, user.id);
          if (!claimed) return interaction.reply({ content: 'Someone else just claimed this ticket.', ephemeral: true });
          return interaction.reply(`🙋 <@${user.id}> claimed ticket #${claimed.number}.`);
        }
        // close
        await interaction.deferReply({ ephemeral: true });
        const closed = await tickets.closeTicket({
          guild,
          channel: interaction.channel,
          closer: user,
          closerMember: interaction.member,
          reason: interaction.options.getString('reason') || '',
        });
        return interaction.editReply(`🔒 Ticket #${closed.number} closed. This channel will be deleted in a few seconds.`);
      } catch (err) {
        const message = err.message || 'Something went wrong with that ticket action.';
        if (interaction.deferred || interaction.replied) return interaction.editReply(message).catch(() => {});
        return interaction.reply({ content: message, ephemeral: true });
      }
    }
    default:
      return interaction.reply({ content: 'Unknown command.', ephemeral: true });
  }
}

module.exports = { buildCommands, handleCommand, handlePollButton, finishGiveaway };
