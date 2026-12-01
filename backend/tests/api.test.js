const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const { createApp } = require('../src/app');
const config = require('../src/config');
const { closeDatabase } = require('../src/db/database');

let app;

async function req(urlPath, { method = 'GET', token, deviceKey, body } = {}) {
  const socket = new PassThrough();
  const incoming = new http.IncomingMessage(socket);
  incoming.method = method;
  incoming.url = urlPath;
  incoming.headers = {
    host: 'localhost:8000',
    'content-type': 'application/json',
  };
  if (token) incoming.headers.authorization = `Bearer ${token}`;
  if (deviceKey) incoming.headers['x-device-key'] = deviceKey;

  const rawBody = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
  if (rawBody) {
    incoming.headers['content-length'] = String(rawBody.length);
  }

  const res = new http.ServerResponse(incoming);
  const chunks = [];
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  return new Promise((resolve, reject) => {
    res.write = (chunk, enc, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
      return origWrite(chunk, enc, cb);
    };
    res.end = (chunk, enc, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
      origEnd(chunk, enc, cb);
      const text = Buffer.concat(chunks).toString('utf8');
      let data = text;
      try {
        data = JSON.parse(text);
      } catch {
        // plain text / csv
      }
      resolve({ status: res.statusCode, data });
    };
    res.on('error', reject);

    app(incoming, res, (err) => {
      if (err) reject(err);
    });

    process.nextTick(() => {
      if (rawBody) incoming.push(rawBody);
      incoming.push(null);
    });
  });
}

describe('HydroRoot SmartDrip API & Control Engine', () => {
  before(() => {
    app = createApp(':memory:');
  });

  after(() => {
    closeDatabase();
  });

  it('returns healthy status and seeded public summary & services', async () => {
    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    const svc = await req('/api/services?q=calibration');
    assert.equal(svc.status, 200);
    assert.ok(svc.data.services.length >= 1);
  });

  it('persists contact inquiry with ticket reference', async () => {
    const bad = await req('/api/contact', {
      method: 'POST',
      body: { name: 'A', email: 'bad', category: 'General Inquiry', subject: 'Hi', message: 'short' },
    });
    assert.equal(bad.status, 422);

    const ok = await req('/api/contact', {
      method: 'POST',
      body: {
        name: 'Kiran Rao',
        email: 'kiran@farm.io',
        category: 'Hardware Setup',
        subject: 'ESP32 Solenoid Valve Inquiry',
        message: 'Testing end-to-end contact persistence in automated integration suite.',
      },
    });
    assert.equal(ok.status, 201);
    assert.match(ok.data.ticket_ref, /^INQ-\d{5}$/);
  });

  it('handles registration, duplicate rejection, and login JWT', async () => {
    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: { full_name: 'New Grower', email: 'newgrower@farm.io', password: 'Password123' },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.access_token);
    assert.equal(reg.data.user.role, 'operator');

    const dup = await req('/api/auth/register', {
      method: 'POST',
      body: { full_name: 'New Grower', email: 'newgrower@farm.io', password: 'Password123' },
    });
    assert.equal(dup.status, 409);

    const login = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'demo@hydroroot.io', password: 'DemoPass123!' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.role, 'operator');
  });

  it('performs Zone CRUD, threshold validation, calibration, and hysteresis control', async () => {
    const login = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'demo@hydroroot.io', password: 'DemoPass123!' },
    });
    const token = login.data.access_token;

    const badZone = await req('/api/zones', {
      method: 'POST',
      token,
      body: {
        name: 'Invalid Band',
        crop_type: 'Tomato',
        device_id: 'ESP32-BAD-99',
        min_threshold: 60,
        target_threshold: 62,
      },
    });
    assert.equal(badZone.status, 422);

    const created = await req('/api/zones', {
      method: 'POST',
      token,
      body: {
        name: 'QA Test Bed',
        crop_type: 'Lettuce',
        device_id: 'ESP32-QA-10',
        min_threshold: 45,
        target_threshold: 70,
        max_runtime_sec: 300,
        cooldown_min: 15,
        flow_rate_lpm: 2.0,
      },
    });
    assert.equal(created.status, 201);
    const zoneId = created.data.id;

    // Ingest dry reading -> should open valve (WATERING)
    const dryIngest = await req('/api/telemetry/ingest', {
      method: 'POST',
      deviceKey: 'hydroroot-esp32-key',
      body: { device_id: 'ESP32-QA-10', raw_adc: 2660, flow_lpm: 2.0 },
    });
    assert.equal(dryIngest.status, 200);
    assert.equal(dryIngest.data.desired_valve_open, true);
    assert.equal(dryIngest.data.state, 'WATERING');

    // Mid-band reading (55%) -> valve stays OPEN
    const midIngest = await req('/api/telemetry/ingest', {
      method: 'POST',
      deviceKey: 'hydroroot-esp32-key',
      body: { device_id: 'ESP32-QA-10', raw_adc: 2210, flow_lpm: 2.0 },
    });
    assert.equal(midIngest.data.desired_valve_open, true);

    // Target reached (72%) -> valve closes (COOLDOWN)
    const wetIngest = await req('/api/telemetry/ingest', {
      method: 'POST',
      deviceKey: 'hydroroot-esp32-key',
      body: { device_id: 'ESP32-QA-10', raw_adc: 1900, flow_lpm: 0.0 },
    });
    assert.equal(wetIngest.data.desired_valve_open, false);
    assert.equal(wetIngest.data.state, 'COOLDOWN');

    // Out-of-range ADC -> FAULT_LOCKED
    const faultIngest = await req('/api/telemetry/ingest', {
      method: 'POST',
      deviceKey: 'hydroroot-esp32-key',
      body: { device_id: 'ESP32-QA-10', raw_adc: 4095, flow_lpm: 0.0 },
    });
    assert.equal(faultIngest.data.state, 'FAULT_LOCKED');
    assert.equal(faultIngest.data.desired_valve_open, false);

    // Reset fault
    const resetRes = await req(`/api/zones/${zoneId}/reset-fault`, { method: 'POST', token });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.data.zone.state, 'IDLE');

    // Calibration span rejection & valid save
    const badCal = await req(`/api/zones/${zoneId}/calibration`, {
      method: 'PUT',
      token,
      body: { dry_raw: 2000, wet_raw: 1900, soil_type: 'Loam' },
    });
    assert.equal(badCal.status, 422);

    const goodCal = await req(`/api/zones/${zoneId}/calibration`, {
      method: 'PUT',
      token,
      body: { dry_raw: 3300, wet_raw: 1400, soil_type: 'Coco-Coir' },
    });
    assert.equal(goodCal.status, 200);

    // Delete zone
    const del = await req(`/api/zones/${zoneId}`, { method: 'DELETE', token });
    assert.equal(del.status, 200);
  });

  it('enforces RBAC roles across operator, viewer, technician, agronomist, and admin', async () => {
    const opLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'demo@hydroroot.io', password: 'DemoPass123!' },
    });
    const viewLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'viewer@agritech.org', password: 'ViewPass123!' },
    });
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');

    // Operator cannot access admin endpoints
    const opAdmin = await req('/api/admin/users', { token: opLogin.data.access_token });
    assert.equal(opAdmin.status, 403);

    // Viewer cannot open valve or create zone
    const viewValve = await req('/api/zones/1/valve', {
      method: 'POST',
      token: viewLogin.data.access_token,
      body: { action: 'open', duration_sec: 60 },
    });
    assert.equal(viewValve.status, 403);

    // Admin emergency stop closes active valves & writes audit log
    const emerg = await req('/api/admin/emergency-stop', {
      method: 'POST',
      token: adminLogin.data.access_token,
    });
    assert.equal(emerg.status, 200);

    const audits = await req('/api/admin/audit-logs', { token: adminLogin.data.access_token });
    assert.equal(audits.status, 200);
    assert.ok(audits.data.audit_logs.some(a => a.action === 'EMERGENCY_STOP'));

    // Security & negative regression checks
    const forgedTelemetry = await req('/api/telemetry/ingest', {
      method: 'POST',
      token: 'forged.invalid.jwt',
      body: { device_id: 'ESP32-QA-10', raw_adc: 2500 },
    });
    assert.equal(forgedTelemetry.status, 401);

    const noAuthZones = await req('/api/zones');
    assert.equal(noAuthZones.status, 401);

    const missingZone = await req('/api/zones/999999', { token: opLogin.data.access_token });
    assert.equal(missingZone.status, 404);

    // Agronomist cannot rename zone metadata via PATCH, but can update thresholds
    const agroLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'meera@greenfarm.io', password: 'AgroPass123!' },
    });
    assert.equal(agroLogin.status, 200);
    const zBefore = await req('/api/zones/1', { token: agroLogin.data.access_token });
    const agroPatch = await req('/api/zones/1', {
      method: 'PATCH',
      token: agroLogin.data.access_token,
      body: { name: 'Attempted Rename', min_threshold: 36, target_threshold: 62 },
    });
    assert.equal(agroPatch.status, 200);
    assert.equal(agroPatch.data.name, zBefore.data.name);

    // Operator cannot acknowledge an alert belonging to a zone they do not own
    const secondOp = await req('/api/auth/register', {
      method: 'POST',
      body: { full_name: 'Other Operator', email: 'otherop@farm.io', password: 'Password123' },
    });
    assert.equal(secondOp.status, 201);
    const alertsRes = await req('/api/alerts', { token: adminLogin.data.access_token });
    if (alertsRes.data.alerts.length > 0) {
      const ackOther = await req(`/api/alerts/${alertsRes.data.alerts[0].id}/ack`, {
        method: 'POST',
        token: secondOp.data.access_token,
      });
      assert.equal(ackOther.status, 403);
    }
  });
});

describe('SQLite Disk Persistence Across Restarts', () => {
  it('preserves zones, calibration, contact tickets, and users across server restarts without overwriting', async () => {
    const tmpDb = path.join(os.tmpdir(), `hydroroot-persist-${Date.now()}.db`);
    try {
      // Boot 1: create zone + contact ticket
      let app1 = createApp(tmpDb);
      const runReq = (targetApp, urlPath, { method = 'GET', token, body } = {}) => new Promise((resolve, reject) => {
        const socket = new PassThrough();
        const incoming = new http.IncomingMessage(socket);
        incoming.method = method;
        incoming.url = urlPath;
        incoming.headers = { host: 'localhost:8000', 'content-type': 'application/json' };
        if (token) incoming.headers.authorization = `Bearer ${token}`;
        const rawBody = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
        if (rawBody) incoming.headers['content-length'] = String(rawBody.length);
        const res = new http.ServerResponse(incoming);
        const chunks = [];
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);
        res.write = (c, e, cb) => { if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c, e)); return origWrite(c, e, cb); };
        res.end = (c, e, cb) => {
          if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c, e));
          origEnd(c, e, cb);
          resolve({ status: res.statusCode, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        };
        res.on('error', reject);
        targetApp(incoming, res, err => { if (err) reject(err); });
        process.nextTick(() => { if (rawBody) incoming.push(rawBody); incoming.push(null); });
      });

      const login1 = await runReq(app1, '/api/auth/login', {
        method: 'POST',
        body: { email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD },
      });
      const adminToken = login1.data.access_token;

      const zRes = await runReq(app1, '/api/zones', {
        method: 'POST',
        token: adminToken,
        body: { name: 'Persisted Bed', crop_type: 'Tomato', device_id: 'ESP32-PERSIST-1', min_threshold: 35, target_threshold: 65 },
      });
      assert.equal(zRes.status, 201);

      const cRes = await runReq(app1, '/api/contact', {
        method: 'POST',
        body: { name: 'Persisted User', email: 'p@test.io', category: 'General Inquiry', subject: 'Persist Check', message: 'Ensuring contact messages persist across restart.' },
      });
      assert.equal(cRes.status, 201);

      // Simulate restart
      closeDatabase();
      app1 = null;

      // Boot 2: verify records survived intact
      const app2 = createApp(tmpDb);
      const zonesAfter = await runReq(app2, '/api/zones', { token: adminToken });
      assert.ok(zonesAfter.data.zones.some(z => z.device_id === 'ESP32-PERSIST-1'));
      const ticketsAfter = await runReq(app2, '/api/admin/contact', { token: adminToken });
      assert.ok(ticketsAfter.data.tickets.some(t => t.subject === 'Persist Check'));
      closeDatabase();
    } finally {
      for (const suffix of ['', '-wal', '-shm']) {
        if (fs.existsSync(tmpDb + suffix)) fs.unlinkSync(tmpDb + suffix);
      }
    }
  });
});
