import {
  assert,
  cleanText,
  intValue,
  normalizePhone,
  nowIso,
  parsePagination,
  todayIso,
} from '../util.js';
import {
  audit,
  notify,
} from '../security.js';
import {
  BOOKING_SELECT,
  RESERVATION_SELECT,
  bookSlot,
  bookingDetail,
  nextPublicId,
  releaseSlot,
  reservationDetail,
  restoreOfferStock,
  setOfferStock,
  slotById,
} from '../domain.js';
import { atomicWorkflow, statement, mapResult } from '../query-compat.js';

function patientBooking(db, userId, bookingId) {
  return mapResult(statement(db, `${BOOKING_SELECT} WHERE b.patient_user_id = ? AND b.id = ?`).get(userId, bookingId), row => row || null);
}

function patientReservation(db, userId, reservationId) {
  return mapResult(statement(db, `${RESERVATION_SELECT} WHERE r.patient_user_id = ? AND r.id = ?`).get(userId, reservationId), row => row || null);
}

// Internal clinic notes are not part of a patient's view.
function patientBookingView(row) {
  if (!row) return row;
  const { internalNote, ...visible } = row;
  return visible;
}

function lockClause(tx, clause = ' FOR UPDATE') {
  return typeof tx.prepare === 'function' ? '' : clause;
}

function* lockPatient(tx, user) {
  const row = yield statement(tx, 'SELECT id FROM users WHERE id = ? AND role = \'patient\' AND status = \'active\'' + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
  assert(row, 403, 'FORBIDDEN', 'الحساب غير متاح');
}

export const patientRoutes = [
  {
    method: 'GET',
    path: '/api/patient/profile',
    auth: true,
    roles: ['patient'],
    async handler({ db, user, send }) {
      const row = await statement(db,
        'SELECT id, phone, name, status, created_at AS "createdAt", last_login_at AS "lastLoginAt" FROM users WHERE id = ?',
      ).get(user.id);
      return send(200, { data: row });
    },
  },
  {
    method: 'PATCH',
    path: '/api/patient/profile',
    auth: true,
    roles: ['patient'],
    async handler({ db, body, user, context, send }) {
      const name = cleanText(body.name, 80);
      assert(name.length >= 2, 400, 'VALIDATION', 'الاسم مطلوب');
      await atomicWorkflow(db, function* (tx) {
        yield* lockPatient(tx, user);
        yield statement(tx, 'UPDATE users SET name = ?, updated_at = ? WHERE id = ?').run(name, nowIso(), user.id);
        yield audit(tx, context, 'patient_profile_update', 'user', user.id, {});
      });
      return send(200, { ok: true });
    },
  },
  {
    method: 'GET',
    path: '/api/patient/bookings',
    auth: true,
    roles: ['patient'],
    async handler({ db, user, url, send }) {
      const status = url.searchParams.get('status') || '';
      const { limit, offset } = parsePagination(url);
      const whereStatus = status ? 'AND b.status = ?' : '';
      const args = status ? [user.id, status, limit, offset] : [user.id, limit, offset];
      const rows = await statement(db,
        `${BOOKING_SELECT}
         WHERE b.patient_user_id = ? ${whereStatus}
         ORDER BY b.created_at DESC
         LIMIT ? OFFSET ?`,
      ).all(...args);
      const totalRow = await statement(db,
        `SELECT COUNT(*) AS count FROM bookings b WHERE b.patient_user_id = ? ${whereStatus}`,
      ).get(...(status ? [user.id, status] : [user.id]));
      return send(200, { data: rows.map(patientBookingView), total: Number(totalRow.count || 0), limit, offset });
    },
  },
  {
    method: 'GET',
    path: '/api/patient/bookings/:id',
    auth: true,
    roles: ['patient'],
    async handler({ db, user, params, send }) {
      const id = intValue(params.id, 'id', { min: 1 });
      const booking = await patientBooking(db, user.id, id);
      assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
      return send(200, { data: patientBookingView(booking) });
    },
  },
  {
    method: 'POST',
    path: '/api/patient/bookings',
    auth: true,
    roles: ['patient'],
    async handler({ db, body, user, config, context, send }) {
      const slotId = intValue(body.slotId, 'slotId', { min: 1 });
      const patientName = cleanText(body.patientName, 80);
      const phone = normalizePhone(body.phone || user.phone);
      const clientRequestId = cleanText(body.clientRequestId, 100) || null;
      assert(patientName.length >= 3, 400, 'VALIDATION', 'اسم المريض يجب أن يكون 3 أحرف على الأقل');
      assert(phone.length >= 7 && phone.length <= 15, 400, 'VALIDATION', 'رقم الهاتف غير صالح');

      const result = await atomicWorkflow(db, function* (tx) {
        yield* lockPatient(tx, user);
        if (clientRequestId) {
          const existing = yield statement(tx,
            'SELECT id FROM bookings WHERE patient_user_id = ? AND client_request_id = ?',
          ).get(user.id, clientRequestId);
          if (existing) {
            return { id: existing.id, replayed: true };
          }
        }

        const slot = yield slotById(tx, slotId, { lock: true });
        assert(slot, 404, 'NOT_FOUND', 'الموعد غير موجود');
        assert(slot.status === 'open', 409, 'SLOT_UNAVAILABLE', 'هذا الموعد لم يعد متاحاً');
        assert(slot.doctorActive === 1 && slot.clinicStatus === 'verified', 409, 'SLOT_UNAVAILABLE', 'الطبيب أو العيادة غير متاح');
        assert(slot.slot_date >= todayIso(config.timezone), 409, 'SLOT_UNAVAILABLE', 'لا يمكن الحجز في تاريخ ماضٍ');

        const doctor = yield statement(tx,
          'SELECT id, name, fee FROM doctors WHERE id = ? AND active = 1',
        ).get(slot.doctor_id);
        assert(doctor, 409, 'SLOT_UNAVAILABLE', 'الطبيب غير متاح');

        assert(yield bookSlot(tx, slotId), 409, 'SLOT_UNAVAILABLE', 'هذا الموعد لم يعد متاحاً');
        const publicId = yield nextPublicId(tx, 'bookings', 'AF', slot.slot_date);
        const at = nowIso();
        const inserted = yield statement(tx,
          `INSERT INTO bookings
            (public_id, patient_user_id, clinic_id, doctor_id, slot_id, patient_name, phone, fee,
             status, client_request_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
        ).run(
          publicId,
          user.id,
          slot.clinicId,
          doctor.id,
          slotId,
          patientName,
          phone,
          doctor.fee,
          clientRequestId,
          at,
          at,
        );
        const bookingId = Number(inserted.lastInsertRowid);

        const clinicUser = yield statement(tx,'SELECT user_id FROM clinics WHERE id = ?').get(slot.clinicId);
        if (clinicUser) {
          yield notify(
            tx,
            clinicUser.user_id,
            'booking_created',
            'طلب حجز جديد',
            `${patientName} طلب موعداً مع ${doctor.name} بتاريخ ${slot.slot_date} الساعة ${slot.slot_time}.`,
            { bookingId },
          );
        }
        yield notify(
          tx,
          user.id,
          'booking_created',
          'تم إرسال طلب الحجز',
          `طلبك ${publicId} بانتظار تأكيد العيادة.`,
          { bookingId },
        );
        yield audit(tx, context, 'booking_create', 'booking', bookingId, {
          publicId,
          slotId,
          doctorId: doctor.id,
        });
        return { id: bookingId, replayed: false };
      });

      const booking = await bookingDetail(db, result.id);
      return send(result.replayed ? 200 : 201, { data: patientBookingView(booking), replayed: result.replayed });
    },
  },
  {
    method: 'POST',
    path: '/api/patient/bookings/:id/cancel',
    auth: true,
    roles: ['patient'],
    async handler({ db, user, params, context, send }) {
      const id = intValue(params.id, 'id', { min: 1 });
      const result = await atomicWorkflow(db, function* (tx) {
        yield* lockPatient(tx, user);
        const booking = yield statement(tx,
          'SELECT * FROM bookings WHERE id = ? AND patient_user_id = ?' + lockClause(tx),
        ).get(id, user.id);
        assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
        assert(['pending', 'confirmed'].includes(booking.status), 409, 'INVALID_STATE', 'لا يمكن إلغاء الحجز في حالته الحالية');
        const at = nowIso();
        yield statement(tx,
          "UPDATE bookings SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?",
        ).run(at, at, id);
        yield releaseSlot(tx, booking.slot_id);
        const clinicUser = yield statement(tx,'SELECT user_id FROM clinics WHERE id = ?').get(booking.clinic_id);
        if (clinicUser) {
          yield notify(
            tx,
            clinicUser.user_id,
            'booking_cancelled',
            'ألغى المريض الحجز',
            `ألغى المريض الحجز ${booking.public_id}.`,
            { bookingId: id },
          );
        }
        yield audit(tx, context, 'booking_cancel_patient', 'booking', id, { publicId: booking.public_id });
        return yield bookingDetail(tx, id);
      });
      return send(200, { data: patientBookingView(result) });
    },
  },
  {
    method: 'GET',
    path: '/api/patient/reservations',
    auth: true,
    roles: ['patient'],
    async handler({ db, user, url, send }) {
      const status = url.searchParams.get('status') || '';
      const { limit, offset } = parsePagination(url);
      const whereStatus = status ? 'AND r.status = ?' : '';
      const args = status ? [user.id, status, limit, offset] : [user.id, limit, offset];
      const rows = await statement(db,
        `${RESERVATION_SELECT}
         WHERE r.patient_user_id = ? ${whereStatus}
         ORDER BY r.created_at DESC
         LIMIT ? OFFSET ?`,
      ).all(...args);
      const totalRow = await statement(db,
        `SELECT COUNT(*) AS count FROM reservations r WHERE r.patient_user_id = ? ${whereStatus}`,
      ).get(...(status ? [user.id, status] : [user.id]));
      return send(200, { data: rows, total: Number(totalRow.count || 0), limit, offset });
    },
  },
  {
    method: 'GET',
    path: '/api/patient/reservations/:id',
    auth: true,
    roles: ['patient'],
    async handler({ db, user, params, send }) {
      const id = intValue(params.id, 'id', { min: 1 });
      const reservation = await patientReservation(db, user.id, id);
      assert(reservation, 404, 'NOT_FOUND', 'الطلب غير موجود');
      return send(200, { data: reservation });
    },
  },
  {
    method: 'POST',
    path: '/api/patient/reservations',
    auth: true,
    roles: ['patient'],
    async handler({ db, body, user, config, context, send }) {
      const offerId = intValue(body.offerId, 'offerId', { min: 1 });
      const quantity = intValue(body.quantity, 'quantity', { min: 1, max: 5 });
      const patientName = cleanText(body.patientName, 80);
      const phone = normalizePhone(body.phone || user.phone);
      const note = cleanText(body.note, 300);
      const clientRequestId = cleanText(body.clientRequestId, 100) || null;
      assert(patientName.length >= 3, 400, 'VALIDATION', 'اسم المريض يجب أن يكون 3 أحرف على الأقل');
      assert(phone.length >= 7 && phone.length <= 15, 400, 'VALIDATION', 'رقم الهاتف غير صالح');

      const result = await atomicWorkflow(db, function* (tx) {
        yield* lockPatient(tx, user);
        if (clientRequestId) {
          const existing = yield statement(tx,
            'SELECT id FROM reservations WHERE patient_user_id = ? AND client_request_id = ?',
          ).get(user.id, clientRequestId);
          if (existing) return { id: existing.id, replayed: true };
        }

        const offer = yield statement(tx,
          `SELECT
             o.*,
             p.status AS "pharmacyStatus",
             p.user_id AS "pharmacyUserId",
             m.active AS "medicineActive",
             m.name AS "medicineName"
           FROM pharmacy_offers o
           JOIN pharmacies p ON p.id = o.pharmacy_id
           JOIN medicines m ON m.id = o.medicine_id
           WHERE o.id = ?` + lockClause(tx, ' FOR UPDATE OF o, p, m'),
        ).get(offerId);
        assert(offer, 404, 'NOT_FOUND', 'عرض الدواء غير موجود');
        assert(offer.pharmacyStatus === 'verified', 409, 'PHARMACY_UNAVAILABLE', 'الصيدلية غير متاحة');
        assert(offer.medicineActive === 1, 409, 'MEDICINE_UNAVAILABLE', 'الدواء غير متاح');
        assert(offer.status !== 'out_of_stock' && offer.quantity >= quantity, 409, 'OUT_OF_STOCK', 'الكمية المطلوبة غير متوفرة');

        const remaining = Number(offer.quantity) - quantity;
        yield setOfferStock(tx, offer.id, remaining);
        const publicId = yield nextPublicId(tx, 'reservations', 'RS', todayIso(config.timezone));
        const at = nowIso();
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const inserted = yield statement(tx,
          `INSERT INTO reservations
            (public_id, patient_user_id, pharmacy_id, offer_id, medicine_id, quantity, patient_name,
             phone, note, status, client_request_id, created_at, updated_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
        ).run(
          publicId,
          user.id,
          offer.pharmacy_id,
          offer.id,
          offer.medicine_id,
          quantity,
          patientName,
          phone,
          note,
          clientRequestId,
          at,
          at,
          expiresAt,
        );
        const reservationId = Number(inserted.lastInsertRowid);

        yield notify(
          tx,
          offer.pharmacyUserId,
          'reservation_created',
          'طلب دواء جديد',
          `${patientName} طلب ${quantity} من ${offer.medicineName} — ${publicId}.`,
          { reservationId },
        );
        yield notify(
          tx,
          user.id,
          'reservation_created',
          'تم إرسال طلب الدواء',
          `طلبك ${publicId} بانتظار تأكيد الصيدلية.`,
          { reservationId },
        );
        yield audit(tx, context, 'reservation_create', 'reservation', reservationId, {
          publicId,
          offerId,
          quantity,
          remaining,
        });
        return { id: reservationId, replayed: false };
      });

      const reservation = await reservationDetail(db, result.id);
      return send(result.replayed ? 200 : 201, { data: reservation, replayed: result.replayed });
    },
  },
  {
    method: 'POST',
    path: '/api/patient/reservations/:id/cancel',
    auth: true,
    roles: ['patient'],
    async handler({ db, user, params, context, send }) {
      const id = intValue(params.id, 'id', { min: 1 });
      const result = await atomicWorkflow(db, function* (tx) {
        yield* lockPatient(tx, user);
        const reservation = yield statement(tx,
          'SELECT * FROM reservations WHERE id = ? AND patient_user_id = ?' + lockClause(tx),
        ).get(id, user.id);
        assert(reservation, 404, 'NOT_FOUND', 'الطلب غير موجود');
        assert(
          ['pending', 'confirmed', 'ready'].includes(reservation.status),
          409,
          'INVALID_STATE',
          'لا يمكن إلغاء الطلب في حالته الحالية',
        );
        const at = nowIso();
        yield statement(tx,
          "UPDATE reservations SET status = 'cancelled', updated_at = ? WHERE id = ?",
        ).run(at, id);
        yield restoreOfferStock(tx, reservation.offer_id, reservation.quantity);
        const pharmacyUser = yield statement(tx,'SELECT user_id FROM pharmacies WHERE id = ?').get(reservation.pharmacy_id);
        if (pharmacyUser) {
          yield notify(
            tx,
            pharmacyUser.user_id,
            'reservation_cancelled',
            'ألغى المريض طلب الدواء',
            `ألغى المريض الطلب ${reservation.public_id} وأُعيدت الكمية للمخزون.`,
            { reservationId: id },
          );
        }
        yield audit(tx, context, 'reservation_cancel_patient', 'reservation', id, {
          publicId: reservation.public_id,
        });
        return yield reservationDetail(tx, id);
      });
      return send(200, { data: result });
    },
  },
];
