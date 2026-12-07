import {
  assert,
  cleanText,
  intValue,
  normalizeArabic,
  nowIso,
  parsePagination,
  todayIso,
} from '../util.js';
import {
  audit,
  notify,
  notifyAdmins,
} from '../security.js';
import {
  RESERVATION_SELECT,
  getPharmacyByUserId,
  requireVerifiedPharmacy,
  reservationDetail,
  reservationForPharmacy,
  restoreOfferStock,
  setOfferStock,
  stockStatus,
} from '../domain.js';
import { atomicWorkflow, statement, mapResult } from '../query-compat.js';

const OFFER_STATUSES = ['in_stock', 'low_stock', 'out_of_stock'];

function profilePayload(db, pharmacy) {
  const user = statement(db, 'SELECT id, phone, name, role, status, created_at AS "createdAt" FROM users WHERE id = ?')
    .get(pharmacy.user_id);
  return mapResult(user, user => ({
    id: pharmacy.id,
    userId: pharmacy.user_id,
    name: pharmacy.name,
    city: pharmacy.city,
    area: pharmacy.area,
    address: pharmacy.address,
    phone: pharmacy.phone,
    licenseNumber: pharmacy.license_number,
    description: pharmacy.description,
    status: pharmacy.status,
    rejectionReason: pharmacy.rejection_reason,
    verifiedAt: pharmacy.verified_at,
    createdAt: pharmacy.created_at,
    updatedAt: pharmacy.updated_at,
    user,
  }));
}

function notifyPatientReservation(db, reservation, type, title, body) {
  return notify(db, reservation.patientUserId, type, title, body, {
    reservationId: reservation.id,
    publicId: reservation.publicId,
  });
}

function* reservationAction(tx, pharmacyId, reservationId, allowedStatuses, nextStatus, context, extra = {}) {
    const reservation = yield reservationForPharmacy(tx, pharmacyId, reservationId, { lock: true });
    assert(reservation, 404, 'NOT_FOUND', 'الطلب غير موجود');
    if (reservation.status === nextStatus) return yield reservationDetail(tx, reservationId);
    assert(
      allowedStatuses.includes(reservation.status),
      409,
      'INVALID_STATE',
      'لا يمكن تنفيذ هذا الإجراء في حالة الطلب الحالية',
    );

    const at = nowIso();
    if (nextStatus === 'completed') {
      yield statement(tx,
        "UPDATE reservations SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?",
      ).run(at, at, reservationId);
    } else {
      yield statement(tx,'UPDATE reservations SET status = ?, reason = ?, updated_at = ? WHERE id = ?')
        .run(nextStatus, extra.reason || null, at, reservationId);
    }

    if (nextStatus === 'rejected') {
      yield restoreOfferStock(tx, reservation.offerId, reservation.quantity);
    }

    const messages = {
      confirmed: ['تم تأكيد طلب الدواء', `أكدت الصيدلية طلبك ${reservation.publicId}.`],
      ready: ['طلبك جاهز للاستلام', `طلبك ${reservation.publicId} جاهز للاستلام من الصيدلية.`],
      completed: ['تم استلام طلبك', `تم تسجيل استلام الطلب ${reservation.publicId}.`],
      rejected: [
        'تعذر تجهيز طلب الدواء',
        extra.reason || `اعتذرت الصيدلية عن الطلب ${reservation.publicId}.`,
      ],
    };
    const message = messages[nextStatus];
    if (message) {
      yield notifyPatientReservation(tx, reservation, `reservation_${nextStatus}`, message[0], message[1]);
    }

    yield audit(tx, context, `reservation_${nextStatus}`, 'reservation', reservationId, {
      publicId: reservation.publicId,
      ...extra,
    });
    return yield reservationDetail(tx, reservationId);
}

function lockClause(tx, clause = ' FOR NO KEY UPDATE') {
  return typeof tx.prepare === 'function' ? '' : clause;
}

export const pharmacyRoutes = [
  {
    method: 'GET',
    path: '/api/pharmacy/profile',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, send }) {
      const pharmacy = await getPharmacyByUserId(db, user.id);
      assert(pharmacy, 404, 'PHARMACY_NOT_FOUND', 'لا يوجد ملف صيدلية لهذا الحساب');
      return send(200, { data: await profilePayload(db, pharmacy) });
    },
  },
  {
    method: 'PATCH',
    path: '/api/pharmacy/profile',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, body, user, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield getPharmacyByUserId(tx, user.id, { lock: true });
        assert(pharmacy, 404, 'PHARMACY_NOT_FOUND', 'لا يوجد ملف صيدلية لهذا الحساب');
        assert(pharmacy.status !== 'suspended', 403, 'PROVIDER_SUSPENDED', 'الحساب موقوف من الإدارة');
  
        const name = body.name === undefined ? pharmacy.name : cleanText(body.name, 120);
        const city = body.city === undefined ? pharmacy.city : cleanText(body.city, 60);
        const area = body.area === undefined ? pharmacy.area : cleanText(body.area, 80);
        const address = body.address === undefined ? pharmacy.address : cleanText(body.address, 200);
        const phone = body.phone === undefined ? pharmacy.phone : cleanText(body.phone, 30);
        const description = body.description === undefined ? pharmacy.description : cleanText(body.description, 500);
        assert(name.length >= 2, 400, 'VALIDATION', 'اسم الصيدلية مطلوب');
        assert(city.length >= 2, 400, 'VALIDATION', 'المدينة مطلوبة');
        assert(area.length >= 2, 400, 'VALIDATION', 'المنطقة مطلوبة');
        assert(address.length >= 3, 400, 'VALIDATION', 'العنوان مطلوب');
        assert(phone.length >= 3, 400, 'VALIDATION', 'هاتف الصيدلية مطلوب');
  
        yield statement(tx,
          `UPDATE pharmacies
           SET name = ?, city = ?, area = ?, address = ?, phone = ?, description = ?, updated_at = ?
           WHERE id = ?`,
        ).run(name, city, area, address, phone, description, nowIso(), pharmacy.id);
        yield audit(tx, context, 'pharmacy_profile_update', 'pharmacy', pharmacy.id, {});
        return reply(200, { data: yield profilePayload(tx, yield getPharmacyByUserId(tx, user.id)) });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/pharmacy/profile/resubmit',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield getPharmacyByUserId(tx, user.id, { lock: true });
        assert(pharmacy, 404, 'PHARMACY_NOT_FOUND', 'لا يوجد ملف صيدلية لهذا الحساب');
        assert(['pending', 'rejected'].includes(pharmacy.status), 409, 'INVALID_STATE', 'لا يمكن إعادة الإرسال في هذه الحالة');
        yield statement(tx,
          "UPDATE pharmacies SET status = 'pending', rejection_reason = NULL, updated_at = ? WHERE id = ?",
        ).run(nowIso(), pharmacy.id);
        yield notifyAdmins(
          tx,
          'provider_resubmitted',
          'إعادة إرسال طلب صيدلية',
          `${pharmacy.name} أعادت إرسال طلب التحقق.`,
          { providerType: 'pharmacy', providerId: pharmacy.id },
        );
        yield audit(tx, context, 'pharmacy_resubmit', 'pharmacy', pharmacy.id, {});
        return reply(200, { ok: true, status: 'pending' });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'GET',
    path: '/api/pharmacy/stats',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, config, send }) {
      const pharmacy = await requireVerifiedPharmacy(db, user);
      const offerRows = await statement(db,
        'SELECT status, COUNT(*) AS count FROM pharmacy_offers WHERE pharmacy_id = ? GROUP BY status',
      ).all(pharmacy.id);
      const offerCounts = Object.fromEntries(offerRows.map((row) => [row.status, Number(row.count)]));
      const reservationRows = await statement(db,
        'SELECT status, COUNT(*) AS count FROM reservations WHERE pharmacy_id = ? GROUP BY status',
      ).all(pharmacy.id);
      const reservationCounts = Object.fromEntries(
        reservationRows.map((row) => [row.status, Number(row.count)]),
      );
      const revenue = await statement(db,
        `SELECT COALESCE(SUM(CAST(r.quantity AS BIGINT) * o.price), 0) AS total
         FROM reservations r JOIN pharmacy_offers o ON o.id = r.offer_id
         WHERE r.pharmacy_id = ? AND r.status = 'completed'`,
      ).get(pharmacy.id);
      const today = todayIso(config.timezone);
      const todayReservations = await statement(db,
        `SELECT COUNT(*) AS count FROM reservations
         WHERE pharmacy_id = ? AND substr(created_at, 1, 10) = ?`,
      ).get(pharmacy.id, today);

      return send(200, {
        data: {
          offers: {
            total: Object.values(offerCounts).reduce((sum, value) => sum + value, 0),
            inStock: offerCounts.in_stock || 0,
            lowStock: offerCounts.low_stock || 0,
            outOfStock: offerCounts.out_of_stock || 0,
          },
          reservations: {
            total: Object.values(reservationCounts).reduce((sum, value) => sum + value, 0),
            pending: reservationCounts.pending || 0,
            confirmed: reservationCounts.confirmed || 0,
            ready: reservationCounts.ready || 0,
            completed: reservationCounts.completed || 0,
            rejected: reservationCounts.rejected || 0,
            cancelled: reservationCounts.cancelled || 0,
            expired: reservationCounts.expired || 0,
            today: Number(todayReservations.count || 0),
          },
          revenue: Number(revenue.total || 0),
        },
      });
    },
  },
  {
    method: 'GET',
    path: '/api/pharmacy/offers',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, url, send }) {
      const pharmacy = await requireVerifiedPharmacy(db, user);
      const status = url.searchParams.get('status') || '';
      const q = normalizeArabic(url.searchParams.get('q') || '');
      const rows = await statement(db,
        `SELECT
           o.id,
           o.medicine_id AS "medicineId",
           o.price,
           o.quantity,
           o.status,
           o.created_at AS "createdAt",
           o.updated_at AS "updatedAt",
           m.image AS "medicineImage",
           m.name AS "medicineName",
           m.generic,
           m.form,
           m.strength,
           m.company
         FROM pharmacy_offers o
         JOIN medicines m ON m.id = o.medicine_id
         WHERE o.pharmacy_id = ?
         ORDER BY m.name ASC`,
      ).all(pharmacy.id);
      const filtered = rows.filter((row) => {
        if (status && row.status !== status) return false;
        if (!q) return true;
        return [row.medicineName, row.generic, row.form, row.strength, row.company]
          .some((value) => normalizeArabic(value).includes(q));
      });
      return send(200, { data: filtered });
    },
  },
  {
    method: 'POST',
    path: '/api/pharmacy/offers',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, body, user, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield requireVerifiedPharmacy(tx, user, { lock: true });
        const medicineId = intValue(body.medicineId, 'medicineId', { min: 1 });
        const price = intValue(body.price, 'price', { min: 1, max: 1_000_000 });
        const quantity = intValue(body.quantity ?? 0, 'quantity', { min: 0, max: 1_000_000 });
        const medicine = yield statement(tx,'SELECT * FROM medicines WHERE id = ? AND active = 1' + lockClause(tx)).get(medicineId);
        assert(medicine, 404, 'NOT_FOUND', 'الدواء غير موجود في الكتالوج');
        const existing = yield statement(tx,
          'SELECT id FROM pharmacy_offers WHERE pharmacy_id = ? AND medicine_id = ?',
        ).get(pharmacy.id, medicineId);
        assert(!existing, 409, 'OFFER_EXISTS', 'لديك عرض لهذا الدواء بالفعل؛ حدّثه بدلاً من إضافته');
  
        const at = nowIso();
        const result = yield statement(tx,
          `INSERT INTO pharmacy_offers
            (pharmacy_id, medicine_id, price, quantity, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(pharmacy.id, medicineId, price, quantity, stockStatus(quantity), at, at);
        const offerId = Number(result.lastInsertRowid);
        yield audit(tx, context, 'offer_create', 'offer', offerId, { medicineId, price, quantity });
        return reply(201, {
          data: yield statement(tx,
            `SELECT o.*, m.image AS "medicineImage", m.name AS "medicineName", m.generic
             FROM pharmacy_offers o JOIN medicines m ON m.id = o.medicine_id
             WHERE o.id = ?`,
          ).get(offerId),
        });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'PATCH',
    path: '/api/pharmacy/offers/:id',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, body, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield requireVerifiedPharmacy(tx, user, { lock: true });
        const offerId = intValue(params.id, 'id', { min: 1 });
        const offer = yield statement(tx,
          'SELECT * FROM pharmacy_offers WHERE id = ? AND pharmacy_id = ?' + lockClause(tx),
        ).get(offerId, pharmacy.id);
        assert(offer, 404, 'NOT_FOUND', 'العرض غير موجود');
  
        const price = body.price === undefined
          ? offer.price
          : intValue(body.price, 'price', { min: 1, max: 1_000_000 });
        let quantity = body.quantity === undefined
          ? Number(offer.quantity)
          : intValue(body.quantity, 'quantity', { min: 0, max: 1_000_000 });
  
        if (body.status !== undefined) {
          assert(OFFER_STATUSES.includes(body.status), 400, 'VALIDATION', 'حالة المخزون غير صالحة');
          if (body.status === 'out_of_stock') quantity = 0;
        }
  
        yield statement(tx,'UPDATE pharmacy_offers SET price = ?, updated_at = ? WHERE id = ?')
          .run(price, nowIso(), offerId);
        yield setOfferStock(tx, offerId, quantity);
        yield audit(tx, context, 'offer_update', 'offer', offerId, { price, quantity });
        return reply(200, {
          data: yield statement(tx,
            `SELECT o.*, m.image AS "medicineImage", m.name AS "medicineName", m.generic
             FROM pharmacy_offers o JOIN medicines m ON m.id = o.medicine_id
             WHERE o.id = ?`,
          ).get(offerId),
        });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'DELETE',
    path: '/api/pharmacy/offers/:id',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield requireVerifiedPharmacy(tx, user, { lock: true });
        const offerId = intValue(params.id, 'id', { min: 1 });
        const offer = yield statement(tx,
          'SELECT * FROM pharmacy_offers WHERE id = ? AND pharmacy_id = ?' + lockClause(tx),
        ).get(offerId, pharmacy.id);
        assert(offer, 404, 'NOT_FOUND', 'العرض غير موجود');
        yield setOfferStock(tx, offerId, 0);
        yield audit(tx, context, 'offer_disable', 'offer', offerId, {});
        return reply(200, { ok: true });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'GET',
    path: '/api/pharmacy/reservations',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, url, send }) {
      const pharmacy = await requireVerifiedPharmacy(db, user);
      const status = url.searchParams.get('status') || '';
      const { limit, offset } = parsePagination(url);
      const whereStatus = status ? 'AND r.status = ?' : '';
      const args = status ? [pharmacy.id, status, limit, offset] : [pharmacy.id, limit, offset];
      const rows = await statement(db,
        `${RESERVATION_SELECT}
         WHERE r.pharmacy_id = ? ${whereStatus}
         ORDER BY r.created_at DESC
         LIMIT ? OFFSET ?`,
      ).all(...args);
      const totalRow = await statement(db,
        `SELECT COUNT(*) AS count FROM reservations r WHERE r.pharmacy_id = ? ${whereStatus}`,
      ).get(...(status ? [pharmacy.id, status] : [pharmacy.id]));
      return send(200, { data: rows, total: Number(totalRow.count || 0), limit, offset });
    },
  },
  {
    method: 'GET',
    path: '/api/pharmacy/reservations/:id',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, params, send }) {
      const pharmacy = await requireVerifiedPharmacy(db, user);
      const reservationId = intValue(params.id, 'id', { min: 1 });
      const reservation = await reservationForPharmacy(db, pharmacy.id, reservationId);
      assert(reservation, 404, 'NOT_FOUND', 'الطلب غير موجود');
      return send(200, { data: reservation });
    },
  },
  {
    method: 'POST',
    path: '/api/pharmacy/reservations/:id/confirm',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield requireVerifiedPharmacy(tx, user, { lock: true });
        const reservationId = intValue(params.id, 'id', { min: 1 });
        return reply(200, {
          data: yield* reservationAction(tx, pharmacy.id, reservationId, ['pending'], 'confirmed', context),
        });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/pharmacy/reservations/:id/ready',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield requireVerifiedPharmacy(tx, user, { lock: true });
        const reservationId = intValue(params.id, 'id', { min: 1 });
        return reply(200, {
          data: yield* reservationAction(tx, pharmacy.id, reservationId, ['pending', 'confirmed'], 'ready', context),
        });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/pharmacy/reservations/:id/complete',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield requireVerifiedPharmacy(tx, user, { lock: true });
        const reservationId = intValue(params.id, 'id', { min: 1 });
        return reply(200, {
          data: yield* reservationAction(tx, pharmacy.id, reservationId, ['ready', 'confirmed'], 'completed', context),
        });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/pharmacy/reservations/:id/reject',
    auth: true,
    roles: ['pharmacy'],
    async handler({ db, body, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'pharmacy' AND status = 'active'" + lockClause(tx)).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const pharmacy = yield requireVerifiedPharmacy(tx, user, { lock: true });
        const reservationId = intValue(params.id, 'id', { min: 1 });
        const reason = cleanText(body.reason, 300);
        return reply(200, {
          data: yield* reservationAction(tx,
            pharmacy.id,
            reservationId,
            ['pending', 'confirmed'],
            'rejected',
            context,
            { reason },
          ),
        });
      });
      return send(response.status, response.payload);
    },
  },
];
