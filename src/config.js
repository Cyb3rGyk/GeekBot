'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const config = {
  token: process.env.DISCORD_TOKEN || '',
  clientId: process.env.CLIENT_ID || '',
  clientSecret: process.env.CLIENT_SECRET || '',
  sessionSecret: process.env.SESSION_SECRET || 'geekbot-dev-secret-change-me',
  port: parseInt(process.env.PORT, 10) || 3000,
  baseUrl: (process.env.BASE_URL || `http://localhost:${parseInt(process.env.PORT, 10) || 3000}`).replace(/\/+$/, ''),
  ownerId: process.env.BOT_OWNER_ID || '',
  twitchClientId: process.env.TWITCH_CLIENT_ID || '',
  twitchClientSecret: process.env.TWITCH_CLIENT_SECRET || '',
  // Optional: Discord webhook URL that gets pinged when a support ticket is submitted.
  supportWebhookUrl: process.env.SUPPORT_WEBHOOK_URL || '',
  // Set to 1 when running behind a reverse proxy (Caddy/nginx) so rate
  // limiting and logs see the visitor's real IP instead of the proxy's.
  trustProxy: ['1', 'true', 'yes'].includes(String(process.env.TRUST_PROXY || '').toLowerCase()),
};

function warnMissing() {
  const missing = [];
  if (!config.token || config.token.includes('paste-your')) missing.push('DISCORD_TOKEN');
  if (!config.clientId || config.clientId.includes('paste-your')) missing.push('CLIENT_ID');
  if (!config.clientSecret || config.clientSecret.includes('paste-your')) missing.push('CLIENT_SECRET');
  if (missing.length) {
    console.warn(`[GeekBot] WARNING: missing/placeholder values in .env: ${missing.join(', ')}`);
    console.warn('[GeekBot] The dashboard will still start, but the bot cannot log in to Discord until these are filled in. See README.md.');
  }
  if (config.sessionSecret === 'geekbot-dev-secret-change-me' || config.sessionSecret.includes('change-me')) {
    console.warn('[GeekBot] WARNING: SESSION_SECRET is still the default. Set a long random value in .env.');
  }
}

module.exports = { config, warnMissing };
