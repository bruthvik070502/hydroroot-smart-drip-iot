const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { canAccessZone, recordAuditLog, requireAuth, requireRole, sendError } = require('../middleware/auth');
const { calibrateMoisture } = require('../services/controlEngine');

const router = express.Router();

const zoneCreateSchema = z.object({
  name: z.string().trim().min(2, 'Zone name must be 2–60 characters').max(60),
  crop_type: z.string().trim().min(2, 'Crop type is required').max(60),
  device_id: z.string().trim().regex(/^[A-Za-z0-9_-]{3,32}$/, 'Device ID must be 3–32 alphanumeric, - or _ characters'),
  min_threshold: z.number().min(5).max(85),
  target_threshold: z.number().min(10).max(95),
  max_runtime_sec: z.number().int().min(30).max(3600).default(300),
  cooldown_min: z.number().int().min(1).max(240).default(20),
  flow_rate_lpm: z.number().min(0.2).max(50).default(2.0),
  mode: z.enum(['auto', 'manual']).default('auto'),
}).refine(d => d.target_threshold >= d.min_threshold + 5, {
  message: 'Target threshold must be at least 5% higher than Minimum threshold',
  path: ['target_threshold'],
});

const zoneUpdateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  crop_type: z.string().trim().min(2).max(60).optional(),
  min_threshold: z.number().min(5).max(85).optional(),
  target_threshold: z.number().min(10).max(95).optional(),
  max_runtime_sec: z.number().int().min(30).max(3600).optional(),
  cooldown_min: z.number().int().min(1).max(240).optional(),
  flow_rate_lpm: z.number().min(0.2).max(50).optional(),
  mode: z.enum(['auto', 'manual']).optional(),
});

const calibrationSchema = z.object({
  dry_raw: z.number().int().min(0).max(4095),
  wet_raw: z.number().int().min(0).max(4095),
  soil_type: z.string().trim().min(2).max(30).default('Loamy Blend'),
}).refine(d => Math.abs(d.dry_raw - d.wet_raw) >= 250, {
  message: 'Insufficient calibration span: |dry_raw - wet_raw| must be at least 250 ADC counts.',
  path: ['dry_raw'],
});

const valveSchema = z.object({
  action: z.enum(['open', 'close']),
  duration_sec: z.number().int().min(10).max(1800).default(120),
  reason: z.string().trim().max(160).default('Manual operator override'),
});

function formatZone(db, z) {
  const cal = db.prepare('SELECT dry_raw, wet_raw, soil_type, updated_at FROM calibration_profiles WHERE zone_id = ?').get(z.id);
  return {
    ...z,
    valve_open: Boolean(z.valve_open),
    tank_empty: Boolean(z.tank_empty),
    calibration: cal || null,
  };
}

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const { search = '', status = '', mode = '' } = req.query;

  let zones;
  if (['admin', 'agronomist', 'technician', 'viewer'].includes(req.user.role)) {
    zones = db.prepare('SELECT * FROM irrigation_zones ORDER BY id ASC').all();
  } else {
    zones = db.prepare('SELECT * FROM irrigation_zones WHERE user_id = ? ORDER BY id ASC').all(req.user.id);
  }

  let filtered = zones.map(z => formatZone(db, z));
  if (search) {
    const q = String(search).toLowerCase();
    filtered = filtered.filter(z =>
      z.name.toLowerCase().includes(q) ||
      z.crop_type.toLowerCase().includes(q) ||
      z.device_id.toLowerCase().includes(q)
    );
  }
  if (mode && mode !== 'all') {
    filtered = filtered.filter(z => z.mode === mode);
  }
  if (status && status !== 'all') {
    const st = String(status).toUpperCase();
    if (st === 'NEEDS_WATER') {
      filtered = filtered.filter(z => z.moisture_pct < z.min_threshold);
    } else if (st === 'OPTIMAL') {
      filtered = filtered.filter(z => z.state === 'IDLE' && z.moisture_pct >= z.min_threshold);
    } else {
      filtered = filtered.filter(z => z.state === st);
    }
  }

  return res.json({ zones: filtered });
});

router.post('/', requireAuth, requireRole('admin', 'operator'), (req, res) => {
  const parsed = zoneCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message,
      parsed.error.errors.map(e => ({ field: e.path.join('.'), issue: e.message }))
    );
  }

  const db = getDb();
  const d = parsed.data;
  const dupDevice = db.prepare('SELECT id FROM irrigation_zones WHERE device_id = ?').get(d.device_id);
  if (dupDevice) {
    return sendError(res, 409, 'DUPLICATE_DEVICE', 'Device ID is already registered.', [
      { field: 'device_id', issue: 'already_registered' },
    ]);
  }
  const dupName = db.prepare('SELECT id FROM irrigation_zones WHERE user_id = ? AND name = ?').get(req.user.id, d.name);
  if (dupName) {
    return sendError(res, 409, 'DUPLICATE_NAME', 'You already have a zone with this name.', [
      { field: 'name', issue: 'already_exists' },
    ]);
  }

  const nowIso = new Date().toISOString();
  const initialMoisture = Number(((d.min_threshold + d.target_threshold) / 2).toFixed(1));
  const rawAdc = Math.round(3200 - (initialMoisture / 100) * (3200 - 1400));

  const resInsert = db.prepare(`
    INSERT INTO irrigation_zones (
      user_id, name, crop_type, device_id, moisture_pct, raw_adc, temperature_c,
      min_threshold, target_threshold, max_runtime_sec, cooldown_min, flow_rate_lpm,
      mode, state, valve_open, sensor_status, source_type, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 25.5, ?, ?, ?, ?, ?, ?, ?, 0, 'online', 'simulated', ?)
  `).run(
    req.user.id, d.name, d.crop_type, d.device_id, initialMoisture, rawAdc,
    d.min_threshold, d.target_threshold, d.max_runtime_sec, d.cooldown_min, d.flow_rate_lpm,
    d.mode, d.mode === 'manual' ? 'MANUAL' : 'IDLE', nowIso
  );

  const zoneId = Number(resInsert.lastInsertRowid);
  db.prepare('INSERT INTO calibration_profiles (zone_id, dry_raw, wet_raw, soil_type, updated_at) VALUES (?, 3200, 1400, ?, ?)').run(
    zoneId, 'Loamy Blend', nowIso
  );
  db.prepare('INSERT INTO sensor_readings (zone_id, moisture_pct, raw_adc, temperature_c, flow_lpm, valve_open, recorded_at) VALUES (?, ?, ?, 25.5, 0.0, 0, ?)').run(
    zoneId, initialMoisture, rawAdc, nowIso
  );

  recordAuditLog(db, req.user, 'ZONE_CREATED', 'irrigation_zone', zoneId, { name: d.name, device_id: d.device_id });
  const created = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(zoneId);
  return res.status(201).json(formatZone(db, created));
});

router.get('/:zoneId', requireAuth, (req, res) => {
  const db = getDb();
  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(Number(req.params.zoneId));
  if (!zone) return sendError(res, 404, 'NOT_FOUND', 'Irrigation zone not found.');
  if (!canAccessZone(req.user, zone)) return sendError(res, 403, 'FORBIDDEN', 'Access denied to this zone.');
  return res.json(formatZone(db, zone));
});

router.patch('/:zoneId', requireAuth, requireRole('admin', 'operator', 'agronomist'), (req, res) => {
  const db = getDb();
  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(Number(req.params.zoneId));
  if (!zone) return sendError(res, 404, 'NOT_FOUND', 'Irrigation zone not found.');
  if (!canAccessZone(req.user, zone)) return sendError(res, 403, 'FORBIDDEN', 'Access denied to this zone.');

  const parsed = zoneUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);
  }
  const d = parsed.data;
  const allowMetadataEdit = req.user.role === 'admin' || req.user.role === 'operator';
  const nextName = allowMetadataEdit ? (d.name ?? zone.name) : zone.name;
  const nextCrop = allowMetadataEdit ? (d.crop_type ?? zone.crop_type) : zone.crop_type;

  const nextMin = d.min_threshold !== undefined ? d.min_threshold : zone.min_threshold;
  const nextTarget = d.target_threshold !== undefined ? d.target_threshold : zone.target_threshold;
  if (nextTarget < nextMin + 5) {
    return sendError(res, 422, 'VALIDATION_ERROR', 'Target threshold must be at least 5% higher than Minimum threshold.', [
      { field: 'target_threshold', issue: 'must be >= min_threshold + 5' },
    ]);
  }

  const nextMode = d.mode !== undefined ? d.mode : zone.mode;
  let nextState = zone.state;
  if (zone.state !== 'FAULT_LOCKED') {
    if (d.mode === 'manual') nextState = 'MANUAL';
    else if (d.mode === 'auto' && zone.state === 'MANUAL') nextState = zone.valve_open ? 'WATERING' : 'IDLE';
  }

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE irrigation_zones
    SET name = ?, crop_type = ?, min_threshold = ?, target_threshold = ?,
        max_runtime_sec = ?, cooldown_min = ?, flow_rate_lpm = ?,
        mode = ?, state = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextName,
    nextCrop,
    nextMin,
    nextTarget,
    d.max_runtime_sec ?? zone.max_runtime_sec,
    d.cooldown_min ?? zone.cooldown_min,
    d.flow_rate_lpm ?? zone.flow_rate_lpm,
    nextMode,
    nextState,
    nowIso,
    zone.id
  );

  const updated = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(zone.id);
  return res.json(formatZone(db, updated));
});

router.delete('/:zoneId', requireAuth, requireRole('admin', 'operator'), (req, res) => {
  const db = getDb();
  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(Number(req.params.zoneId));
  if (!zone) return sendError(res, 404, 'NOT_FOUND', 'Irrigation zone not found.');
  if (!canAccessZone(req.user, zone)) return sendError(res, 403, 'FORBIDDEN', 'Access denied to this zone.');

  db.prepare('DELETE FROM irrigation_zones WHERE id = ?').run(zone.id);
  recordAuditLog(db, req.user, 'ZONE_DELETED', 'irrigation_zone', zone.id, { name: zone.name, device_id: zone.device_id });
  return res.json({ deleted: true, id: zone.id, message: `Zone "${zone.name}" deleted.` });
});

router.post('/:zoneId/valve', requireAuth, requireRole('admin', 'operator', 'technician'), (req, res) => {
  const db = getDb();
  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(Number(req.params.zoneId));
  if (!zone) return sendError(res, 404, 'NOT_FOUND', 'Irrigation zone not found.');
  if (!canAccessZone(req.user, zone)) return sendError(res, 403, 'FORBIDDEN', 'Access denied.');

  if (zone.state === 'FAULT_LOCKED') {
    return sendError(res, 409, 'FAULT_LOCKED', 'Cannot open valve while zone is in FAULT_LOCKED state. Reset fault first.');
  }

  const parsed = valveSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);

  let { action, duration_sec, reason } = parsed.data;
  if (req.user.role === 'technician' && duration_sec > 120) {
    duration_sec = 120; // PRD RBAC cap for technicians
  }
  const boundedSec = Math.min(duration_sec, zone.max_runtime_sec);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (action === 'open') {
    const cutoffIso = new Date(nowMs + boundedSec * 1000).toISOString();
    db.prepare(`
      UPDATE irrigation_zones
      SET mode = 'manual', state = 'MANUAL', valve_open = 1, valve_opened_at = ?, manual_cutoff_at = ?, updated_at = ?
      WHERE id = ?
    `).run(nowIso, cutoffIso, nowIso, zone.id);

    const logRes = db.prepare(`
      INSERT INTO irrigation_logs (zone_id, trigger_type, action, moisture_before, moisture_after, duration_sec, water_liters, notes, created_at)
      VALUES (?, 'manual_override', 'VALVE_OPEN', ?, NULL, 0, 0.0, ?, ?)
    `).run(zone.id, zone.moisture_pct, `${reason} (${req.user.role}: ${boundedSec}s pulse)`, nowIso);

    recordAuditLog(db, req.user, 'VALVE_OVERRIDE_OPEN', 'irrigation_zone', zone.id, { duration_sec: boundedSec });
    return res.json({
      zone_id: zone.id,
      valve_open: true,
      state: 'MANUAL',
      mode: 'manual',
      auto_cutoff_at: cutoffIso,
      log_id: Number(logRes.lastInsertRowid),
      message: `Valve opened for ${boundedSec}s (safety cutoff armed).`,
    });
  } else {
    const elapsedSec = zone.valve_opened_at
      ? Math.max(10, Math.round((nowMs - new Date(zone.valve_opened_at).getTime()) / 1000))
      : 30;
    const liters = Number(((elapsedSec / 60) * zone.flow_rate_lpm).toFixed(2));
    const cooldownUntil = zone.mode === 'auto' ? new Date(nowMs + zone.cooldown_min * 60 * 1000).toISOString() : null;
    const nextState = zone.mode === 'auto' ? 'COOLDOWN' : 'MANUAL';

    db.prepare(`
      UPDATE irrigation_zones
      SET state = ?, valve_open = 0, valve_opened_at = NULL, manual_cutoff_at = NULL, cooldown_until = ?, updated_at = ?
      WHERE id = ?
    `).run(nextState, cooldownUntil, nowIso, zone.id);

    const logRes = db.prepare(`
      INSERT INTO irrigation_logs (zone_id, trigger_type, action, moisture_before, moisture_after, duration_sec, water_liters, notes, created_at)
      VALUES (?, 'manual_override', 'VALVE_CLOSE', ?, ?, ?, ?, ?, ?)
    `).run(zone.id, zone.moisture_pct, zone.moisture_pct, elapsedSec, liters, `${reason} (closed by ${req.user.role})`, nowIso);

    return res.json({
      zone_id: zone.id,
      valve_open: false,
      state: nextState,
      mode: zone.mode,
      log_id: Number(logRes.lastInsertRowid),
      message: 'Valve closed safely.',
    });
  }
});

router.post('/:zoneId/reset-fault', requireAuth, requireRole('admin', 'operator', 'technician'), (req, res) => {
  const db = getDb();
  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(Number(req.params.zoneId));
  if (!zone) return sendError(res, 404, 'NOT_FOUND', 'Irrigation zone not found.');
  if (!canAccessZone(req.user, zone)) return sendError(res, 403, 'FORBIDDEN', 'Access denied.');

  const cal = db.prepare('SELECT * FROM calibration_profiles WHERE zone_id = ?').get(zone.id) || { dry_raw: 3200, wet_raw: 1400 };
  const safeRaw = Math.round((cal.dry_raw + cal.wet_raw) / 2);
  const nextRaw = (zone.raw_adc < 50 || zone.raw_adc > 4050) ? safeRaw : zone.raw_adc;
  const nextMoisture = calibrateMoisture(nextRaw, cal.dry_raw, cal.wet_raw);
  const nowIso = new Date().toISOString();
  const nextState = zone.mode === 'manual' ? 'MANUAL' : 'IDLE';

  db.prepare(`
    UPDATE irrigation_zones
    SET state = ?, sensor_status = 'online', tank_empty = 0, valve_open = 0,
        raw_adc = ?, moisture_pct = ?, updated_at = ?
    WHERE id = ?
  `).run(nextState, nextRaw, nextMoisture, nowIso, zone.id);

  db.prepare("UPDATE alerts SET acknowledged = 1 WHERE zone_id = ? AND severity = 'CRITICAL'").run(zone.id);
  db.prepare(`
    INSERT INTO irrigation_logs (zone_id, trigger_type, action, moisture_before, moisture_after, duration_sec, water_liters, notes, created_at)
    VALUES (?, 'fault_lock', 'FAULT_RESET', ?, ?, 0, 0.0, ?, ?)
  `).run(zone.id, zone.moisture_pct, nextMoisture, `Fault cleared by ${req.user.email}`, nowIso);

  return res.json({ zone: formatZone(db, db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(zone.id)), message: 'Fault lock cleared.' });
});

router.put('/:zoneId/calibration', requireAuth, requireRole('admin', 'operator', 'agronomist', 'technician'), (req, res) => {
  const db = getDb();
  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(Number(req.params.zoneId));
  if (!zone) return sendError(res, 404, 'NOT_FOUND', 'Irrigation zone not found.');
  if (!canAccessZone(req.user, zone)) return sendError(res, 403, 'FORBIDDEN', 'Access denied.');

  const parsed = calibrationSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message,
      parsed.error.errors.map(e => ({ field: e.path.join('.'), issue: e.message })));
  }

  const { dry_raw, wet_raw, soil_type } = parsed.data;
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO calibration_profiles (zone_id, dry_raw, wet_raw, soil_type, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(zone_id) DO UPDATE SET dry_raw = excluded.dry_raw, wet_raw = excluded.wet_raw, soil_type = excluded.soil_type, updated_at = excluded.updated_at
  `).run(zone.id, dry_raw, wet_raw, soil_type, nowIso);

  const recalc = calibrateMoisture(zone.raw_adc, dry_raw, wet_raw);
  db.prepare('UPDATE irrigation_zones SET moisture_pct = ?, updated_at = ? WHERE id = ?').run(recalc, nowIso, zone.id);

  return res.json({
    zone_id: zone.id,
    dry_raw,
    wet_raw,
    soil_type,
    recalculated_moisture_pct: recalc,
    updated_at: nowIso,
  });
});

router.get('/:zoneId/history', requireAuth, (req, res) => {
  const db = getDb();
  const zone = db.prepare('SELECT * FROM irrigation_zones WHERE id = ?').get(Number(req.params.zoneId));
  if (!zone) return sendError(res, 404, 'NOT_FOUND', 'Irrigation zone not found.');
  if (!canAccessZone(req.user, zone)) return sendError(res, 403, 'FORBIDDEN', 'Access denied.');

  const range = String(req.query.range || '24h');
  const limitMap = { '1h': 30, '6h': 60, '24h': 100, '7d': 200 };
  const limit = limitMap[range] || 100;

  const rows = db.prepare(
    'SELECT * FROM sensor_readings WHERE zone_id = ? ORDER BY recorded_at DESC LIMIT ?'
  ).all(zone.id, limit).reverse();

  return res.json({
    zone_id: zone.id,
    range,
    readings: rows.map(r => ({ ...r, valve_open: Boolean(r.valve_open) })),
  });
});

module.exports = router;

