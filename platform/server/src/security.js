import crypto from 'node:crypto';
import { mapResult, statement } from './query-compat.js';
import {
  getClientIp,
  nowIso,
  parseJson,
  randomPublicId,
  safeEqual,
} from './util.js';

const PASSWORD_ITERATIONS = 210_000;
const PASSWORD_KEY_LENGTH = 32;
const PASSWORD_DIGEST = 'sha256';

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto
    .pbkdf2Sync(String(password), salt, PASSWORD_ITERATIONS, PASSWORD_KEY_LENGTH, PASSWORD_DIGEST)
    .toString('hex');
  return { hash, salt };
}

export function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const candidate = crypto
    .pbkdf2Sync(String(password), salt, PASSWORD_ITERATIONS, PASSWORD_KEY_LENGTH, PASSWORD_DIGEST)
    .toString('hex');
  return safeEqual(candidate, expectedHash);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function tokenFromRequest(req) {
  const header = String(req.headers.authorization || '');
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function createSession(db, userId, { ttlMs, ip, userAgent }) {
  const token = crypto.randomBytes(32).toString('base64url');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const result = statement(db,
    `INSERT INTO sessions (user_id, token_hash, created_at, expires_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(userId, hashToken(token), createdAt, expiresAt, ip || null, String(userAgent || '').slice(0, 300));
  return mapResult(result, () => ({ token, expiresAt, createdAt }));
}

export function authenticate(db, req) {
  const token = tokenFromRequest(req);
  if (!token) return null;

  const row = statement(db,
    `SELECT
       s.id AS "sessionId",
       s.expires_at AS "expiresAt",
       s.revoked_at AS "revokedAt",
       u.id AS "userId",
       u.phone,
       u.name,
       u.role,
       u.status AS "userStatus"
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
  ).get(hashToken(token));

  return mapResult(row, row => {
  if (!row || row.revokedAt) return null;
  if (new Date(row.expiresAt).getTime() <= Date.now()) return null;
  if (row.userStatus !== 'active') return null;

  return {
    token,
    session: { id: row.sessionId, expiresAt: row.expiresAt },
    user: {
      id: row.userId,
      phone: row.phone,
      name: row.name,
      role: row.role,
      status: row.userStatus,
    },
  };
  });
}

export function revokeSession(db, sessionId) {
  return statement(db,'UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .run(nowIso(), sessionId);
}

export function revokeAllUserSessions(db, userId, exceptSessionId = null) {
  if (exceptSessionId) {
    return statement(db,
      `UPDATE sessions SET revoked_at = ?
       WHERE user_id = ? AND revoked_at IS NULL AND id <> ?`,
    ).run(nowIso(), userId, exceptSessionId);
  }
  return statement(db,'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .run(nowIso(), userId);
}

export function requestContext(req, user = null, config) {
  return {
    user,
    ip: getClientIp(req, config?.trustProxy || false),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
  };
}

export function audit(db, context, action, entityType = null, entityId = null, detail = {}) {
  return statement(db,
    `INSERT INTO audit_logs
      (actor_user_id, actor_role, action, entity_type, entity_id, detail, ip, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    context?.user?.id || null,
    context?.user?.role || 'anonymous',
    action,
    entityType,
    entityId === null || entityId === undefined ? null : String(entityId),
    JSON.stringify(detail ?? {}),
    context?.ip || null,
    context?.userAgent || null,
    nowIso(),
  );
}

export function notify(db, userId, type, title, body, data = {}) {
  const result = statement(db,
    `INSERT INTO notifications (user_id, type, title, body, data, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(userId, type, title, body, JSON.stringify(data ?? {}), nowIso());
  return mapResult(result, row => Number(row.lastInsertRowid));
}

export function notifyAdmins(db, type, title, body, data = {}) {
  const admins = statement(db,"SELECT id FROM users WHERE role = 'admin' AND status = 'active'").all();
  return mapResult(admins, rows => {
    // Keep old SQLite transactions synchronous; PostgreSQL waits for every insert.
    const results = rows.map(admin => notify(db, admin.id, type, title, body, data));
    return typeof db.prepare === 'function' ? undefined : Promise.all(results);
  });
}

export function listNotifications(db, userId, { unreadOnly = false, limit = 50 } = {}) {
  const rows = unreadOnly
    ? statement(db,
      `SELECT * FROM notifications
       WHERE user_id = ? AND read_at IS NULL
       ORDER BY created_at DESC LIMIT ?`,
    ).all(userId, limit)
    : statement(db,
      `SELECT * FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC LIMIT ?`,
    ).all(userId, limit);

  return mapResult(rows, rows => rows.map((row) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: parseJson(row.data, {}),
    readAt: row.read_at,
    createdAt: row.created_at,
  })));
}

export function markNotificationRead(db, userId, notificationId) {
  const result = statement(db,
    'UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL',
  ).run(nowIso(), notificationId, userId);
  return mapResult(result, row => row.changes > 0);
}

export function markAllNotificationsRead(db, userId) {
  const result = statement(db,
    'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL',
  ).run(nowIso(), userId);
  return mapResult(result, row => row.changes);
}

export function unreadNotificationCount(db, userId) {
  const row = statement(db,
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL',
  ).get(userId);
  return mapResult(row, row => Number(row?.count || 0));
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

export function requireRole(user, roles) {
  return roles.includes(user?.role);
}

export function publicId(prefix) {
  return randomPublicId(prefix);
}

const buckets = new Map();

function pruneBuckets(now) {
  if (buckets.size < 10_000) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function checkRateLimit(key, max, windowMs) {
  const now = Date.now();
  pruneBuckets(now);
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count <= max) return { allowed: true, remaining: max - bucket.count, retryAfter: 0 };
  return {
    allowed: false,
    remaining: 0,
    retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
  };
}

export function rateLimit(req, config, name, max, windowMs) {
  if (!config.rateLimitEnabled) return { allowed: true, remaining: max, retryAfter: 0 };
  const ip = getClientIp(req, config.trustProxy);
  return checkRateLimit(`${name}:${ip}`, max, windowMs);
}

export function resetRateLimits() {
  buckets.clear();
}
