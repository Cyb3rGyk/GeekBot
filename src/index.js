'use strict';
const { warnMissing } = require('./config');
const { startBot } = require('./bot');
const { startDashboard } = require('./dashboard');

console.log('========================================');
console.log('  GeekBot — your free self-hosted bot');
console.log('========================================');
warnMissing();

// Dashboard first, so it is reachable even if the bot token is wrong.
startDashboard();
startBot();

process.on('unhandledRejection', (err) => {
  console.error('[GeekBot] Unhandled error (bot kept running):', err && err.message ? err.message : err);
});
