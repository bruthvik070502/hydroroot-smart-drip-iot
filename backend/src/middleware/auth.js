const jwt = require('jsonwebtoken');
const config = require('../config');
const { getDb } = require('../db/database');

function sendError(res, status, code, message, details = []) {
  return res.status(status).json({
    error: {
      code,
      message,
      details,
      request_id: `req_${Date.now().toString(36)}`,
    },
  });
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    config.JWT_SECRET,
    { expiresIn: config.JWT_EXPIRES_IN }
  );
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Authentication token is required.');
  }
  const token = header.slice(7).trim();
  try {
    const payload = jwt.verify(token, config.JWT_SECRET);
    const db = getDb();
    const user = db.prepare('SELECT id, full_name, email, role, is_active, created_at FROM users WHERE id = ?').get(payload.sub);
    if (!user) {
      return sendError(res, 401, 'UNAUTHORIZED', 'User account not found.');
    }
    if (!user.is_active) {
      return sendError(res, 403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended by an administrator.');
    }
    req.user = { ...user, is_active: Boolean(user.is_active) };
    return next();
  } catch {
    return sendError(res, 401, 'INVALID_TOKEN', 'Session expired or invalid. Please sign in again.');
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication required.');
    }
    if (!allowedRoles.includes(req.user.role)) {
      return sendError(
        res,
        403,
        'INSUFFICIENT_ROLE',
        `Permission denied. Required role: ${allowedRoles.join(' or ')}.`,
        [{ required_roles: allowedRoles, actual_role: req.user.role }]
      );
    }
    return next();
  };
}

function recordAuditLog(db, actor, action, targetType, targetId, details = {}) {
  db.prepare(`
    INSERT INTO audit_logs (actor_user_id, actor_email, actor_role, action, target_type, target_id, details_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    actor ? actor.id : null,
    actor ? actor.email : 'system@hydroroot.io',
    actor ? actor.role : 'system',
    action,
    targetType,
    String(targetId),
    JSON.stringify(details)
  );
}

function canAccessZone(user, zone) {
  if (!user || !zone) return false;
  if (['admin', 'agronomist', 'technician', 'viewer'].includes(user.role)) return true;
  return zone.user_id === user.id;
}

module.exports = {
  sendError,
  signToken,
  requireAuth,
  requireRole,
  recordAuditLog,
  canAccessZone,
};

