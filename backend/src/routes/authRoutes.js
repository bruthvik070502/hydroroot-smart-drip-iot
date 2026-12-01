const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { getDb } = require('../db/database');
const { requireAuth, sendError, signToken } = require('../middleware/auth');

const router = express.Router();

const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please enter a valid email address').transform(v => v.toLowerCase()),
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[0-9]/, 'Password must include a number'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').transform(v => v.toLowerCase()),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(80).optional(),
  current_password: z.string().optional(),
  new_password: z.string().min(8).regex(/[A-Z]/).regex(/[0-9]/).optional(),
});

router.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message,
      parsed.error.errors.map(e => ({ field: e.path.join('.'), issue: e.message }))
    );
  }

  const db = getDb();
  const { full_name, email, password } = parsed.data;
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return sendError(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.', [
      { field: 'email', issue: 'already_registered' },
    ]);
  }

  const hash = bcrypt.hashSync(password, 10);
  const result = db.prepare(
    "INSERT INTO users (full_name, email, password_hash, role, is_active) VALUES (?, ?, ?, 'operator', 1)"
  ).run(full_name, email, hash);

  const user = db.prepare(
    'SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = ?'
  ).get(Number(result.lastInsertRowid));

  const token = signToken(user);
  return res.status(201).json({
    access_token: token,
    token_type: 'bearer',
    expires_in: 86400,
    user: { ...user, is_active: Boolean(user.is_active) },
  });
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);
  }

  const db = getDb();
  const { email, password } = parsed.data;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return sendError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  if (!user.is_active) {
    return sendError(res, 403, 'ACCOUNT_SUSPENDED', 'This account has been suspended by an administrator.');
  }

  const token = signToken(user);
  return res.json({
    access_token: token,
    token_type: 'bearer',
    expires_in: 86400,
    user: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      is_active: Boolean(user.is_active),
      created_at: user.created_at,
    },
  });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

router.patch('/me', requireAuth, (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 422, 'VALIDATION_ERROR', parsed.error.errors[0].message);
  }

  const db = getDb();
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const { full_name, current_password, new_password } = parsed.data;

  let nextHash = userRow.password_hash;
  if (new_password) {
    if (!current_password || !bcrypt.compareSync(current_password, userRow.password_hash)) {
      return sendError(res, 400, 'INVALID_PASSWORD', 'Current password is incorrect.');
    }
    nextHash = bcrypt.hashSync(new_password, 10);
  }

  const nextName = full_name || userRow.full_name;
  db.prepare('UPDATE users SET full_name = ?, password_hash = ? WHERE id = ?').run(nextName, nextHash, req.user.id);

  const updated = db.prepare(
    'SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = ?'
  ).get(req.user.id);
  return res.json({ user: { ...updated, is_active: Boolean(updated.is_active) }, message: 'Profile updated successfully.' });
});

module.exports = router;

