const fs = require('fs');
const path = require('path');

// Load backend/.env in local/dev environments if present
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const isProd = process.env.NODE_ENV === 'production';

function requireOrDevFallback(name, devFallback) {
  const val = process.env[name];
  if (val && val.trim().length > 0) return val.trim();
  if (isProd) {
    throw new Error(`Missing required production environment variable: ${name}`);
  }
  return devFallback;
}

const rawCors = process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000';
const corsOrigins = rawCors
  .split(',')
  .map(o => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

module.exports = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  IS_PROD: isProd,
  PORT: Number(process.env.PORT || 8000),
  JWT_SECRET: requireOrDevFallback('JWT_SECRET', 'hydroroot-dev-secret-change-in-production-64char'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '24h',
  DEVICE_API_KEY: requireOrDevFallback('DEVICE_API_KEY', 'hydroroot-esp32-key'),
  DB_PATH: process.env.DB_PATH || path.join(__dirname, '..', 'data', 'irrigation.db'),
  CORS_ORIGINS: corsOrigins,
  ADMIN_EMAIL: requireOrDevFallback('ADMIN_EMAIL', 'admin@hydroroot.io').toLowerCase(),
  ADMIN_PASSWORD: requireOrDevFallback('ADMIN_PASSWORD', 'AdminPass123!'),
  ADMIN_NAME: process.env.ADMIN_NAME || 'System Administrator',
  SYNC_ADMIN_FROM_ENV: process.env.SYNC_ADMIN_FROM_ENV === 'true',
  SEED_DEMO_DATA: process.env.SEED_DEMO_DATA !== 'false',
  ROLES: ['admin', 'operator', 'agronomist', 'technician', 'viewer'],
};
