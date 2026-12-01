function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function calibrateMoisture(rawAdc, dryRaw, wetRaw) {
  const span = dryRaw - wetRaw;
  if (Math.abs(span) < 1) return 50.0;
  const pct = ((dryRaw - rawAdc) / span) * 100.0;
  return Number(clamp(pct, 0.0, 100.0).toFixed(1));
}

function moistureToRawAdc(moisturePct, dryRaw, wetRaw) {
  const pct = clamp(moisturePct, 0.0, 100.0);
  return Math.round(dryRaw - (pct / 100.0) * (dryRaw - wetRaw));
}

function createAlertIfNotDuplicate(db, zoneId, severity, title, message) {
  const existing = db.prepare(
    'SELECT id FROM alerts WHERE zone_id = ? AND title = ? AND acknowledged = 0'
  ).get(zoneId, title);
  if (!existing) {
    db.prepare(
      'INSERT INTO alerts (zone_id, severity, title, message) VALUES (?, ?, ?, ?)'
    ).run(zoneId, severity, title, message);
  }
}

function evaluateAndPersistTelemetry(db, zone, payload, nowMs = Date.now()) {
  const cal = db.prepare('SELECT * FROM calibration_profiles WHERE zone_id = ?').get(zone.id) || {
    dry_raw: 3200,
    wet_raw: 1400,
    soil_type: 'Loamy Blend',
  };

  const nowIso = new Date(nowMs).toISOString();
  const rawAdc = payload.raw_adc !== undefined ? Number(payload.raw_adc) : zone.raw_adc;
  const sensorFault = Boolean(payload.sensor_fault) || rawAdc < 50 || rawAdc > 4050;
  const tankEmpty = Boolean(payload.tank_empty);
  const tempC = payload.temperature_c !== undefined ? Number(payload.temperature_c) : zone.temperature_c;
  const moisturePct = payload.moisture_pct !== undefined
    ? Number(clamp(payload.moisture_pct, 0.0, 100.0).toFixed(1))
    : (sensorFault ? zone.moisture_pct : calibrateMoisture(rawAdc, cal.dry_raw, cal.wet_raw));

  let nextValveOpen = Boolean(zone.valve_open);
  let nextState = zone.state;
  let nextSensorStatus = sensorFault ? 'fault' : 'online';
  let nextOpenedAt = zone.valve_opened_at;
  let nextManualCutoffAt = zone.manual_cutoff_at;
  let nextCooldownUntil = zone.cooldown_until;
  let reason = 'steady';

  const prevValveOpen = Boolean(zone.valve_open);
  const elapsedSec = zone.valve_opened_at
    ? Math.max(0, Math.round((nowMs - new Date(zone.valve_opened_at).getTime()) / 1000))
    : 0;

  if (sensorFault || tankEmpty || zone.state === 'FAULT_LOCKED') {
    nextValveOpen = false;
    nextState = 'FAULT_LOCKED';
    nextOpenedAt = null;
    nextManualCutoffAt = null;
    reason = tankEmpty ? 'tank_empty_fault' : 'sensor_open_or_short';
    if (tankEmpty) {
      createAlertIfNotDuplicate(db, zone.id, 'CRITICAL', 'Reservoir Tank Empty',
        `${zone.name} float switch triggered dry-run safety lockout.`);
    } else if (sensorFault) {
      createAlertIfNotDuplicate(db, zone.id, 'CRITICAL', 'Soil Sensor Fault Detected',
        `${zone.name} reported out-of-range ADC (${rawAdc}). Valve locked OFF.`);
    }
  } else if (zone.mode === 'manual') {
    nextState = 'MANUAL';
    if (prevValveOpen) {
      const cutoffMs = zone.manual_cutoff_at ? new Date(zone.manual_cutoff_at).getTime() : Infinity;
      if (nowMs >= cutoffMs || elapsedSec >= zone.max_runtime_sec) {
        nextValveOpen = false;
        nextOpenedAt = null;
        nextManualCutoffAt = null;
        nextCooldownUntil = new Date(nowMs + zone.cooldown_min * 60 * 1000).toISOString();
        reason = 'manual_max_runtime_cutoff';
        createAlertIfNotDuplicate(db, zone.id, 'WARNING', 'Manual Safety Cutoff Triggered',
          `${zone.name} manual valve automatically closed after reaching runtime limit.`);
      }
    }
  } else {
    // Auto mode hysteresis FSM
    if (nextState === 'COOLDOWN') {
      const cdMs = zone.cooldown_until ? new Date(zone.cooldown_until).getTime() : 0;
      if (nowMs >= cdMs) {
        nextState = 'IDLE';
        nextCooldownUntil = null;
      } else {
        nextValveOpen = false;
        reason = 'soak_cooldown_active';
      }
    }

    if (nextState !== 'COOLDOWN') {
      if (!prevValveOpen) {
        if (moisturePct < zone.min_threshold) {
          nextValveOpen = true;
          nextState = 'WATERING';
          nextOpenedAt = nowIso;
          reason = 'below_min_threshold';
        } else {
          nextValveOpen = false;
          nextState = 'IDLE';
          reason = 'moisture_adequate';
        }
      } else {
        if (elapsedSec >= zone.max_runtime_sec) {
          nextValveOpen = false;
          nextState = 'COOLDOWN';
          nextOpenedAt = null;
          nextCooldownUntil = new Date(nowMs + zone.cooldown_min * 60 * 1000).toISOString();
          reason = 'max_runtime_safety_cutoff';
          createAlertIfNotDuplicate(db, zone.id, 'WARNING', 'Max-Runtime Safety Cutoff',
            `${zone.name} reached ${zone.max_runtime_sec}s runtime limit and entered soak cooldown.`);
        } else if (moisturePct >= zone.target_threshold) {
          nextValveOpen = false;
          nextState = 'COOLDOWN';
          nextOpenedAt = null;
          nextCooldownUntil = new Date(nowMs + zone.cooldown_min * 60 * 1000).toISOString();
          reason = 'target_threshold_reached';
        } else {
          nextValveOpen = true;
          nextState = 'WATERING';
          reason = 'watering_in_progress';
        }
      }
    }
  }

  const effectiveFlow = nextValveOpen ? (payload.flow_lpm > 0 ? Number(payload.flow_lpm) : zone.flow_rate_lpm) : 0.0;

  // Log valve state transitions
  if (!prevValveOpen && nextValveOpen) {
    db.prepare(`
      INSERT INTO irrigation_logs (zone_id, trigger_type, action, moisture_before, moisture_after, duration_sec, water_liters, notes, created_at)
      VALUES (?, 'auto_threshold', 'VALVE_OPEN', ?, NULL, 0, 0.0, ?, ?)
    `).run(zone.id, moisturePct, `Auto watering started (${moisturePct}% < ${zone.min_threshold}%)`, nowIso);
  } else if (prevValveOpen && !nextValveOpen) {
    const dur = Math.max(15, elapsedSec || 30);
    const liters = Number(((dur / 60.0) * zone.flow_rate_lpm).toFixed(2));
    const trig = reason.includes('cutoff') ? 'safety_cutoff' : (reason.includes('fault') ? 'fault_lock' : 'auto_threshold');
    const actionName = reason.includes('fault') ? 'FAULT_TRIGGERED' : 'VALVE_CLOSE';
    const openLog = db.prepare(
      "SELECT moisture_before FROM irrigation_logs WHERE zone_id = ? AND action = 'VALVE_OPEN' ORDER BY id DESC LIMIT 1"
    ).get(zone.id);
    const mBefore = openLog ? openLog.moisture_before : zone.moisture_pct;

    db.prepare(`
      INSERT INTO irrigation_logs (zone_id, trigger_type, action, moisture_before, moisture_after, duration_sec, water_liters, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(zone.id, trig, actionName, mBefore, moisturePct, dur, liters, `Valve closed (${reason})`, nowIso);
  }

  db.prepare(`
    UPDATE irrigation_zones
    SET moisture_pct = ?, raw_adc = ?, temperature_c = ?, state = ?, valve_open = ?,
        valve_opened_at = ?, manual_cutoff_at = ?, cooldown_until = ?,
        sensor_status = ?, tank_empty = ?, source_type = ?, updated_at = ?
    WHERE id = ?
  `).run(
    moisturePct, rawAdc, tempC, nextState, nextValveOpen ? 1 : 0,
    nextOpenedAt, nextManualCutoffAt, nextCooldownUntil,
    nextSensorStatus, tankEmpty ? 1 : 0, payload.source_type || zone.source_type, nowIso, zone.id
  );

  db.prepare(`
    INSERT INTO sensor_readings (zone_id, moisture_pct, raw_adc, temperature_c, flow_lpm, valve_open, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(zone.id, moisturePct, rawAdc, tempC, effectiveFlow, nextValveOpen ? 1 : 0, nowIso);

  return {
    device_id: zone.device_id,
    calibrated_moisture_pct: moisturePct,
    desired_valve_open: nextValveOpen,
    state: nextState,
    max_runtime_sec: zone.max_runtime_sec,
    next_poll_sec: nextValveOpen ? 15 : 60,
    reason,
  };
}

module.exports = {
  calibrateMoisture,
  moistureToRawAdc,
  evaluateAndPersistTelemetry,
  createAlertIfNotDuplicate,
};

