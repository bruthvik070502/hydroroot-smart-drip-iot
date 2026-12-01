const bcrypt = require('bcryptjs');
const config = require('../config');

function seedDatabase(db) {
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (full_name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, 1)'
    );

    // Always create the configured Administrator account on fresh DB
    insertUser.run(config.ADMIN_NAME, config.ADMIN_EMAIL, bcrypt.hashSync(config.ADMIN_PASSWORD, 10), 'admin');

    // Demo team accounts & sample crop zones seeded only when SEED_DEMO_DATA is enabled
    if (config.SEED_DEMO_DATA) {
      const demoUsers = [
        { full_name: 'Aarav Patel', email: 'demo@hydroroot.io', pass: 'DemoPass123!', role: 'operator' },
        { full_name: 'Dr. Meera Nair', email: 'meera@greenfarm.io', pass: 'AgroPass123!', role: 'agronomist' },
        { full_name: 'Vikram Singh', email: 'vikram@dripworks.in', pass: 'TechPass123!', role: 'technician' },
        { full_name: 'Guest Auditor', email: 'viewer@agritech.org', pass: 'ViewPass123!', role: 'viewer' },
      ];
      for (const u of demoUsers) {
        insertUser.run(u.full_name, u.email, bcrypt.hashSync(u.pass, 10), u.role);
      }
    }

    const demoUser = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@hydroroot.io')
      || db.prepare('SELECT id FROM users WHERE email = ?').get(config.ADMIN_EMAIL);
    const now = Date.now();
    const iso = (ms) => new Date(ms).toISOString();

    if (!config.SEED_DEMO_DATA) {
      // Skip sample zones/logs when demo seeding is explicitly disabled
    } else {

    const zones = [
      {
        name: 'Greenhouse Tomatoes',
        crop_type: 'Tomato',
        device_id: 'ESP32-TOM-01',
        moisture_pct: 54.2,
        raw_adc: 2224,
        temperature_c: 26.2,
        min_threshold: 38.0,
        target_threshold: 62.0,
        max_runtime_sec: 300,
        cooldown_min: 20,
        flow_rate_lpm: 2.4,
        mode: 'auto',
        state: 'IDLE',
        valve_open: 0,
        valve_opened_at: null,
        cooldown_until: null,
      },
      {
        name: 'Sweet Basil Bench',
        crop_type: 'Basil',
        device_id: 'ESP32-BAS-02',
        moisture_pct: 31.5,
        raw_adc: 2633,
        temperature_c: 27.8,
        min_threshold: 35.0,
        target_threshold: 58.0,
        max_runtime_sec: 240,
        cooldown_min: 25,
        flow_rate_lpm: 1.8,
        mode: 'auto',
        state: 'WATERING',
        valve_open: 1,
        valve_opened_at: iso(now - 75 * 1000),
        cooldown_until: null,
      },
      {
        name: 'Strawberry Gutter',
        crop_type: 'Strawberry',
        device_id: 'ESP32-STR-03',
        moisture_pct: 63.0,
        raw_adc: 2066,
        temperature_c: 23.9,
        min_threshold: 42.0,
        target_threshold: 65.0,
        max_runtime_sec: 300,
        cooldown_min: 15,
        flow_rate_lpm: 2.2,
        mode: 'auto',
        state: 'COOLDOWN',
        valve_open: 0,
        valve_opened_at: null,
        cooldown_until: iso(now + 10 * 60 * 1000),
      },
      {
        name: 'Outdoor Chili Plot',
        crop_type: 'Chili Pepper',
        device_id: 'ESP32-CHL-04',
        moisture_pct: 41.8,
        raw_adc: 2448,
        temperature_c: 29.4,
        min_threshold: 35.0,
        target_threshold: 60.0,
        max_runtime_sec: 360,
        cooldown_min: 20,
        flow_rate_lpm: 2.8,
        mode: 'manual',
        state: 'MANUAL',
        valve_open: 0,
        valve_opened_at: null,
        cooldown_until: null,
      },
    ];

    const insertZone = db.prepare(`
      INSERT INTO irrigation_zones (
        user_id, name, crop_type, device_id, moisture_pct, raw_adc, temperature_c,
        min_threshold, target_threshold, max_runtime_sec, cooldown_min, flow_rate_lpm,
        mode, state, valve_open, valve_opened_at, cooldown_until, sensor_status, source_type, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', 'simulated', ?)
    `);
    const insertCal = db.prepare(
      'INSERT INTO calibration_profiles (zone_id, dry_raw, wet_raw, soil_type) VALUES (?, ?, ?, ?)'
    );
    const insertReading = db.prepare(
      'INSERT INTO sensor_readings (zone_id, moisture_pct, raw_adc, temperature_c, flow_lpm, valve_open, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const insertLog = db.prepare(
      'INSERT INTO irrigation_logs (zone_id, trigger_type, action, moisture_before, moisture_after, duration_sec, water_liters, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    zones.forEach((z, idx) => {
      const res = insertZone.run(
        demoUser.id, z.name, z.crop_type, z.device_id, z.moisture_pct, z.raw_adc, z.temperature_c,
        z.min_threshold, z.target_threshold, z.max_runtime_sec, z.cooldown_min, z.flow_rate_lpm,
        z.mode, z.state, z.valve_open, z.valve_opened_at, z.cooldown_until, iso(now)
      );
      const zoneId = Number(res.lastInsertRowid);
      insertCal.run(zoneId, 3200, 1400, idx === 2 ? 'Coco-Coir & Perlite' : 'Loamy Blend');

      // Seed 24 historical points over last 12 hours
      for (let step = 24; step >= 0; step--) {
        const t = iso(now - step * 30 * 60 * 1000);
        const wave = Math.sin((step + idx * 2) * 0.55) * 9;
        const m = Number(Math.max(22, Math.min(72, z.moisture_pct + wave)).toFixed(1));
        const raw = Math.round(3200 - (m / 100) * (3200 - 1400));
        const isOpen = m < z.min_threshold ? 1 : 0;
        insertReading.run(zoneId, m, raw, Number((z.temperature_c + (step % 3) * 0.4).toFixed(1)), isOpen ? z.flow_rate_lpm : 0.0, isOpen, t);
      }

      // Seed realistic logs
      insertLog.run(
        zoneId, 'auto_threshold', 'VALVE_OPEN', Number((z.min_threshold - 1.4).toFixed(1)),
        null, 0, 0.0, 'Moisture dropped below min_threshold', iso(now - (4 + idx) * 3600 * 1000)
      );
      insertLog.run(
        zoneId, 'auto_threshold', 'VALVE_CLOSE', Number((z.min_threshold - 1.4).toFixed(1)),
        Number(z.target_threshold.toFixed(1)), 210 + idx * 20, Number((((210 + idx * 20) / 60) * z.flow_rate_lpm).toFixed(2)),
        'Target root moisture reached; entered soak cooldown', iso(now - (4 + idx) * 3600 * 1000 + 220 * 1000)
      );
    });

    // Seed initial alerts & sample contact inquiry
    const basilZone = db.prepare('SELECT id FROM irrigation_zones WHERE device_id = ?').get('ESP32-BAS-02');
    const chiliZone = db.prepare('SELECT id FROM irrigation_zones WHERE device_id = ?').get('ESP32-CHL-04');
    if (basilZone) {
      db.prepare('INSERT INTO alerts (zone_id, severity, title, message, acknowledged, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
        basilZone.id, 'INFO', 'Automated Drip Cycle Active',
        'Sweet Basil Bench dropped below 35.0% threshold; drip solenoid opened.', iso(now - 75 * 1000)
      );
    }
    if (chiliZone) {
      db.prepare('INSERT INTO alerts (zone_id, severity, title, message, acknowledged, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
        chiliZone.id, 'WARNING', 'Manual Mode Enabled',
        'Outdoor Chili Plot is currently in Manual mode; automatic threshold watering is paused.', iso(now - 3600 * 1000)
      );
    }

    db.prepare(`
      INSERT INTO contact_messages (ticket_ref, name, email, category, subject, message, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      'INQ-00001', 'Suresh Kulkarni', 'suresh@valleyfarms.in', 'Hardware Setup',
      '12V Solenoid Relay Sizing for 8 Greenhouse Beds',
      'Looking for guidance on power supply amperage when running 2 solenoid valves concurrently on ESP32.',
      'received'
    );
    }
  } else if (config.SYNC_ADMIN_FROM_ENV) {
    // Only sync primary admin from env when explicitly opted in via SYNC_ADMIN_FROM_ENV=true
    const primaryAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1").get();
    if (primaryAdmin) {
      db.prepare('UPDATE users SET full_name = ?, email = ?, password_hash = ?, is_active = 1 WHERE id = ?').run(
        config.ADMIN_NAME,
        config.ADMIN_EMAIL,
        bcrypt.hashSync(config.ADMIN_PASSWORD, 10),
        primaryAdmin.id
      );
    }
  }

  const serviceCount = db.prepare('SELECT COUNT(*) AS cnt FROM services_catalog').get().cnt;
  if (serviceCount === 0) {
    const services = [
      {
        slug: 'hysteresis-drip-automation',
        title: 'Automated Hysteresis Drip Control',
        category: 'Automation',
        summary: 'Demand-driven solenoid valve automation using dual min/target root-zone thresholds and soak cooldowns.',
        complexity: 'Plug & Play',
        featured: 1,
        specs: {
          deliverables: ['Dual-threshold hysteresis controller', 'Crop-specific preset profiles', 'Soak cooldown dwell enforcement'],
          hardware: 'ESP32 / ESP8266 + 12V NC Solenoid Valve',
          sla: '99.9% deterministic safety cutoff',
        },
      },
      {
        slug: 'esp32-node-integration',
        title: 'ESP32 & Capacitive Sensor Hardware Bridge',
        category: 'Hardware Integration',
        summary: 'Non-corrosive dielectric moisture probe integration with median noise filtering and offline NVS fallback.',
        complexity: 'Standard',
        featured: 1,
        specs: {
          deliverables: ['ADC1 burst-median firmware driver', 'Optocoupled relay + flyback isolation', 'REST telemetry ingest webhook'],
          hardware: 'ESP32-WROOM-32 + Capacitive v2.0 Sensor',
          sla: '15-second live telemetry interval',
        },
      },
      {
        slug: 'soil-calibration-tuning',
        title: 'Two-Point Soil Calibration & Tuning',
        category: 'Support & Calibration',
        summary: 'Site-specific dielectric calibration across sandy loam, heavy clay, and coco-coir hydroponic substrates.',
        complexity: 'Guided',
        featured: 0,
        specs: {
          deliverables: ['Live Dry/Wet ADC capture tool', 'Span validation (>= 250 ADC counts)', 'Agronomic moisture band tuning'],
          hardware: 'Any 12-bit analog capacitive probe',
          sla: '< 24h agronomic review turnaround',
        },
      },
      {
        slug: 'water-analytics-audit',
        title: 'Water Conservation & Flow Analytics',
        category: 'Analytics',
        summary: 'Real-time liter tracking, fixed-timer baseline savings comparisons, and RFC-4180 CSV compliance exports.',
        complexity: 'Plug & Play',
        featured: 1,
        specs: {
          deliverables: ['Daily water volume bar charts', 'Auto vs. Manual vs. Cutoff breakdown', 'One-click filtered CSV export'],
          hardware: 'YF-S201 Hall-Effect Flow Meter (or calibrated emitter rate)',
          sla: '90-day high-resolution history retention',
        },
      },
      {
        slug: 'fault-dryrun-protection',
        title: 'Dry-Run & Sensor Fault Protection',
        category: 'Automation',
        summary: 'Multi-layer fail-safe interlocks preventing dry-pump burnouts, disconnected sensor flooding, and runaway valves.',
        complexity: 'Standard',
        featured: 0,
        specs: {
          deliverables: ['Hard max-runtime watchdog cutoff', 'Open/short ADC probe lockout', 'Reservoir float-switch dry-run lock'],
          hardware: 'Float switch + inline mesh filter + NC valve',
          sla: 'Zero unattended flooding guarantee',
        },
      },
      {
        slug: 'greenhouse-multi-zone',
        title: 'Multi-Bay Commercial Greenhouse Suite',
        category: 'Hardware Integration',
        summary: 'Role-based team access (Admin, Agronomist, Technician, Viewer) with emergency all-valve kill-switch.',
        complexity: 'Enterprise',
        featured: 0,
        specs: {
          deliverables: ['Multi-role RBAC console', 'Immutable security audit trail', 'Global emergency valve shutdown'],
          hardware: '4 to 24 ESP32 manifold nodes',
          sla: 'Dedicated onboarding & priority ticket SLA',
        },
      },
    ];

    const insertSvc = db.prepare(
      'INSERT INTO services_catalog (slug, title, category, summary, complexity, specs_json, featured) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const s of services) {
      insertSvc.run(s.slug, s.title, s.category, s.summary, s.complexity, JSON.stringify(s.specs), s.featured);
    }
  }
}

module.exports = { seedDatabase };

