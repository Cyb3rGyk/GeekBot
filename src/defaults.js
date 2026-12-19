'use strict';

// Default per-server settings. Every module can be toggled in the dashboard.
const DEFAULT_SETTINGS = {
  leveling: {
    enabled: true,
    xpMin: 15,
    xpMax: 25,
    cooldownSec: 60,
    announceChannelId: '', // blank = announce in the channel where they leveled up
    announceMessage: 'GG {user}, you just reached level **{level}**! 🎉',
    ignoredChannels: [],
    ignoredRoles: [],
    roleRewards: [], // [{ level: 5, roleId: '123...' }]
  },
  welcome: {
    enabled: false,
    channelId: '',
    message: 'Welcome {user} to **{server}**! You are member #{membercount}. 👋',
    dmEnabled: false,
    dmMessage: 'Welcome to **{server}**, {user}! Glad to have you here.',
    autoRoleId: '',
  },
  goodbye: {
    enabled: false,
    channelId: '',
    message: '**{user}** has left {server}. We now have {membercount} members.',
  },
  automod: {
    enabled: false,
    badWords: [],
    blockInvites: true,
    blockLinks: false,
    spamEnabled: true,
    spamCount: 5, // messages...
    spamWindowSec: 5, // ...within this many seconds = spam
    capsEnabled: false,
    capsPercent: 70,
    massMentions: 0, // max @mentions per message, 0 = off
    action: 'delete', // delete | warn | timeout
    timeoutMinutes: 5,
    ignoredChannels: [],
    ignoredRoles: [],
  },
  moderation: {
    enabled: true,
    modLogChannelId: '',
  },
  tickets: {
    enabled: false,
    panelChannelId: '',
    panelMessageId: '',
    panelTitle: '🎫 Need help?',
    panelDescription: 'Click the button below to open a private ticket. A member of our staff team will help you there.',
    panelButtonLabel: 'Open a ticket',
    categoryId: '', // blank = create ticket channels at the top level
    staffRoleIds: [],
    welcomeMessage: 'Welcome {user}! This is ticket **#{ticket}**. Please describe what you need help with and a staff member will be with you shortly.',
    channelNameFormat: 'ticket-{number}',
    maxOpenPerUser: 1,
    logChannelId: '',
    dmOnClose: true,
    claimEnabled: true,
  },
  reactionRoles: { enabled: true },
  customCommands: {
    enabled: true,
    prefix: '!',
  },
  notifications: {
    enabled: false,
    announceChannelId: '',
    twitchChannels: [], // ['streamername']
    twitchMessage: '🔴 **{channel}** is live on Twitch! {title}\n{url}',
    youtubeChannels: [], // [{ id: 'UC...', name: 'Channel name' }]
    youtubeMessage: '📺 **{channel}** just uploaded a new video: **{title}**\n{url}',
    tiktokUsernames: [], // ['username'] without the @
    tiktokMessage: '🎵 **@{username}** is LIVE on TikTok! {title}\n{url}',
    kickUsernames: [], // ['username'] — the name in kick.com/username
    kickMessage: '🟢 **{username}** is LIVE on Kick! {title}\n{url}',
  },
  giveaways: { enabled: true },
  polls: { enabled: true },
  starboard: {
    enabled: false,
    channelId: '',
    emoji: '⭐',
    threshold: 3,
  },
  birthdays: {
    enabled: false,
    channelId: '',
    message: '🎂 Happy birthday {user}! Everyone wish them a great day!',
  },
  logging: {
    enabled: false,
    channelId: '',
    messageDelete: true,
    messageEdit: true,
    memberJoin: true,
    memberLeave: true,
    roleChanges: true,
  },
  music: { enabled: false },
};

// Deep-merge stored settings over defaults so new options appear automatically.
function mergeSettings(stored) {
  const out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  if (!stored || typeof stored !== 'object') return out;
  for (const [section, values] of Object.entries(stored)) {
    if (!out[section] || typeof values !== 'object' || values === null) continue;
    for (const [key, value] of Object.entries(values)) {
      if (key in out[section]) out[section][key] = value;
    }
  }
  return out;
}

// Replace {placeholders} in a message template.
function fillTemplate(template, vars) {
  return String(template || '').replace(/\{(\w+)\}/g, (match, key) =>
    key in vars ? String(vars[key]) : match
  );
}

module.exports = { DEFAULT_SETTINGS, mergeSettings, fillTemplate };
