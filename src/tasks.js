'use strict';
const store = require('./db');
const { fillTemplate } = require('./defaults');
const { embed } = require('./util');
const { config } = require('./config');
const { finishGiveaway } = require('./commands');

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ---------------- YouTube (RSS — no API key needed) ----------------
function parseYouTubeRss(xml) {
  // First <entry> is the newest upload.
  const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
  if (!entryMatch) return null;
  const entry = entryMatch[1];
  const videoId = (entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
  const title = (entry.match(/<title>([^<]*)<\/title>/) || [])[1] || 'New video';
  if (!videoId) return null;
  return {
    videoId,
    title: title.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'"),
    url: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

async function checkYouTube(client, guild, settings) {
  const cfg = settings.notifications;
  for (const channel of cfg.youtubeChannels || []) {
    if (!channel.id) continue;
    try {
      const res = await fetchWithTimeout(
        `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.id)}`,
        { headers: { 'User-Agent': USER_AGENT } }
      );
      if (!res.ok) continue;
      const latest = parseYouTubeRss(await res.text());
      if (!latest) continue;
      const key = `yt:${guild.id}:${channel.id}`;
      const seen = store.kvGet(key);
      if (seen === null) {
        // First check: just record, don't announce an old video.
        store.kvSet(key, latest.videoId);
      } else if (seen !== latest.videoId) {
        store.kvSet(key, latest.videoId);
        const announce = guild.channels.cache.get(cfg.announceChannelId);
        if (announce && announce.isTextBased()) {
          await announce.send(fillTemplate(cfg.youtubeMessage, {
            channel: channel.name || channel.id,
            title: latest.title,
            url: latest.url,
          })).catch(() => {});
        }
      }
    } catch (err) {
      console.warn(`[GeekBot] YouTube check failed for ${channel.id}:`, err.message);
    }
  }
}

// ---------------- Twitch (needs free API credentials in .env) ----------------
let twitchToken = null;
let twitchTokenExpires = 0;

async function getTwitchToken() {
  if (!config.twitchClientId || !config.twitchClientSecret) return null;
  if (twitchToken && Date.now() < twitchTokenExpires) return twitchToken;
  const res = await fetchWithTimeout('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.twitchClientId,
      client_secret: config.twitchClientSecret,
      grant_type: 'client_credentials',
    }),
  });
  if (!res.ok) throw new Error(`Twitch auth failed (${res.status})`);
  const data = await res.json();
  twitchToken = data.access_token;
  twitchTokenExpires = Date.now() + (data.expires_in - 300) * 1000;
  return twitchToken;
}

async function checkTwitch(client, guild, settings) {
  const cfg = settings.notifications;
  const names = (cfg.twitchChannels || []).map((n) => String(n).trim().toLowerCase()).filter(Boolean);
  if (!names.length) return;
  if (!config.twitchClientId || !config.twitchClientSecret) return; // optional feature, silently off
  try {
    const token = await getTwitchToken();
    if (!token) return;
    const params = names.map((n) => `user_login=${encodeURIComponent(n)}`).join('&');
    const res = await fetchWithTimeout(`https://api.twitch.tv/helix/streams?${params}`, {
      headers: { 'Client-Id': config.twitchClientId, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Twitch API ${res.status}`);
    const data = await res.json();
    const liveNow = new Map((data.data || []).map((s) => [s.user_login.toLowerCase(), s]));
    for (const name of names) {
      const key = `twitch:${guild.id}:${name}`;
      const wasLive = store.kvGet(key) === 'live';
      const stream = liveNow.get(name);
      if (stream && !wasLive) {
        store.kvSet(key, 'live');
        const announce = guild.channels.cache.get(cfg.announceChannelId);
        if (announce && announce.isTextBased()) {
          await announce.send(fillTemplate(cfg.twitchMessage, {
            channel: stream.user_name,
            title: stream.title || '',
            game: stream.game_name || '',
            url: `https://twitch.tv/${name}`,
          })).catch(() => {});
        }
      } else if (!stream && wasLive) {
        store.kvSet(key, 'offline');
      }
    }
  } catch (err) {
    console.warn('[GeekBot] Twitch check failed:', err.message);
  }
}

// ---------------- TikTok Live (UNOFFICIAL / best-effort) ----------------
// TikTok has no official public API for live status. This polls a public
// web endpoint that TikTok's own website uses. It may break or be blocked
// at any time — failures are logged and ignored, never crash the bot.
async function fetchTikTokLiveStatus(username) {
  const url = `https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=${encodeURIComponent(username)}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      Referer: `https://www.tiktok.com/@${username}`,
    },
  });
  if (!res.ok) throw new Error(`TikTok endpoint returned ${res.status}`);
  const data = await res.json().catch(() => null);
  if (!data || !data.data) return { live: false, title: '' };
  const d = data.data;
  // Shapes seen in the wild: data.liveRoom.status (2 = live),
  // data.user.roomId (non-empty when live), data.liveRoom.title.
  const status = d.liveRoom && typeof d.liveRoom.status !== 'undefined' ? d.liveRoom.status : null;
  const roomId = (d.user && d.user.roomId) || (d.liveRoom && d.liveRoom.roomId) || '';
  const title = (d.liveRoom && d.liveRoom.title) || '';
  const live = status === 2 || (status === null && Boolean(roomId) && roomId !== '0');
  return { live, title };
}

async function checkTikTok(client, guild, settings) {
  const cfg = settings.notifications;
  const usernames = (cfg.tiktokUsernames || [])
    .map((n) => String(n).trim().replace(/^@/, ''))
    .filter(Boolean);
  for (const username of usernames) {
    try {
      const { live, title } = await fetchTikTokLiveStatus(username);
      const key = `tiktok:${guild.id}:${username.toLowerCase()}`;
      const wasLive = store.kvGet(key) === 'live';
      if (live && !wasLive) {
        store.kvSet(key, 'live');
        const announce = guild.channels.cache.get(cfg.announceChannelId);
        if (announce && announce.isTextBased()) {
          const liveUrl = `https://www.tiktok.com/@${username}/live`;
          const text = fillTemplate(cfg.tiktokMessage, {
            username,
            title: title || '',
            url: liveUrl,
          });
          await announce.send({
            content: text,
            embeds: [embed(`🎵 @${username} is LIVE on TikTok`, title || 'Tap the link to watch!')
              .setURL(liveUrl)
              .setColor(0xfe2c55)],
          }).catch(() => {});
        }
      } else if (!live && wasLive) {
        store.kvSet(key, 'offline'); // reset so the next stream announces again
      }
    } catch (err) {
      // Best-effort feature: log quietly and move on.
      console.warn(`[GeekBot] TikTok check failed for @${username} (unofficial API, may be blocked):`, err.message);
    }
  }
}

// ---------------- Kick (UNOFFICIAL / best-effort) ----------------
// Kick's official API needs app approval/keys, so this polls the public
// channel endpoint Kick's own website uses. It may break or be blocked at
// any time — failures are logged and ignored, never crash the bot.
function parseKickLiveStatus(data) {
  if (!data || typeof data !== 'object') return { live: false, title: '' };
  const stream = data.livestream;
  if (!stream || typeof stream !== 'object') return { live: false, title: '' };
  // Shapes seen in the wild: livestream is null when offline; when live it
  // carries session_title and usually is_live: true.
  const live = stream.is_live === true || (stream.id != null && stream.is_live !== false);
  return { live, title: String(stream.session_title || stream.title || '') };
}

async function fetchKickLiveStatus(username) {
  const slug = String(username).trim().toLowerCase();
  const res = await fetchWithTimeout(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      Referer: `https://kick.com/${slug}`,
    },
  });
  if (!res.ok) throw new Error(`Kick endpoint returned ${res.status}`);
  const data = await res.json().catch(() => null);
  return parseKickLiveStatus(data);
}

async function checkKick(client, guild, settings) {
  const cfg = settings.notifications;
  const usernames = (cfg.kickUsernames || [])
    .map((n) => String(n).trim().replace(/^@/, ''))
    .filter(Boolean);
  for (const username of usernames) {
    try {
      const { live, title } = await fetchKickLiveStatus(username);
      const key = `kick:${guild.id}:${username.toLowerCase()}`;
      const wasLive = store.kvGet(key) === 'live';
      if (live && !wasLive) {
        store.kvSet(key, 'live');
        const announce = guild.channels.cache.get(cfg.announceChannelId);
        if (announce && announce.isTextBased()) {
          const liveUrl = `https://kick.com/${username}`;
          const text = fillTemplate(cfg.kickMessage, {
            username,
            title: title || '',
            url: liveUrl,
          });
          await announce.send({
            content: text,
            embeds: [embed(`🟢 ${username} is LIVE on Kick`, title || 'Tap the link to watch!')
              .setURL(liveUrl)
              .setColor(0x53fc18)],
          }).catch(() => {});
        }
      } else if (!live && wasLive) {
        store.kvSet(key, 'offline'); // reset so the next stream announces again
      }
    } catch (err) {
      // Best-effort feature: log quietly and move on. State is left as-is,
      // so a temporary error never causes a duplicate announcement.
      console.warn(`[GeekBot] Kick check failed for ${username} (unofficial API, may be blocked):`, err.message);
    }
  }
}

// ---------------- Scheduled jobs ----------------
function startTasks(client) {
  // Giveaways + reminders: every 30 seconds
  setInterval(async () => {
    try {
      for (const giveaway of store.dueGiveaways(Date.now())) {
        await finishGiveaway(client, giveaway).catch((err) =>
          console.error('[GeekBot] giveaway finish failed:', err.message));
      }
      for (const reminder of store.dueReminders(Date.now())) {
        const channel = client.channels.cache.get(reminder.channel_id);
        if (channel && channel.isTextBased()) {
          await channel.send(`⏰ <@${reminder.user_id}> Reminder: ${reminder.text}`).catch(() => {});
        } else {
          const user = await client.users.fetch(reminder.user_id).catch(() => null);
          if (user) await user.send(`⏰ Reminder: ${reminder.text}`).catch(() => {});
        }
      }
    } catch (err) {
      console.error('[GeekBot] task loop error:', err.message);
    }
  }, 30000);

  // Notifications (YouTube / Twitch / TikTok / Kick): every 3 minutes
  async function checkNotifications() {
    if (!client.isReady()) return;
    for (const guild of client.guilds.cache.values()) {
      try {
        const settings = store.getSettings(guild.id);
        if (!settings.notifications.enabled || !settings.notifications.announceChannelId) continue;
        await checkYouTube(client, guild, settings);
        await checkTwitch(client, guild, settings);
        await checkTikTok(client, guild, settings);
        await checkKick(client, guild, settings);
      } catch (err) {
        console.warn('[GeekBot] notification check error:', err.message);
      }
    }
  }
  setTimeout(checkNotifications, 20000);
  setInterval(checkNotifications, 3 * 60 * 1000);

  // Birthdays: check hourly, announce once per day per server
  async function checkBirthdays() {
    if (!client.isReady()) return;
    const now = new Date();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    const todayKey = `${now.getFullYear()}-${month}-${day}`;
    for (const row of store.birthdaysOn(month, day)) {
      try {
        const guild = client.guilds.cache.get(row.guild_id);
        if (!guild) continue;
        const settings = store.getSettings(row.guild_id);
        if (!settings.birthdays.enabled || !settings.birthdays.channelId) continue;
        const key = `birthday:${row.guild_id}:${row.user_id}:${todayKey}`;
        if (store.kvGet(key)) continue;
        store.kvSet(key, 'announced');
        const channel = guild.channels.cache.get(settings.birthdays.channelId);
        if (channel && channel.isTextBased()) {
          await channel.send(fillTemplate(settings.birthdays.message, {
            user: `<@${row.user_id}>`,
            server: guild.name,
          })).catch(() => {});
        }
      } catch (err) {
        console.warn('[GeekBot] birthday check error:', err.message);
      }
    }
  }
  setTimeout(checkBirthdays, 30000);
  setInterval(checkBirthdays, 60 * 60 * 1000);
}

module.exports = { startTasks, fetchTikTokLiveStatus, fetchKickLiveStatus, parseKickLiveStatus, parseYouTubeRss };
