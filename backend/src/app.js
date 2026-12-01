const express = require('express');
const cors = require('cors');
const config = require('./config');
const { initDatabase } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { sendError } = require('./middleware/auth');

const authRoutes = require('./routes/authRoutes');
const zonesRoutes = require('./routes/zonesRoutes');
const telemetryRoutes = require('./routes/telemetryRoutes');
const publicRoutes = require('./routes/publicRoutes');
const adminRoutes = require('./routes/adminRoutes');

function createApp(dbPath) {
  const db = initDatabase(dbPath);
  seedDatabase(db);

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (
          config.CORS_ORIGINS.includes('*') ||
          config.CORS_ORIGINS.includes(normalized) ||
          (!config.IS_PROD && normalized.endsWith('.vercel.app'))
        ) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({
      service: 'HydroRoot SmartDrip API',
      status: 'ok',
      environment: config.NODE_ENV,
      health: '/api/health',
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/zones', zonesRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', telemetryRoutes);
  app.use('/api', publicRoutes);

  app.use((err, _req, res, _next) => {
    console.error('Unhandled API Error:', err);
    return sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred.');
  });

  return app;
}

module.exports = { createApp };

