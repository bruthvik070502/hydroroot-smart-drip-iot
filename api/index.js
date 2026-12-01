const os = require('os');
const path = require('path');
const { createApp } = require('../backend/src/app');

// Vercel Linux uses /tmp; os.tmpdir() works cross-platform cleanly
const dbPath = process.env.DB_PATH || (process.env.VERCEL ? path.join(os.tmpdir(), 'irrigation.db') : undefined);
const app = createApp(dbPath);

module.exports = app;
