import {
  assert,
  cleanText,
  intValue,
  normalizeArabic,
  nowIso,
  parseJson,
  parsePagination,
} from '../util.js';
import {
  audit,
  notify,
  revokeAllUserSessions,
} from '../security.js';
import {
  BOOKING_SELECT,
  RESERVATION_SELECT,
} from '../domain.js';
import { atomicWorkflow, statement, isUniqueViolation } from '../query-compat.js';

const PROVIDER_TABLES = {
  clinic: 'clinics',
  pharmacy: 'pharmacies',
};

function providerTable(type) {
  const table = Object.hasOwn(PROVIDER_TABLES, type) ? PROVIDER_TABLES[type] : null;
  assert(table, 400, 'VALIDATION', 'نوع المنشأة يجب أن يكون clinic أو pharmacy');
  return table;
}

function notifyProvider(db, provider, type, title, body, data = {}) {
  return notify(db, provider.user_id, type, title, body, data);
}

function parseAuditRow(row) {
  return {
    ...row,
    detail: parseJson(row.detail, {}),
  };
}

function lockClause(tx) {
  return typeof tx.prepare === 'function' ? '' : ' FOR NO KEY UPDATE';
}

function* lockProvider(tx, table, id) {
  const scope = yield statement(tx, `SELECT user_id FROM ${table} WHERE id = ?`).get(id);
  if (!scope) return null;
  const account = yield statement(tx, 'SELECT id FROM users WHERE id = ?' + lockClause(tx)).get(scope.user_id);
  if (!account) return null;
  return (yield statement(tx, `SELECT * FROM ${table} WHERE id = ? AND user_id = ?` + lockClause(tx)).get(id, scope.user_id)) || null;
}

export const adminRoutes = [
  {
    method: 'GET',
    path: '/api/admin/stats',
    auth: true,
    roles: ['admin'],
    async handler({ db, send }) {
      const users = await statement(db,
        'SELECT role, COUNT(*) AS count FROM users GROUP BY role',
      ).all();
      const userCounts = Object.fromEntries(users.map((row) => [row.role, Number(row.count)]));
      const clinics = await statement(db,
        'SELECT status, COUNT(*) AS count FROM clinics GROUP BY status',
      ).all();
      const clinicCounts = Object.fromEntries(clinics.map((row) => [row.status, Number(row.count)]));
      const pharmacies = await statement(db,
        'SELECT status, COUNT(*) AS count FROM pharmacies GROUP BY status',
      ).all();
      const pharmacyCounts = Object.fromEntries(
        pharmacies.map((row) => [row.status, Number(row.count)]),
      );
      const bookings = await statement(db,
        'SELECT status, COUNT(*) AS count FROM bookings GROUP BY status',
      ).all();
      const bookingCounts = Object.fromEntries(bookings.map((row) => [row.status, Number(row.count)]));
      const reservations = await statement(db,
        'SELECT status, COUNT(*) AS count FROM reservations GROUP BY status',
      ).all();
      const reservationCounts = Object.fromEntries(
        reservations.map((row) => [row.status, Number(row.count)]),
      );
      const bookingRevenue = await statement(db,
        "SELECT COALESCE(SUM(fee), 0) AS total FROM bookings WHERE status = 'completed'",
      ).get();
      const reservationRevenue = await statement(db,
        `SELECT COALESCE(SUM(CAST(r.quantity AS BIGINT) * o.price), 0) AS total
         FROM reservations r JOIN pharmacy_offers o ON o.id = r.offer_id
         WHERE r.status = 'completed'`,
      ).get();
      const auditCount = await statement(db,'SELECT COUNT(*) AS count FROM audit_logs').get();
      const medicines = await statement(db,'SELECT COUNT(*) AS count FROM medicines WHERE active = 1').get();

      return send(200, {
        data: {
          users: {
            total: Object.values(userCounts).reduce((sum, value) => sum + value, 0),
            patients: userCounts.patient || 0,
            clinics: userCounts.clinic || 0,
            pharmacies: userCounts.pharmacy || 0,
            admins: userCounts.admin || 0,
          },
          providers: {
            clinics: {
              total: Object.values(clinicCounts).reduce((sum, value) => sum + value, 0),
              pending: clinicCounts.pending || 0,
              verified: clinicCounts.verified || 0,
              rejected: clinicCounts.rejected || 0,
              suspended: clinicCounts.suspended || 0,
            },
            pharmacies: {
              total: Object.values(pharmacyCounts).reduce((sum, value) => sum + value, 0),
              pending: pharmacyCounts.pending || 0,
              verified: pharmacyCounts.verified || 0,
              rejected: pharmacyCounts.rejected || 0,
              suspended: pharmacyCounts.suspended || 0,
            },
          },
          bookings: {
            total: Object.values(bookingCounts).reduce((sum, value) => sum + value, 0),
            pending: bookingCounts.pending || 0,
            confirmed: bookingCounts.confirmed || 0,
            completed: bookingCounts.completed || 0,
            cancelled: bookingCounts.cancelled || 0,
            rejected: bookingCounts.rejected || 0,
            noShow: bookingCounts.no_show || 0,
            revenue: Number(bookingRevenue.total || 0),
          },
          reservations: {
            total: Object.values(reservationCounts).reduce((sum, value) => sum + value, 0),
            pending: reservationCounts.pending || 0,
            confirmed: reservationCounts.confirmed || 0,
            ready: reservationCounts.ready || 0,
            completed: reservationCounts.completed || 0,
            cancelled: reservationCounts.cancelled || 0,
            rejected: reservationCounts.rejected || 0,
            expired: reservationCounts.expired || 0,
            revenue: Number(reservationRevenue.total || 0),
          },
          medicines: Number(medicines.count || 0),
          auditEvents: Number(auditCount.count || 0),
        },
      });
    },
  },
  {
    method: 'GET',
    path: '/api/admin/providers',
    auth: true,
    roles: ['admin'],
    async handler({ db, url, send }) {
      const type = url.searchParams.get('type') || 'all';
      assert(['all', 'clinic', 'pharmacy'].includes(type), 400, 'VALIDATION', 'نوع المنشأة غير صالح');
      const status = url.searchParams.get('status') || '';
      const q = normalizeArabic(url.searchParams.get('q') || '');
      const rows = [];

      if (type === 'all' || type === 'clinic') {
        const clinics = await statement(db,
          `SELECT
             'clinic' AS "providerType",
             c.id, c.name, c.city, c.area, c.address, c.phone,
             c.license_number AS "licenseNumber",
             c.description, c.status, c.rejection_reason AS "rejectionReason",
             c.created_at AS "createdAt", c.verified_at AS "verifiedAt",
             u.id AS "userId", u.phone AS "userPhone", u.name AS "managerName", u.status AS "userStatus"
           FROM clinics c JOIN users u ON u.id = c.user_id`,
        ).all();
        rows.push(...clinics);
      }
      if (type === 'all' || type === 'pharmacy') {
        const pharmacies = await statement(db,
          `SELECT
             'pharmacy' AS "providerType",
             p.id, p.name, p.city, p.area, p.address, p.phone,
             p.license_number AS "licenseNumber",
             p.description, p.status, p.rejection_reason AS "rejectionReason",
             p.created_at AS "createdAt", p.verified_at AS "verifiedAt",
             u.id AS "userId", u.phone AS "userPhone", u.name AS "managerName", u.status AS "userStatus"
           FROM pharmacies p JOIN users u ON u.id = p.user_id`,
        ).all();
        rows.push(...pharmacies);
      }

      const filtered = rows
        .filter((row) => {
          if (status && row.status !== status) return false;
          if (!q) return true;
          return [row.name, row.city, row.area, row.licenseNumber, row.userPhone, row.managerName]
            .some((value) => normalizeArabic(value).includes(q));
        })
        .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));

      return send(200, { data: filtered, total: filtered.length });
    },
  },
  {
    method: 'POST',
    path: '/api/admin/providers/:type/:id/verify',
    auth: true,
    roles: ['admin'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const execute = () => atomicWorkflow(db, function* (tx) {
        const actor = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(actor, 403, 'FORBIDDEN', 'الحساب الإداري غير متاح');
        const type = String(params.type);
        const table = providerTable(type);
        const id = intValue(params.id, 'id', { min: 1 });
        const provider = yield* lockProvider(tx, table, id);
        assert(provider, 404, 'NOT_FOUND', 'المنشأة غير موجودة');
        assert(provider.status !== 'suspended', 409, 'INVALID_STATE', 'استخدم إعادة التفعيل للمنشأة الموقوفة');
  
          if (provider.status !== 'verified') {
            const at = nowIso();
            yield statement(tx,
              `UPDATE ${table}
               SET status = 'verified', rejection_reason = NULL, verified_at = ?, verified_by = ?, updated_at = ?
               WHERE id = ?`,
            ).run(at, user.id, at, id);
            yield notifyProvider(
              tx,
              provider,
              'provider_verified',
              'تم التحقق من حسابك',
              `تم التحقق من ${provider.name}. يمكنك الآن استخدام لوحة ${type === 'clinic' ? 'العيادة' : 'الصيدلية'}.`,
              { providerType: type, providerId: id },
            );
            yield audit(tx, context, `provider_verify_${type}`, type, id, { name: provider.name });
          }
          const updated = yield statement(tx,`SELECT * FROM ${table} WHERE id = ?`).get(id);
          return reply(200, { data: updated });
      });
      const response = await execute();
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/admin/providers/:type/:id/reject',
    auth: true,
    roles: ['admin'],
    async handler({ db, user, body, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const execute = () => atomicWorkflow(db, function* (tx) {
        const actor = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(actor, 403, 'FORBIDDEN', 'الحساب الإداري غير متاح');
        const type = String(params.type);
        const table = providerTable(type);
        const id = intValue(params.id, 'id', { min: 1 });
        const provider = yield* lockProvider(tx, table, id);
        assert(provider, 404, 'NOT_FOUND', 'المنشأة غير موجودة');
        assert(['pending', 'rejected'].includes(provider.status), 409, 'INVALID_STATE', 'المنشأة موثقة بالفعل؛ استخدم الإيقاف');
        const reason = cleanText(body.reason, 300) || 'لم تكتمل شروط التحقق.';
  
        yield statement(tx,
          `UPDATE ${table}
           SET status = 'rejected', rejection_reason = ?, verified_at = NULL, verified_by = NULL, updated_at = ?
           WHERE id = ?`,
        ).run(reason, nowIso(), id);
        yield notifyProvider(
          tx,
          provider,
          'provider_rejected',
          'لم يتم التحقق من الحساب',
          reason,
          { providerType: type, providerId: id },
        );
        yield audit(tx, context, `provider_reject_${type}`, type, id, { name: provider.name, reason });
        return reply(200, { data: yield statement(tx,`SELECT * FROM ${table} WHERE id = ?`).get(id) });
      });
      const response = await execute();
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/admin/providers/:type/:id/suspend',
    auth: true,
    roles: ['admin'],
    async handler({ db, user, body, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const execute = () => atomicWorkflow(db, function* (tx) {
        const actor = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(actor, 403, 'FORBIDDEN', 'الحساب الإداري غير متاح');
        const type = String(params.type);
        const table = providerTable(type);
        const id = intValue(params.id, 'id', { min: 1 });
        const provider = yield* lockProvider(tx, table, id);
        assert(provider, 404, 'NOT_FOUND', 'المنشأة غير موجودة');
        const reason = cleanText(body.reason, 300) || 'إيقاف إداري.';
        yield statement(tx,
          `UPDATE ${table} SET status = 'suspended', rejection_reason = ?, updated_at = ? WHERE id = ?`,
        ).run(reason, nowIso(), id);
        yield revokeAllUserSessions(tx, provider.user_id);
        yield notifyProvider(
          tx,
          provider,
          'provider_suspended',
          'تم إيقاف الحساب',
          reason,
          { providerType: type, providerId: id },
        );
        yield audit(tx, context, `provider_suspend_${type}`, type, id, { name: provider.name, reason });
        return reply(200, { data: yield statement(tx,`SELECT * FROM ${table} WHERE id = ?`).get(id) });
      });
      const response = await execute();
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/admin/providers/:type/:id/restore',
    auth: true,
    roles: ['admin'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const execute = () => atomicWorkflow(db, function* (tx) {
        const actor = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(actor, 403, 'FORBIDDEN', 'الحساب الإداري غير متاح');
        const type = String(params.type);
        const table = providerTable(type);
        const id = intValue(params.id, 'id', { min: 1 });
        const provider = yield* lockProvider(tx, table, id);
        assert(provider, 404, 'NOT_FOUND', 'المنشأة غير موجودة');
        assert(provider.status === 'suspended' || provider.status === 'verified', 409, 'INVALID_STATE', 'المنشأة ليست موقوفة');
        const at = nowIso();
        yield statement(tx,
          `UPDATE ${table}
           SET status = 'verified', rejection_reason = NULL, verified_at = ?, verified_by = ?, updated_at = ?
           WHERE id = ?`,
        ).run(at, user.id, at, id);
        yield notifyProvider(
          tx,
          provider,
          'provider_restored',
          'تمت إعادة تفعيل الحساب',
          'أعادت الإدارة تفعيل حساب المنشأة.',
          { providerType: type, providerId: id },
        );
        yield audit(tx, context, `provider_restore_${type}`, type, id, { name: provider.name });
        return reply(200, { data: yield statement(tx,`SELECT * FROM ${table} WHERE id = ?`).get(id) });
      });
      const response = await execute();
      return send(response.status, response.payload);
    },
  },
  {
    method: 'GET',
    path: '/api/admin/users',
    auth: true,
    roles: ['admin'],
    async handler({ db, url, send }) {
      const role = url.searchParams.get('role') || '';
      const status = url.searchParams.get('status') || '';
      const q = normalizeArabic(url.searchParams.get('q') || '');
      const { limit, offset } = parsePagination(url);
      const rows = await statement(db,
        `SELECT
           u.id, u.phone, u.name, u.role, u.status,
           u.created_at AS "createdAt", u.last_login_at AS "lastLoginAt",
           c.id AS "clinicId", c.name AS "clinicName", c.status AS "clinicStatus",
           p.id AS "pharmacyId", p.name AS "pharmacyName", p.status AS "pharmacyStatus"
         FROM users u
         LEFT JOIN clinics c ON c.user_id = u.id
         LEFT JOIN pharmacies p ON p.user_id = u.id
         ORDER BY u.created_at DESC`,
      ).all();
      const filtered = rows.filter((row) => {
        if (role && row.role !== role) return false;
        if (status && row.status !== status) return false;
        if (!q) return true;
        return [row.name, row.phone, row.clinicName, row.pharmacyName]
          .some((value) => normalizeArabic(value).includes(q));
      });
      return send(200, {
        data: filtered.slice(offset, offset + limit),
        total: filtered.length,
        limit,
        offset,
      });
    },
  },
  {
    method: 'POST',
    path: '/api/admin/users/:id/suspend',
    auth: true,
    roles: ['admin'],
    async handler({ db, body, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const execute = () => atomicWorkflow(db, function* (tx) {
        const actor = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(actor, 403, 'FORBIDDEN', 'الحساب الإداري غير متاح');
        const id = intValue(params.id, 'id', { min: 1 });
        assert(Number(id) !== Number(user.id), 409, 'INVALID_STATE', 'لا يمكنك إيقاف حسابك');
        const target = yield statement(tx,'SELECT * FROM users WHERE id = ?' + lockClause(tx)).get(id);
        assert(target, 404, 'NOT_FOUND', 'المستخدم غير موجود');
        assert(target.role !== 'admin', 409, 'INVALID_STATE', 'لا يمكن إيقاف حساب مدير آخر');
        const reason = cleanText(body.reason, 300) || 'إيقاف إداري.';
        yield statement(tx,"UPDATE users SET status = 'suspended', updated_at = ? WHERE id = ?")
          .run(nowIso(), id);
        yield revokeAllUserSessions(tx, id);
        yield notify(
          tx,
          id,
          'account_suspended',
          'تم إيقاف الحساب',
          reason,
          { userId: id },
        );
        yield audit(tx, context, 'user_suspend', 'user', id, { reason });
        return reply(200, { ok: true });
      });
      const response = await execute();
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/admin/users/:id/reactivate',
    auth: true,
    roles: ['admin'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const execute = () => atomicWorkflow(db, function* (tx) {
        const actor = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(actor, 403, 'FORBIDDEN', 'الحساب الإداري غير متاح');
        const id = intValue(params.id, 'id', { min: 1 });
        assert(Number(id) !== Number(user.id), 409, 'INVALID_STATE', 'لا يمكنك تعديل حسابك من هنا');
        const target = yield statement(tx,'SELECT * FROM users WHERE id = ?' + lockClause(tx)).get(id);
        assert(target, 404, 'NOT_FOUND', 'المستخدم غير موجود');
        assert(target.role !== 'admin', 409, 'INVALID_STATE', 'لا يمكن تعديل حساب مدير آخر');
        yield statement(tx,"UPDATE users SET status = 'active', updated_at = ? WHERE id = ?")
          .run(nowIso(), id);
        yield notify(
          tx,
          id,
          'account_reactivated',
          'تمت إعادة تفعيل الحساب',
          'أعادت الإدارة تفعيل حسابك.',
          { userId: id },
        );
        yield audit(tx, context, 'user_reactivate', 'user', id, {});
        return reply(200, { ok: true });
      });
      const response = await execute();
      return send(response.status, response.payload);
    },
  },
  {
    method: 'GET',
    path: '/api/admin/bookings',
    auth: true,
    roles: ['admin'],
    async handler({ db, url, send }) {
      const status = url.searchParams.get('status') || '';
      const clinicId = url.searchParams.get('clinicId') || '';
      const date = url.searchParams.get('date') || '';
      const q = cleanText(url.searchParams.get('q') || '', 80);
      const { limit, offset } = parsePagination(url);
      const conditions = ['1 = 1'];
      const args = [];
      if (status) { conditions.push('b.status = ?'); args.push(status); }
      if (clinicId) { conditions.push('b.clinic_id = ?'); args.push(intValue(clinicId, 'clinicId', { min: 1 })); }
      if (date) { conditions.push('s.slot_date = ?'); args.push(date); }
      if (q) {
        conditions.push('(b.public_id LIKE ? OR b.patient_name LIKE ? OR b.phone LIKE ?)');
        const like = `%${q}%`;
        args.push(like, like, like);
      }
      const where = conditions.join(' AND ');
      const rows = await statement(db,
        `${BOOKING_SELECT} WHERE ${where} ORDER BY b.created_at DESC LIMIT ? OFFSET ?`,
      ).all(...args, limit, offset);
      const totalRow = await statement(db,
        `SELECT COUNT(*) AS count FROM bookings b
         JOIN doctor_slots s ON s.id = b.slot_id
         WHERE ${where}`,
      ).get(...args);
      return send(200, { data: rows, total: Number(totalRow.count || 0), limit, offset });
    },
  },
  {
    method: 'GET',
    path: '/api/admin/reservations',
    auth: true,
    roles: ['admin'],
    async handler({ db, url, send }) {
      const status = url.searchParams.get('status') || '';
      const pharmacyId = url.searchParams.get('pharmacyId') || '';
      const q = cleanText(url.searchParams.get('q') || '', 80);
      const { limit, offset } = parsePagination(url);
      const conditions = ['1 = 1'];
      const args = [];
      if (status) { conditions.push('r.status = ?'); args.push(status); }
      if (pharmacyId) { conditions.push('r.pharmacy_id = ?'); args.push(intValue(pharmacyId, 'pharmacyId', { min: 1 })); }
      if (q) {
        conditions.push('(r.public_id LIKE ? OR r.patient_name LIKE ? OR r.phone LIKE ?)');
        const like = `%${q}%`;
        args.push(like, like, like);
      }
      const where = conditions.join(' AND ');
      const rows = await statement(db,
        `${RESERVATION_SELECT} WHERE ${where} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
      ).all(...args, limit, offset);
      const totalRow = await statement(db,
        `SELECT COUNT(*) AS count FROM reservations r WHERE ${where}`,
      ).get(...args);
      return send(200, { data: rows, total: Number(totalRow.count || 0), limit, offset });
    },
  },
  {
    method: 'GET',
    path: '/api/admin/audit',
    auth: true,
    roles: ['admin'],
    async handler({ db, url, send }) {
      const action = url.searchParams.get('action') || '';
      const actorRole = url.searchParams.get('actorRole') || '';
      const { limit, offset } = parsePagination(url, { defaultLimit: 100, maxLimit: 200 });
      const conditions = ['1 = 1'];
      const args = [];
      if (action) { conditions.push('a.action = ?'); args.push(action); }
      if (actorRole) { conditions.push('a.actor_role = ?'); args.push(actorRole); }
      const where = conditions.join(' AND ');
      const rows = (await statement(db,
        `SELECT
           a.id, a.actor_user_id AS "actorUserId", a.actor_role AS "actorRole",
           a.action, a.entity_type AS "entityType", a.entity_id AS "entityId",
           a.detail, a.ip, a.user_agent AS "userAgent", a.created_at AS "createdAt",
           u.name AS "actorName", u.phone AS "actorPhone"
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_user_id
         WHERE ${where}
         ORDER BY a.created_at DESC
         LIMIT ? OFFSET ?`,
      ).all(...args, limit, offset)).map(parseAuditRow);
      const totalRow = await statement(db,
        `SELECT COUNT(*) AS count FROM audit_logs a WHERE ${where}`,
      ).get(...args);
      return send(200, { data: rows, total: Number(totalRow.count || 0), limit, offset });
    },
  },
  {
    method: 'GET',
    path: '/api/admin/medicines',
    auth: true,
    roles: ['admin'],
    async handler({ db, url, send }) {
      const q = normalizeArabic(url.searchParams.get('q') || '');
      const rows = await statement(db,
        `SELECT id, name, generic, form, strength, company, barcode, image, active,
                created_at AS "createdAt", updated_at AS "updatedAt"
         FROM medicines
         ORDER BY name ASC`,
      ).all();
      const filtered = rows.filter((row) => {
        if (!q) return true;
        return [row.name, row.generic, row.form, row.strength, row.company, row.barcode]
          .some((value) => normalizeArabic(value).includes(q));
      });
      return send(200, { data: filtered, total: filtered.length });
    },
  },
  {
    method: 'POST',
    path: '/api/admin/medicines',
    auth: true,
    roles: ['admin'],
    async handler({ db, user, body, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const execute = () => atomicWorkflow(db, function* (tx) {
        const actor = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(actor, 403, 'FORBIDDEN', 'الحساب الإداري غير متاح');
        const name = cleanText(body.name, 120);
        const generic = cleanText(body.generic, 120);
        const form = cleanText(body.form, 60);
        const strength = cleanText(body.strength, 60);
        const company = cleanText(body.company, 120);
        const barcode = cleanText(body.barcode, 60) || null;
        const image = cleanText(body.image, 500);
        assert(name.length >= 2, 400, 'VALIDATION', 'اسم الدواء مطلوب');
        assert(generic.length >= 2, 400, 'VALIDATION', 'المادة الفعالة مطلوبة');
        if (barcode) {
          assert(
            !(yield statement(tx,'SELECT id FROM medicines WHERE barcode = ?').get(barcode)),
            409,
            'BARCODE_TAKEN',
            'الباركود مستخدم مسبقاً',
          );
        }
        const at = nowIso();
        const result = yield statement(tx,
          `INSERT INTO medicines
            (name, generic, form, strength, company, barcode, image, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        ).run(name, generic, form, strength, company, barcode, image, at, at);
        const id = Number(result.lastInsertRowid);
        yield audit(tx, context, 'medicine_create', 'medicine', id, { name, generic });
        return reply(201, {
          data: yield statement(tx,'SELECT * FROM medicines WHERE id = ?').get(id),
        });
      });
      let response;
      try { response = await execute(); }
      catch (error) {
        assert(!isUniqueViolation(error, 'barcode'), 409, 'BARCODE_TAKEN', 'الباركود مستخدم مسبقاً');
        throw error;
      }
      return send(response.status, response.payload);
    },
  },
  {
    method: 'PATCH',
    path: '/api/admin/medicines/:id',
    auth: true,
    roles: ['admin'],
    async handler({ db, user, body, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const execute = () => atomicWorkflow(db, function* (tx) {
        const actor = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(actor, 403, 'FORBIDDEN', 'الحساب الإداري غير متاح');
        const id = intValue(params.id, 'id', { min: 1 });
        const medicine = yield statement(tx,'SELECT * FROM medicines WHERE id = ?' + lockClause(tx)).get(id);
        assert(medicine, 404, 'NOT_FOUND', 'الدواء غير موجود');
        const name = body.name === undefined ? medicine.name : cleanText(body.name, 120);
        const generic = body.generic === undefined ? medicine.generic : cleanText(body.generic, 120);
        const form = body.form === undefined ? medicine.form : cleanText(body.form, 60);
        const strength = body.strength === undefined ? medicine.strength : cleanText(body.strength, 60);
        const company = body.company === undefined ? medicine.company : cleanText(body.company, 120);
        const barcode = body.barcode === undefined ? medicine.barcode : (cleanText(body.barcode, 60) || null);
        const image = body.image === undefined ? medicine.image : cleanText(body.image, 500);
        const active = body.active === undefined ? medicine.active : (body.active ? 1 : 0);
        assert(name.length >= 2, 400, 'VALIDATION', 'اسم الدواء مطلوب');
        if (body.generic !== undefined) assert(generic.length >= 2, 400, 'VALIDATION', 'المادة الفعالة مطلوبة');
        if (barcode && barcode !== medicine.barcode) {
          assert(
            !(yield statement(tx,'SELECT id FROM medicines WHERE barcode = ? AND id <> ?').get(barcode, id)),
            409,
            'BARCODE_TAKEN',
            'الباركود مستخدم مسبقاً',
          );
        }
        yield statement(tx,
          `UPDATE medicines
           SET name = ?, generic = ?, form = ?, strength = ?, company = ?, barcode = ?, image = ?, active = ?, updated_at = ?
           WHERE id = ?`,
        ).run(name, generic, form, strength, company, barcode, image, active, nowIso(), id);
        yield audit(tx, context, 'medicine_update', 'medicine', id, { active });
        return reply(200, {
          data: yield statement(tx,'SELECT * FROM medicines WHERE id = ?').get(id),
        });
      });
      let response;
      try { response = await execute(); }
      catch (error) {
        assert(!isUniqueViolation(error, 'barcode'), 409, 'BARCODE_TAKEN', 'الباركود مستخدم مسبقاً');
        throw error;
      }
      return send(response.status, response.payload);
    },
  },
];
