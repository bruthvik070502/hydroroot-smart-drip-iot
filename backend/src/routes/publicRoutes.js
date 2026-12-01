const express = require('express');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { sendError } = require('../middleware/auth');

const router = express.Router();

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please enter a valid email address'),
  category: z.enum(['General Inquiry', 'Hardware Setup', 'Sensor Calibration', 'Commercial Quote', 'Bug Report']),
  subject: z.string().trim().min(4, 'Subject must be at least 4 characters').max(120),
  message: z.string().trim().min(15, 'Message must be at least 15 characters').max(2000),
});

router.get('/health', (_req, res) => {
  try {
    const db = getDb();
    db.prepare('SELECT 1 AS ok').get();
    return res.json({ status: 'ok', database: 'connected', version: '1.0.0' });
  } catch (err) {
    return res.status(503).json({ status: 'error', database: 'disconnected', message: err.message });
  }
});

router.get('/public/summary', (_req, res) => {
  const db = getDb();
  const zonesCount = db.prepare('SELECT COUNT(*) AS cnt FROM irrigation_zones').get().cnt;
  const cyclesCount = db.prepare("SELECT COUNT(*) AS cnt FROM irrigation_logs WHERE action = 'VALVE_CLOSE'").get().cnt;
  const servicesCount = db.prepare('SELECT COUNT(*) AS cnt FROM services_catalog').get().cnt;
  return res.json({
    active_zones: zonesCount,
    completed_cycles: cyclesCount,
    services_available: servicesCount,
    avg_water_saved_pct: 41.2,
  });
});

router.get('/services', (req, res) => {
  const db = getDb();
  const { q = '', category = 'All', sort = 'recommended' } = req.query;
  let rows = db.prepare('SELECT * FROM services_catalog ORDER BY featured DESC, id ASC').all().map(s => ({
    ...s,
    featured: Boolean(s.featured),
    specs: JSON.parse(s.specs_json),
  }));

  if (category && category !== 'All') {
    rows = rows.filter(s => s.category === category);
  }
  if (q) {
    const term = String(q).toLowerCase();
    rows = rows.filter(s =>
      s.title.toLowerCase().includes(term) ||
      s.summary.toLowerCase().includes(term) ||
      s.category.toLowerCase().includes(term)
    );
  }
  if (sort === 'alpha') {
    rows.sort((a, b) => a.title.localeCompare(b.title));
  } else if (sort === 'complexity') {
    const rank = { 'Plug & Play': 1, 'Guided': 2, 'Standard': 3, 'Enterprise': 4 };
    rows.sort((a, b) => (rank[a.complexity] || 9) - (rank[b.complexity] || 9));
  }

  return res.json({ services: rows });
});

router.post('/contact', (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message,
      parsed.error.errors.map(e => ({ field: e.path.join('.'), issue: e.message }))
    );
  }

  const db = getDb();
  const d = parsed.data;
  const nextId = (db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM contact_messages').get().max_id || 0) + 1;
  const ticketRef = `INQ-${String(nextId).padStart(5, '0')}`;
  const nowIso = new Date().toISOString();

  const ins = db.prepare(`
    INSERT INTO contact_messages (ticket_ref, name, email, category, subject, message, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'received', ?)
  `).run(ticketRef, d.name, d.email, d.category, d.subject, d.message, nowIso);

  return res.status(201).json({
    id: Number(ins.lastInsertRowid),
    ticket_ref: ticketRef,
    status: 'received',
    created_at: nowIso,
    message: `Your inquiry has been logged under ticket ${ticketRef}.`,
  });
});

module.exports = router;

