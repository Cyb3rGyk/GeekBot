'use strict';
const {
  Client, GatewayIntentBits, Partials, REST, Routes, ActivityType,
} = require('discord.js');
const { config } = require('./config');
const store = require('./db');
const { registerEvents } = require('./events');
const { buildCommands, handleCommand, handlePollButton } = require('./commands');
const { handleTicketButton, BUTTON_PREFIX } = require('./tickets');
const { startTasks } = require('./tasks');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers, // privileged — enable in Developer Portal
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // privileged — enable in Developer Portal
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.GuildMember, Partials.User],
});

let botOnline = false;
function isBotOnline() {
  return botOnline && client.isReady();
}

// Register slash commands in one guild (guild commands appear instantly).
async function registerCommandsForGuild(guildId) {
  if (!config.token || !config.clientId) return;
  const rest = new REST({ version: '10' }).setToken(config.token);
  await rest.put(Routes.applicationGuildCommands(config.clientId, guildId), { body: buildCommands() });
}

// Apply saved presence/status from the dashboard.
function applyPresence() {
  if (!client.isReady()) return;
  const statusText = store.kvGet('bot:statusText', '');
  const activityType = store.kvGet('bot:activityType', 'Playing');
  const presence = store.kvGet('bot:presence', 'online');
  const typeMap = {
    Playing: ActivityType.Playing,
    Watching: ActivityType.Watching,
    Listening: ActivityType.Listening,
    Competing: ActivityType.Competing,
  };
  client.user.setPresence({
    status: ['online', 'idle', 'dnd', 'invisible'].includes(presence) ? presence : 'online',
    activities: statusText ? [{ name: statusText, type: typeMap[activityType] ?? ActivityType.Playing }] : [],
  });
}

client.once('ready', async () => {
  botOnline = true;
  console.log(`[GeekBot] Bot logged in as ${client.user.tag} — in ${client.guilds.cache.size} server(s).`);
  applyPresence();
  for (const guild of client.guilds.cache.values()) {
    try {
      await registerCommandsForGuild(guild.id);
    } catch (err) {
      console.error(`[GeekBot] Could not register commands in ${guild.name}:`, err.message);
    }
  }
  console.log('[GeekBot] Slash commands registered.');
});

client.on('guildCreate', async (guild) => {
  console.log(`[GeekBot] Joined server: ${guild.name}`);
  try {
    await registerCommandsForGuild(guild.id);
  } catch (err) {
    console.error('[GeekBot] Command registration failed:', err.message);
  }
});

client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isButton() && interaction.customId.startsWith('poll:')) {
      await handlePollButton(interaction);
      return;
    }
    if (interaction.isButton() && interaction.customId.startsWith(BUTTON_PREFIX)) {
      if (!interaction.guild) {
        await interaction.reply({ content: 'Tickets only work inside a server.', ephemeral: true });
        return;
      }
      await handleTicketButton(interaction);
      return;
    }
    if (!interaction.isChatInputCommand()) return;
    // Lifetime command counter shown on the public website's stats.
    try {
      store.kvSet('stats:commandsRun', String((Number(store.kvGet('stats:commandsRun', '0')) || 0) + 1));
    } catch { /* stats must never break commands */ }
    if (!interaction.guild) {
      await interaction.reply({ content: 'Please use commands inside a server.', ephemeral: true });
      return;
    }
    await handleCommand(interaction);
  } catch (err) {
    console.error('[GeekBot] interaction error:', err);
    const msg = { content: '⚠️ Something went wrong running that command.', ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.followUp(msg).catch(() => {});
    else await interaction.reply(msg).catch(() => {});
  }
});

registerEvents(client);
startTasks(client);

async function startBot() {
  if (!config.token || config.token.includes('paste-your')) {
    console.warn('[GeekBot] No bot token in .env — dashboard will run, bot stays offline. See README.md.');
    return;
  }
  try {
    await client.login(config.token);
  } catch (err) {
    botOnline = false;
    console.error('[GeekBot] Bot login failed:', err.message);
    console.error('[GeekBot] Check DISCORD_TOKEN in .env, and that Server Members + Message Content intents are enabled in the Developer Portal.');
    console.error('[GeekBot] The dashboard will still run so you can see the offline status.');
  }
}

module.exports = { client, startBot, isBotOnline, applyPresence };
