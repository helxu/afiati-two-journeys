import {
  assert,
  cleanText,
  normalizePhone,
  nowIso,
  passwordProblem,
} from '../util.js';
import {
  audit,
  checkRateLimit,
  createSession,
  hashPassword,
  notifyAdmins,
  revokeAllUserSessions,
  revokeSession,
  verifyPassword,
} from '../security.js';
import { getMePayload as buildMePayload } from '../domain.js';
import { getClientIp } from '../util.js';

function loginKey(req, config, phone) {
  return `login:${getClientIp(req, config.trustProxy)}:${phone}`;
}

function validateRegistration(body) {
  const phone = normalizePhone(body.phone);
  assert(phone.length >= 7 && phone.length <= 15, 400, 'VALIDATION', 'رقم الهاتف غير صالح');
  const name = cleanText(body.name, 80);
  assert(name.length >= 2, 400, 'VALIDATION', 'الاسم مطلوب');
  const problem = passwordProblem(body.password);
  assert(!problem, 400, 'WEAK_PASSWORD', problem || 'كلمة المرور غير صالحة');
  return { phone, name, password: String(body.password) };
}

function providerFields(body, role) {
  const base = validateRegistration(body);
  const providerName = cleanText(body.providerName || body.name, 120);
  const city = cleanText(body.city, 60);
  const area = cleanText(body.area, 80);
  const address = cleanText(body.address, 200);
  const licenseNumber = cleanText(body.licenseNumber, 60).toUpperCase();
  const description = cleanText(body.description, 500);
  const managerName = cleanText(body.managerName, 80) || base.name;

  assert(providerName.length >= 2, 400, 'VALIDATION', 'اسم المنشأة مطلوب');
  assert(city.length >= 2, 400, 'VALIDATION', 'المدينة مطلوبة');
  assert(area.length >= 2, 400, 'VALIDATION', 'المنطقة مطلوبة');
  assert(address.length >= 3, 400, 'VALIDATION', 'العنوان مطلوب');
  assert(licenseNumber.length >= 3, 400, 'VALIDATION', 'رقم الترخيص مطلوب');

  return {
    ...base,
    name: managerName,
    providerName,
    city,
    area,
    address,
    licenseNumber,
    description,
    role,
  };
}

export const authRoutes = [
  {
    method: 'POST',
    path: '/api/auth/register/patient',
    handler({ db, body, req, res, config, context, send }) {
      const limit = checkRateLimit(
        `register:${getClientIp(req, config.trustProxy)}`,
        config.rateLimitEnabled ? 5 : 10_000,
        60 * 60 * 1000,
      );
      if (!limit.allowed) {
        return send(429, { error: { code: 'RATE_LIMITED', message: 'محاولات تسجيل كثيرة، حاول لاحقاً' } }, {
          'Retry-After': String(limit.retryAfter),
        });
      }

      const data = validateRegistration(body);
      assert(!db.prepare('SELECT id FROM users WHERE phone = ?').get(data.phone), 409, 'PHONE_TAKEN', 'رقم الهاتف مسجل مسبقاً');

      const { hash, salt } = hashPassword(data.password);
      const at = nowIso();
      const result = db.prepare(
        `INSERT INTO users
          (phone, name, password_hash, password_salt, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'patient', 'active', ?, ?)`,
      ).run(data.phone, data.name, hash, salt, at, at);
      const userId = Number(result.lastInsertRowid);
      const session = createSession(db, userId, {
        ttlMs: config.sessionTtlMs,
        ip: context.ip,
        userAgent: context.userAgent,
      });
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      audit(db, { ...context, user: { id: userId, role: 'patient' } }, 'patient_register', 'user', userId, {
        phone: data.phone,
      });

      return send(201, {
        token: session.token,
        expiresAt: session.expiresAt,
        ...buildMePayload(db, user, session),
      });
    },
  },
  {
    method: 'POST',
    path: '/api/auth/register/provider',
    handler({ db, body, req, res, config, context, send }) {
      const limit = checkRateLimit(
        `register-provider:${getClientIp(req, config.trustProxy)}`,
        config.rateLimitEnabled ? 5 : 10_000,
        60 * 60 * 1000,
      );
      if (!limit.allowed) {
        return send(429, { error: { code: 'RATE_LIMITED', message: 'محاولات تسجيل كثيرة، حاول لاحقاً' } }, {
          'Retry-After': String(limit.retryAfter),
        });
      }

      const role = String(body.role || '');
      assert(['clinic', 'pharmacy'].includes(role), 400, 'VALIDATION', 'نوع الحساب يجب أن يكون clinic أو pharmacy');
      const data = providerFields(body, role);
      assert(!db.prepare('SELECT id FROM users WHERE phone = ?').get(data.phone), 409, 'PHONE_TAKEN', 'رقم الهاتف مسجل مسبقاً');

      const table = role === 'clinic' ? 'clinics' : 'pharmacies';
      assert(
        !db.prepare(`SELECT id FROM ${table} WHERE license_number = ?`).get(data.licenseNumber),
        409,
        'LICENSE_TAKEN',
        'رقم الترخيص مسجل مسبقاً',
      );

      const { hash, salt } = hashPassword(data.password);
      const at = nowIso();
      db.exec('BEGIN IMMEDIATE;');
      try {
        const userResult = db.prepare(
          `INSERT INTO users
            (phone, name, password_hash, password_salt, role, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
        ).run(data.phone, data.name, hash, salt, role, at, at);
        const userId = Number(userResult.lastInsertRowid);

        const providerResult = db.prepare(
          `INSERT INTO ${table}
            (user_id, name, city, area, address, phone, license_number, description, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        ).run(
          userId,
          data.providerName,
          data.city,
          data.area,
          data.address,
          data.phone,
          data.licenseNumber,
          data.description,
          at,
          at,
        );

        const providerId = Number(providerResult.lastInsertRowid);
        notifyAdmins(
          db,
          'provider_application',
          'طلب انضمام جديد',
          `${data.providerName} — ${role === 'clinic' ? 'عيادة' : 'صيدلية'} بانتظار التحقق.`,
          { providerType: role, providerId, licenseNumber: data.licenseNumber },
        );
        audit(db, { ...context, user: { id: userId, role } }, 'provider_register', role, providerId, {
          name: data.providerName,
          licenseNumber: data.licenseNumber,
        });

        const session = createSession(db, userId, {
          ttlMs: config.sessionTtlMs,
          ip: context.ip,
          userAgent: context.userAgent,
        });
        const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
        db.exec('COMMIT;');
        return send(201, {
          token: session.token,
          expiresAt: session.expiresAt,
          ...buildMePayload(db, user, session),
        });
      } catch (error) {
        try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
        throw error;
      }
    },
  },
  {
    method: 'POST',
    path: '/api/auth/login',
    handler({ db, body, req, res, config, context, send }) {
      const phone = normalizePhone(body.phone);
      assert(phone, 400, 'VALIDATION', 'رقم الهاتف مطلوب');
      assert(body.password, 400, 'VALIDATION', 'كلمة المرور مطلوبة');

      const limit = checkRateLimit(
        loginKey(req, config, phone),
        config.rateLimitEnabled ? 10 : 10_000,
        15 * 60 * 1000,
      );
      if (!limit.allowed) {
        return send(429, { error: { code: 'RATE_LIMITED', message: 'محاولات دخول كثيرة، حاول بعد قليل' } }, {
          'Retry-After': String(limit.retryAfter),
        });
      }

      const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
      if (!user || !verifyPassword(body.password, user.password_salt, user.password_hash)) {
        audit(db, context, 'login_failed', 'user', null, { phone });
        return send(401, { error: { code: 'INVALID_CREDENTIALS', message: 'رقم الهاتف أو كلمة المرور غير صحيحة' } });
      }
      if (user.status !== 'active') {
        audit(db, { ...context, user: { id: user.id, role: user.role } }, 'login_blocked', 'user', user.id, {});
        return send(403, { error: { code: 'ACCOUNT_SUSPENDED', message: 'الحساب موقوف. تواصل مع الإدارة.' } });
      }

      const session = createSession(db, user.id, {
        ttlMs: config.sessionTtlMs,
        ip: context.ip,
        userAgent: context.userAgent,
      });
      db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
        .run(nowIso(), nowIso(), user.id);
      audit(db, { ...context, user: { id: user.id, role: user.role } }, 'login_success', 'user', user.id, {
        phone,
      });

      return send(200, {
        token: session.token,
        expiresAt: session.expiresAt,
        ...buildMePayload(db, user, session),
      });
    },
  },
  {
    method: 'POST',
    path: '/api/auth/logout',
    auth: true,
    handler({ db, context, session, send }) {
      revokeSession(db, session.id);
      audit(db, context, 'logout', 'session', session.id, {});
      return send(200, { ok: true });
    },
  },
  {
    method: 'GET',
    path: '/api/auth/me',
    auth: true,
    handler({ db, user, session, send }) {
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
      return send(200, buildMePayload(db, row, session));
    },
  },
  {
    method: 'POST',
    path: '/api/auth/change-password',
    auth: true,
    handler({ db, body, user, session, context, send }) {
      assert(body.currentPassword, 400, 'VALIDATION', 'كلمة المرور الحالية مطلوبة');
      const problem = passwordProblem(body.newPassword);
      assert(!problem, 400, 'WEAK_PASSWORD', problem || 'كلمة المرور الجديدة غير صالحة');

      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
      if (!row || !verifyPassword(body.currentPassword, row.password_salt, row.password_hash)) {
        return send(401, { error: { code: 'INVALID_CREDENTIALS', message: 'كلمة المرور الحالية غير صحيحة' } });
      }

      const { hash, salt } = hashPassword(String(body.newPassword));
      db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?')
        .run(hash, salt, nowIso(), user.id);
      revokeAllUserSessions(db, user.id, session.id);
      audit(db, context, 'password_change', 'user', user.id, {});
      return send(200, { ok: true });
    },
  },
];
