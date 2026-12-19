'use strict';
/**
 * OPTIONAL / EXPERIMENTAL music module.
 *
 * Music depends on extra packages (@discordjs/voice, play-dl, etc.) that are
 * listed as optionalDependencies. If they failed to install, or YouTube
 * changes something (it does this often), music commands simply reply that
 * music is unavailable — the rest of the bot keeps working.
 *
 * Enable it per-server in the dashboard (Music section).
 */
const store = require('./db');

let voice = null;
let playdl = null;
let loadError = null;

function loadDeps() {
  if (voice && playdl) return true;
  if (loadError) return false;
  try {
    voice = require('@discordjs/voice');
    playdl = require('play-dl');
    return true;
  } catch (err) {
    loadError = err;
    console.warn('[GeekBot] Music packages not available, music disabled:', err.message);
    return false;
  }
}

// guildId -> { connection, player, queue: [{title, url, requestedBy}], textChannel }
const sessions = new Map();

function musicEnabled(guildId) {
  return store.getSettings(guildId).music.enabled;
}

async function playNext(guildId) {
  const session = sessions.get(guildId);
  if (!session) return;
  const track = session.queue.shift();
  if (!track) {
    session.textChannel.send('🎵 Queue finished. Leaving voice channel.').catch(() => {});
    try { session.connection.destroy(); } catch { /* already gone */ }
    sessions.delete(guildId);
    return;
  }
  try {
    const stream = await playdl.stream(track.url);
    const resource = voice.createAudioResource(stream.stream, { inputType: stream.type });
    session.player.play(resource);
    session.current = track;
    session.textChannel.send(`🎶 Now playing: **${track.title}**`).catch(() => {});
  } catch (err) {
    console.error('[GeekBot] music stream failed:', err.message);
    session.textChannel.send(`⚠️ Couldn't play **${track.title}**, skipping.`).catch(() => {});
    playNext(guildId);
  }
}

async function handlePlay(interaction) {
  if (!musicEnabled(interaction.guildId)) {
    return interaction.reply({ content: '🎵 Music is disabled for this server. An admin can enable it in the dashboard.', ephemeral: true });
  }
  if (!loadDeps()) {
    return interaction.reply({ content: '🎵 Music packages are not installed on this bot. See the README music section.', ephemeral: true });
  }
  const member = interaction.member;
  const voiceChannel = member.voice && member.voice.channel;
  if (!voiceChannel) {
    return interaction.reply({ content: 'Join a voice channel first, then use /play.', ephemeral: true });
  }
  await interaction.deferReply();
  const query = interaction.options.getString('query', true);
  let track;
  try {
    if (/^https?:\/\//.test(query)) {
      const info = await playdl.video_basic_info(query);
      track = { title: info.video_details.title, url: info.video_details.url, requestedBy: interaction.user.id };
    } else {
      const results = await playdl.search(query, { source: { youtube: 'video' }, limit: 1 });
      if (!results.length) return interaction.editReply(`No results found for **${query}**.`);
      track = { title: results[0].title, url: results[0].url, requestedBy: interaction.user.id };
    }
  } catch (err) {
    console.error('[GeekBot] music search failed:', err.message);
    return interaction.editReply('⚠️ Music search failed. YouTube may be blocking requests right now — try again later.');
  }

  let session = sessions.get(interaction.guildId);
  if (!session) {
    const connection = voice.joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: interaction.guildId,
      adapterCreator: interaction.guild.voiceAdapterCreator,
    });
    const player = voice.createAudioPlayer();
    connection.subscribe(player);
    session = { connection, player, queue: [], textChannel: interaction.channel, current: null };
    sessions.set(interaction.guildId, session);
    player.on(voice.AudioPlayerStatus.Idle, () => playNext(interaction.guildId));
    player.on('error', (err) => {
      console.error('[GeekBot] music player error:', err.message);
      playNext(interaction.guildId);
    });
    session.queue.push(track);
    await interaction.editReply(`🎶 Added **${track.title}** — starting playback.`);
    playNext(interaction.guildId);
  } else {
    session.queue.push(track);
    await interaction.editReply(`🎶 Added to queue: **${track.title}** (position ${session.queue.length})`);
  }
}

async function handleSkip(interaction) {
  const session = sessions.get(interaction.guildId);
  if (!session) return interaction.reply({ content: 'Nothing is playing.', ephemeral: true });
  session.player.stop(); // triggers Idle -> next track
  return interaction.reply('⏭️ Skipped.');
}

async function handleStop(interaction) {
  const session = sessions.get(interaction.guildId);
  if (!session) return interaction.reply({ content: 'Nothing is playing.', ephemeral: true });
  session.queue = [];
  try { session.connection.destroy(); } catch { /* ignore */ }
  sessions.delete(interaction.guildId);
  return interaction.reply('⏹️ Stopped and left the voice channel.');
}

async function handleQueue(interaction) {
  const session = sessions.get(interaction.guildId);
  if (!session || (!session.current && !session.queue.length)) {
    return interaction.reply({ content: 'The queue is empty.', ephemeral: true });
  }
  const lines = [];
  if (session.current) lines.push(`▶️ Now: **${session.current.title}**`);
  session.queue.slice(0, 10).forEach((t, i) => lines.push(`${i + 1}. ${t.title}`));
  return interaction.reply(lines.join('\n'));
}

module.exports = { handlePlay, handleSkip, handleStop, handleQueue };
