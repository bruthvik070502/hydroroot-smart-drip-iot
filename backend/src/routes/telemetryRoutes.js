const express = require('express');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const config = require('../config');
const { getDb } = require('../db/database');
const { canAccessZone, requireAuth, requireRole, sendError } = require('../middleware/auth');
const { evaluateAndPersistTelemetry } = require('../services/controlEngine');
const { simulatorService } = require('../services/simulatorService');

const router = express.Router();

const telemetrySchema = z.object({
  device_id: z.string().min(3).max(32),
  raw_adc: z.number().int().min(0).max(4095),
  temperature_c: z.number().min(-20).max(80).default(25.0),
  humidity_pct: z.number().min(0).max(100).default(55.0),
  flow_lpm: z.number().min(0).max(100).default(0.0),
  tank_empty: z.boolean().default(false),
  seq_id: z.number().int().optional(),
});

function getUserZonesScope(db, user) {
  if (['admin', 'agronomist', 'technician', 'viewer'].includes(user.role)) {
    return db.prepare('SELECT * FROM irrigation_zones ORDER BY id ASC').all();
  }
  return db.prepare('SELECT * FROM irrigation_zones WHERE user_id = ? ORDER BY id ASC').all(user.id);
}

router.post('/telemetry/ingest', (req, res) => {
  const deviceKey = req.headers['x-device-key'];
  const authHeader = req.headers.authorization || '';
  const db = getDb();

  let bearerUser = null;
  if (deviceKey !== config.DEVICE_API_KEY) {
    if (!authHeader.startsWith('Bearer ')) {
      return sendError(res, 401, 'UNAUTHORIZED_DEVICE', 'Valid X-Device-Key or Bearer token required.');
    }
    try {
      const payload = jwt.verify(authHeader.slice(7).trim(), config.JWT_SECRET);
      const user = db.prepare('SELECT id, role, is_active FROM users WHERE id = ?').get(payload.sub);
      if (!user || !user.is_active) {
        return sendError(res, 401, 'UNAUTHORIZED_DEVICE', 'Invalid or inactive operator token.');
      }
      if (!['admin', 'operator', 'technician'].includes(user.role)) {
        return sendError(res, 403, 'INSUFFICIENT_ROLE', 'Device telemetry injection requires operator, technician, or admin role.');
      }
      bearerUser = user;
    } catch {
      return sendError(res, 401, 'UNAUTHORIZED_DEVICE', 'Valid X-Device-Key or Bearer token required.');
    }
  }

  const parsed = telemetrySchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);
  }

  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE device_id = ?').get(parsed.data.device_id);
  if (!zone) {
    return sendError(res, 404, 'DEVICE_NOT_FOUND', `No irrigation zone bound to device ${parsed.data.device_id}.`);
  }
  if (bearerUser && !canAccessZone(bearerUser, zone)) {
    return sendError(res, 403, 'FORBIDDEN', 'Access denied to this zone device.');
  }

  const decision = evaluateAndPersistTelemetry(db, zone, { ...parsed.data, source_type: 'hardware' });
  return res.json(decision);
});

router.get('/dashboard/summary', requireAuth, (req, res) => {
  const db = getDb();
  const zones = getUserZonesScope(db, req.user);
  const zoneIds = zones.map(z => z.id);

  const onlineZones = zones.filter(z => z.sensor_status !== 'offline').length;
  const activeValves = zones.filter(z => Boolean(z.valve_open)).length;
  const avgMoisture = zones.length
    ? Number((zones.reduce((acc, z) => acc + z.moisture_pct, 0) / zones.length).toFixed(1))
    : 0.0;

  let waterToday = 0;
  let recentLogs = [];
  let unreadAlerts = 0;

  if (zoneIds.length > 0) {
    const placeholders = zoneIds.map(() => '?').join(',');
    const volRow = db.prepare(
      `SELECT COALESCE(SUM(water_liters), 0) AS total FROM irrigation_logs WHERE zone_id IN (${placeholders})`
    ).get(...zoneIds);
    waterToday = Number((volRow.total || 0).toFixed(1));

    recentLogs = db.prepare(`
      SELECT l.*, z.name AS zone_name
      FROM irrigation_logs l
      JOIN irrigation_zones z ON z.id = l.zone_id
      WHERE l.zone_id IN (${placeholders})
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT 8
    `).all(...zoneIds);

    unreadAlerts = db.prepare(
      `SELECT COUNT(*) AS cnt FROM alerts WHERE zone_id IN (${placeholders}) AND acknowledged = 0`
    ).get(...zoneIds).cnt;
  }

  const baselineLiters = zones.reduce((acc, z) => acc + (2 * z.max_runtime_sec / 60) * z.flow_rate_lpm, 0) || 1;
  const savedPct = zones.length
    ? Number(Math.max(18, Math.min(82, ((baselineLiters - Math.min(baselineLiters * 0.7, waterToday * 0.4)) / baselineLiters) * 100)).toFixed(1))
    : 0.0;

  return res.json({
    kpis: {
      total_zones: zones.length,
      online_zones: onlineZones,
      active_valves: activeValves,
      avg_moisture_pct: avgMoisture,
      water_delivered_today_liters: waterToday,
      estimated_water_saved_pct: savedPct,
      unread_alerts: unreadAlerts,
    },
    simulator: simulatorService.getStatus(),
    zones: zones.map(z => ({
      ...z,
      valve_open: Boolean(z.valve_open),
      tank_empty: Boolean(z.tank_empty),
    })),
    recent_logs: recentLogs,
  });
});

router.get('/simulator/status', requireAuth, (_req, res) => {
  return res.json(simulatorService.getStatus());
});

router.post('/simulator/config', requireAuth, requireRole('admin', 'operator', 'agronomist'), (req, res) => {
  const { weather_profile, auto_tick_enabled } = req.body || {};
  return res.json(simulatorService.setConfig({ weather_profile, auto_tick_enabled }));
});

router.post('/simulator/tick', requireAuth, requireRole('admin', 'operator', 'agronomist', 'technician'), (req, res) => {
  const db = getDb();
  const { step_minutes, inject_fault_zone_id, fault_type } = req.body || {};
  const result = simulatorService.stepAllZones(db, {
    stepMinutes: Number(step_minutes || 5),
    injectFaultZoneId: inject_fault_zone_id || null,
    faultType: fault_type || null,
  });
  return res.json(result);
});

router.get('/logs', requireAuth, (req, res) => {
  const db = getDb();
  const zones = getUserZonesScope(db, req.user);
  const zoneIds = zones.map(z => z.id);
  if (zoneIds.length === 0) return res.json({ logs: [], total: 0 });

  const { zone_id, trigger_type, search = '', page = '1', limit = '25' } = req.query;
  const placeholders = zoneIds.map(() => '?').join(',');
  let rows = db.prepare(`
    SELECT l.*, z.name AS zone_name, z.device_id
    FROM irrigation_logs l
    JOIN irrigation_zones z ON z.id = l.zone_id
    WHERE l.zone_id IN (${placeholders})
    ORDER BY l.created_at DESC, l.id DESC
  `).all(...zoneIds);

  if (zone_id && zone_id !== 'all') {
    rows = rows.filter(r => r.zone_id === Number(zone_id));
  }
  if (trigger_type && trigger_type !== 'all') {
    rows = rows.filter(r => r.trigger_type === trigger_type);
  }
  if (search) {
    const q = String(search).toLowerCase();
    rows = rows.filter(r =>
      r.zone_name.toLowerCase().includes(q) ||
      r.notes.toLowerCase().includes(q) ||
      r.action.toLowerCase().includes(q)
    );
  }

  const p = Math.max(1, Number(page));
  const l = Math.min(100, Math.max(1, Number(limit)));
  const paged = rows.slice((p - 1) * l, p * l);

  return res.json({ logs: paged, total: rows.length, page: p, limit: l });
});

router.get('/logs/export', requireAuth, (req, res) => {
  const db = getDb();
  const zones = getUserZonesScope(db, req.user);
  const zoneIds = zones.map(z => z.id);
  const { zone_id, trigger_type } = req.query;

  let rows = [];
  if (zoneIds.length > 0) {
    const placeholders = zoneIds.map(() => '?').join(',');
    rows = db.prepare(`
      SELECT l.*, z.name AS zone_name, z.device_id
      FROM irrigation_logs l
      JOIN irrigation_zones z ON z.id = l.zone_id
      WHERE l.zone_id IN (${placeholders})
      ORDER BY l.created_at DESC, l.id DESC
    `).all(...zoneIds);
  }
  if (zone_id && zone_id !== 'all') rows = rows.filter(r => r.zone_id === Number(zone_id));
  if (trigger_type && trigger_type !== 'all') rows = rows.filter(r => r.trigger_type === trigger_type);

  const safeCsv = (v) => {
    const s = String(v ?? '');
    const guarded = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return `"${guarded.replace(/"/g, '""')}"`;
  };

  const header = 'log_id,timestamp_utc,zone_name,device_id,trigger_type,action,moisture_before_pct,moisture_after_pct,duration_sec,water_liters,notes';
  const lines = rows.map(r => [
    r.id, r.created_at, r.zone_name, r.device_id, r.trigger_type, r.action,
    r.moisture_before, r.moisture_after ?? '', r.duration_sec, r.water_liters, r.notes
  ].map(safeCsv).join(','));

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="irrigation_logs.csv"');
  return res.send([header, ...lines].join('\n'));
});

router.get('/analytics/summary', requireAuth, (req, res) => {
  const db = getDb();
  const zones = getUserZonesScope(db, req.user);
  const zoneIds = zones.map(z => z.id);
  if (zoneIds.length === 0) {
    return res.json({ by_zone: [], by_trigger: [], total_liters: 0, total_cycles: 0 });
  }
  const placeholders = zoneIds.map(() => '?').join(',');

  const byZone = db.prepare(`
    SELECT z.name AS zone_name, ROUND(COALESCE(SUM(l.water_liters), 0), 2) AS liters, COUNT(l.id) AS events
    FROM irrigation_zones z
    LEFT JOIN irrigation_logs l ON l.zone_id = z.id
    WHERE z.id IN (${placeholders})
    GROUP BY z.id
  `).all(...zoneIds);

  const byTrigger = db.prepare(`
    SELECT trigger_type, COUNT(*) AS count
    FROM irrigation_logs
    WHERE zone_id IN (${placeholders})
    GROUP BY trigger_type
  `).all(...zoneIds);

  const totals = db.prepare(`
    SELECT ROUND(COALESCE(SUM(water_liters), 0), 2) AS total_liters, COUNT(*) AS total_cycles
    FROM irrigation_logs
    WHERE zone_id IN (${placeholders}) AND action = 'VALVE_CLOSE'
  `).get(...zoneIds);

  return res.json({
    by_zone: byZone,
    by_trigger: byTrigger,
    total_liters: totals.total_liters || 0,
    total_cycles: totals.total_cycles || 0,
  });
});

router.get('/alerts', requireAuth, (req, res) => {
  const db = getDb();
  const zones = getUserZonesScope(db, req.user);
  const zoneIds = zones.map(z => z.id);
  if (zoneIds.length === 0) return res.json({ alerts: [] });

  const placeholders = zoneIds.map(() => '?').join(',');
  const unreadOnly = req.query.unread_only === 'true';
  const rows = db.prepare(`
    SELECT a.*, z.name AS zone_name
    FROM alerts a
    JOIN irrigation_zones z ON z.id = a.zone_id
    WHERE a.zone_id IN (${placeholders}) ${unreadOnly ? 'AND a.acknowledged = 0' : ''}
    ORDER BY a.acknowledged ASC, a.created_at DESC
    LIMIT 30
  `).all(...zoneIds);

  return res.json({
    alerts: rows.map(a => ({ ...a, acknowledged: Boolean(a.acknowledged) })),
  });
});

router.post('/alerts/:alertId/ack', requireAuth, requireRole('admin', 'operator', 'agronomist', 'technician'), (req, res) => {
  const db = getDb();
  const alert = db.prepare('SELECT * FROM alerts WHERE id = ?').get(Number(req.params.alertId));
  if (!alert) return sendError(res, 404, 'NOT_FOUND', 'Alert not found.');
  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(alert.zone_id);
  if (!zone || !canAccessZone(req.user, zone)) {
    return sendError(res, 403, 'FORBIDDEN', 'Access denied to acknowledge alerts for this zone.');
  }

  db.prepare('UPDATE alerts SET acknowledged = 1 WHERE id = ?').run(alert.id);
  return res.json({ acknowledged: true, id: alert.id });
});

module.exports = router;

