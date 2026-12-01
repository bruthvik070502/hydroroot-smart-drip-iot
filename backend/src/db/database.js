const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

let dbInstance = null;

function initDatabase(customPath) {
  const dbPath = customPath || config.DB_PATH;
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    try {
      db.exec('PRAGMA journal_mode = WAL;');
    } catch {
      // Fallback safely on serverless filesystems
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'operator' CHECK (role IN ('admin','agronomist','operator','technician','viewer')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS irrigation_zones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      crop_type TEXT NOT NULL,
      device_id TEXT NOT NULL UNIQUE,
      moisture_pct REAL NOT NULL DEFAULT 50.0,
      raw_adc INTEGER NOT NULL DEFAULT 2300,
      temperature_c REAL NOT NULL DEFAULT 25.0,
      min_threshold REAL NOT NULL CHECK (min_threshold >= 5.0 AND min_threshold <= 85.0),
      target_threshold REAL NOT NULL CHECK (target_threshold <= 95.0 AND target_threshold >= min_threshold + 5.0),
      max_runtime_sec INTEGER NOT NULL DEFAULT 300 CHECK (max_runtime_sec BETWEEN 30 AND 3600),
      cooldown_min INTEGER NOT NULL DEFAULT 20 CHECK (cooldown_min BETWEEN 1 AND 240),
      flow_rate_lpm REAL NOT NULL DEFAULT 2.0 CHECK (flow_rate_lpm > 0),
      mode TEXT NOT NULL DEFAULT 'auto' CHECK (mode IN ('auto','manual')),
      state TEXT NOT NULL DEFAULT 'IDLE',
      valve_open INTEGER NOT NULL DEFAULT 0,
      valve_opened_at TEXT NULL,
      manual_cutoff_at TEXT NULL,
      cooldown_until TEXT NULL,
      sensor_status TEXT NOT NULL DEFAULT 'online',
      tank_empty INTEGER NOT NULL DEFAULT 0,
      source_type TEXT NOT NULL DEFAULT 'simulated',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, name)
    );

    CREATE TABLE IF NOT EXISTS calibration_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      zone_id INTEGER NOT NULL UNIQUE REFERENCES irrigation_zones(id) ON DELETE CASCADE,
      dry_raw INTEGER NOT NULL DEFAULT 3200 CHECK (dry_raw BETWEEN 0 AND 4095),
      wet_raw INTEGER NOT NULL DEFAULT 1400 CHECK (wet_raw BETWEEN 0 AND 4095),
      soil_type TEXT NOT NULL DEFAULT 'Loamy Blend',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sensor_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      zone_id INTEGER NOT NULL REFERENCES irrigation_zones(id) ON DELETE CASCADE,
      moisture_pct REAL NOT NULL,
      raw_adc INTEGER NOT NULL,
      temperature_c REAL NOT NULL DEFAULT 25.0,
      flow_lpm REAL NOT NULL DEFAULT 0.0,
      valve_open INTEGER NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_readings_zone_time ON sensor_readings(zone_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS irrigation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      zone_id INTEGER NOT NULL REFERENCES irrigation_zones(id) ON DELETE CASCADE,
      trigger_type TEXT NOT NULL,
      action TEXT NOT NULL,
      moisture_before REAL NOT NULL,
      moisture_after REAL NULL,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      water_liters REAL NOT NULL DEFAULT 0.0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_logs_zone_created ON irrigation_logs(zone_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      zone_id INTEGER NOT NULL REFERENCES irrigation_zones(id) ON DELETE CASCADE,
      severity TEXT NOT NULL CHECK (severity IN ('INFO','WARNING','CRITICAL')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS services_catalog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      complexity TEXT NOT NULL,
      specs_json TEXT NOT NULL,
      featured INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_ref TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','resolved')),
      admin_notes TEXT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_logs(created_at DESC);
  `);

  dbInstance = db;
  return db;
}

function getDb() {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = { initDatabase, getDb, closeDatabase };

