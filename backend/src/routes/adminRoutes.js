const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const config = require('../config');
const { getDb } = require('../db/database');
const { recordAuditLog, requireAuth, requireRole, sendError } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

const createUserSchema = z.object({
  full_name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().transform(v => v.toLowerCase()),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'operator', 'agronomist', 'technician', 'viewer']),
});

const updateUserSchema = z.object({
  role: z.enum(['admin', 'operator', 'agronomist', 'technician', 'viewer']).optional(),
  is_active: z.boolean().optional(),
});

const updateTicketSchema = z.object({
  status: z.enum(['received', 'in_progress', 'resolved']),
  admin_notes: z.string().max(1000).optional(),
});

const serviceCreateSchema = z.object({
  title: z.string().trim().min(3).max(100),
  category: z.enum(['Automation', 'Hardware Integration', 'Analytics', 'Support & Calibration']),
  summary: z.string().trim().min(10).max(300),
  complexity: z.enum(['Plug & Play', 'Guided', 'Standard', 'Enterprise']),
  featured: z.boolean().default(false),
  hardware: z.string().trim().min(2).max(150).default('ESP32 + Capacitive Sensor'),
  sla: z.string().trim().min(2).max(120).default('24/7 automated monitoring'),
});

router.get('/overview', (_req, res) => {
  const db = getDb();
  const totalUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  const totalZones = db.prepare('SELECT COUNT(*) AS cnt FROM irrigation_zones').get().cnt;
  const openValves = db.prepare('SELECT COUNT(*) AS cnt FROM irrigation_zones WHERE valve_open = 1').get().cnt;
  const openTickets = db.prepare("SELECT COUNT(*) AS cnt FROM contact_messages WHERE status != 'resolved'").get().cnt;
  const criticalAlerts = db.prepare("SELECT COUNT(*) AS cnt FROM alerts WHERE severity = 'CRITICAL' AND acknowledged = 0").get().cnt;
  const activeZones = db.prepare(`
    SELECT z.id, z.name, z.device_id, z.moisture_pct, z.state, z.valve_open, u.full_name AS owner_name
    FROM irrigation_zones z
    JOIN users u ON u.id = z.user_id
    ORDER BY z.valve_open DESC, z.id ASC
  `).all().map(z => ({ ...z, valve_open: Boolean(z.valve_open) }));

  return res.json({
    kpis: {
      total_users: totalUsers,
      total_zones: totalZones,
      open_valves: openValves,
      open_tickets: openTickets,
      critical_alerts: criticalAlerts,
    },
    zones: activeZones,
  });
});

router.post('/emergency-stop', (req, res) => {
  const db = getDb();
  const openZones = db.prepare('SELECT * FROM irrigation_zones WHERE valve_open = 1').all();
  const nowIso = new Date().toISOString();

  for (const z of openZones) {
    const cdIso = new Date(Date.now() + z.cooldown_min * 60 * 1000).toISOString();
    db.prepare(`
      UPDATE irrigation_zones
      SET valve_open = 0, state = 'COOLDOWN', valve_opened_at = NULL, manual_cutoff_at = NULL, cooldown_until = ?, updated_at = ?
      WHERE id = ?
    `).run(cdIso, nowIso, z.id);

    db.prepare(`
      INSERT INTO irrigation_logs (zone_id, trigger_type, action, moisture_before, moisture_after, duration_sec, water_liters, notes, created_at)
      VALUES (?, 'safety_cutoff', 'VALVE_CLOSE', ?, ?, 30, ?, 'Admin Emergency Close All Valves', ?)
    `).run(z.id, z.moisture_pct, z.moisture_pct, Number((0.5 * z.flow_rate_lpm).toFixed(2)), nowIso);
  }

  recordAuditLog(db, req.user, 'EMERGENCY_STOP', 'system', 'all_valves', { closed_count: openZones.length });
  return res.json({
    closed_valves_count: openZones.length,
    message: openZones.length > 0
      ? `Emergency stop executed: ${openZones.length} active valve(s) forced closed.`
      : 'All valves were already closed.',
  });
});

router.get('/users', (req, res) => {
  const db = getDb();
  const { q = '', role = 'all', is_active = 'all' } = req.query;
  let users = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.role, u.is_active, u.created_at,
           (SELECT COUNT(*) FROM irrigation_zones z WHERE z.user_id = u.id) AS zone_count
    FROM users u
    ORDER BY u.id ASC
  `).all().map(u => ({ ...u, is_active: Boolean(u.is_active) }));

  if (q) {
    const term = String(q).toLowerCase();
    users = users.filter(u => u.full_name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term));
  }
  if (role && role !== 'all') users = users.filter(u => u.role === role);
  if (is_active === 'true') users = users.filter(u => u.is_active);
  if (is_active === 'false') users = users.filter(u => !u.is_active);

  return res.json({ users, roles: config.ROLES });
});

router.post('/users', (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);

  const db = getDb();
  const { full_name, email, password, role } = parsed.data;
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    return sendError(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.');
  }

  const ins = db.prepare(
    'INSERT INTO users (full_name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, 1)'
  ).run(full_name, email, bcrypt.hashSync(password, 10), role);
  const newId = Number(ins.lastInsertRowid);

  recordAuditLog(db, req.user, 'USER_CREATED', 'user', newId, { email, role });
  const created = db.prepare('SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = ?').get(newId);
  return res.status(201).json({ user: { ...created, is_active: Boolean(created.is_active), zone_count: 0 } });
});

router.patch('/users/:userId', (req, res) => {
  const targetId = Number(req.params.userId);
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);

  if (targetId === req.user.id) {
    return sendError(res, 400, 'SELF_LOCKOUT_GUARD', 'You cannot modify your own active admin role or suspend yourself.');
  }

  const db = getDb();
  const target = db.prepare('SELECT id, full_name, email, role, is_active FROM users WHERE id = ?').get(targetId);
  if (!target) return sendError(res, 404, 'NOT_FOUND', 'User not found.');

  const nextRole = parsed.data.role !== undefined ? parsed.data.role : target.role;
  const nextActive = parsed.data.is_active !== undefined ? (parsed.data.is_active ? 1 : 0) : target.is_active;

  db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(nextRole, nextActive, targetId);

  if (nextRole !== target.role) {
    recordAuditLog(db, req.user, 'ROLE_CHANGED', 'user', targetId, { from: target.role, to: nextRole, email: target.email });
  }
  if (nextActive !== target.is_active) {
    recordAuditLog(db, req.user, nextActive ? 'USER_REACTIVATED' : 'USER_SUSPENDED', 'user', targetId, { email: target.email });
  }

  const updated = db.prepare('SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = ?').get(targetId);
  return res.json({ user: { ...updated, is_active: Boolean(updated.is_active) } });
});

router.get('/contact', (req, res) => {
  const db = getDb();
  const { status = 'all', q = '' } = req.query;
  let rows = db.prepare('SELECT * FROM contact_messages ORDER BY id DESC').all();
  if (status && status !== 'all') rows = rows.filter(r => r.status === status);
  if (q) {
    const term = String(q).toLowerCase();
    rows = rows.filter(r =>
      r.ticket_ref.toLowerCase().includes(term) ||
      r.name.toLowerCase().includes(term) ||
      r.subject.toLowerCase().includes(term)
    );
  }
  return res.json({ tickets: rows });
});

router.patch('/contact/:id', (req, res) => {
  const parsed = updateTicketSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);

  const db = getDb();
  const ticket = db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(Number(req.params.id));
  if (!ticket) return sendError(res, 404, 'NOT_FOUND', 'Inquiry ticket not found.');

  db.prepare('UPDATE contact_messages SET status = ?, admin_notes = ? WHERE id = ?').run(
    parsed.data.status,
    parsed.data.admin_notes ?? ticket.admin_notes,
    ticket.id
  );
  recordAuditLog(db, req.user, 'TICKET_UPDATED', 'contact_message', ticket.ticket_ref, { status: parsed.data.status });
  const updated = db.prepare('SELECT * FROM contact_messages WHERE id = ?').get(ticket.id);
  return res.json({ ticket: updated });
});

router.post('/services', (req, res) => {
  const parsed = serviceCreateSchema.safeParse(req.body);
  if (!parsed.success) return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);

  const db = getDb();
  const d = parsed.data;
  const slug = d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-4);
  const specs = { deliverables: [d.summary], hardware: d.hardware, sla: d.sla };
  const ins = db.prepare(
    'INSERT INTO services_catalog (slug, title, category, summary, complexity, specs_json, featured) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(slug, d.title, d.category, d.summary, d.complexity, JSON.stringify(specs), d.featured ? 1 : 0);

  recordAuditLog(db, req.user, 'SERVICE_CREATED', 'service', slug, { title: d.title });
  const created = db.prepare('SELECT * FROM services_catalog WHERE id = ?').get(Number(ins.lastInsertRowid));
  return res.status(201).json({ service: { ...created, featured: Boolean(created.featured), specs } });
});

router.delete('/services/:id', (req, res) => {
  const db = getDb();
  const svc = db.prepare('SELECT * FROM services_catalog WHERE id = ?').get(Number(req.params.id));
  if (!svc) return sendError(res, 404, 'NOT_FOUND', 'Service not found.');
  db.prepare('DELETE FROM services_catalog WHERE id = ?').run(svc.id);
  recordAuditLog(db, req.user, 'SERVICE_DELETED', 'service', svc.slug, { title: svc.title });
  return res.json({ deleted: true, id: svc.id });
});

router.get('/audit-logs', (req, res) => {
  const db = getDb();
  const { action = 'all', q = '' } = req.query;
  let rows = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all();
  if (action && action !== 'all') rows = rows.filter(r => r.action === action);
  if (q) {
    const term = String(q).toLowerCase();
    rows = rows.filter(r => r.actor_email.toLowerCase().includes(term) || r.action.toLowerCase().includes(term));
  }
  return res.json({ audit_logs: rows });
});

module.exports = router;

