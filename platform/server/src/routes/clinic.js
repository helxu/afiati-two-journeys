import {
  addDaysIso,
  assert,
  cleanText,
  intValue,
  isDateIso,
  isTime24,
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
  BOOKING_SELECT,
  bookSlot,
  bookingDetail,
  bookingForClinic,
  clinicDoctor,
  doctorSlots,
  getClinicByUserId,
  releaseSlot,
  requireVerifiedClinic,
  slotById,
} from '../domain.js';
import { atomicWorkflow, statement, mapResult } from '../query-compat.js';

function profilePayload(db, clinic) {
  const user = statement(db, 'SELECT id, phone, name, role, status, created_at AS "createdAt" FROM users WHERE id = ?')
    .get(clinic.user_id);
  return mapResult(user, user => ({
    id: clinic.id,
    userId: clinic.user_id,
    name: clinic.name,
    city: clinic.city,
    area: clinic.area,
    address: clinic.address,
    phone: clinic.phone,
    licenseNumber: clinic.license_number,
    description: clinic.description,
    status: clinic.status,
    rejectionReason: clinic.rejection_reason,
    verifiedAt: clinic.verified_at,
    createdAt: clinic.created_at,
    updatedAt: clinic.updated_at,
    user,
  }));
}

function validateDoctorInput(body, { partial = false } = {}) {
  const result = {};
  if (!partial || body.name !== undefined) {
    result.name = cleanText(body.name, 80);
    assert(result.name.length >= 2, 400, 'VALIDATION', 'اسم الطبيب مطلوب');
  }
  if (!partial || body.specialty !== undefined) {
    result.specialty = cleanText(body.specialty, 60);
    assert(result.specialty.length >= 2, 400, 'VALIDATION', 'التخصص مطلوب');
  }
  if (!partial || body.fee !== undefined) {
    result.fee = intValue(body.fee, 'fee', { min: 0, max: 1_000_000 });
  }
  if (!partial || body.experience !== undefined) {
    result.experience = intValue(body.experience ?? 0, 'experience', { min: 0, max: 80 });
  }
  if (!partial || body.days !== undefined) {
    result.days = cleanText(body.days, 120);
  }
  if (!partial || body.bio !== undefined) {
    result.bio = cleanText(body.bio, 500);
  }
  if (!partial || body.image !== undefined) {
    result.image = cleanText(body.image, 500);
  }
  return result;
}

function notifyPatientBooking(db, booking, type, title, body) {
  return notify(db, booking.patientUserId, type, title, body, {
    bookingId: booking.id,
    publicId: booking.publicId,
  });
}

function lockClause(tx, clause = ' FOR UPDATE') {
  return typeof tx.prepare === 'function' ? '' : clause;
}

export const clinicRoutes = [
  {
    method: 'GET',
    path: '/api/clinic/profile',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, send }) {
      const clinic = await getClinicByUserId(db, user.id);
      assert(clinic, 404, 'CLINIC_NOT_FOUND', 'لا يوجد ملف عيادة لهذا الحساب');
      return send(200, { data: await profilePayload(db, clinic) });
    },
  },
  {
    method: 'PATCH',
    path: '/api/clinic/profile',
    auth: true,
    roles: ['clinic'],
    async handler({ db, body, user, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield getClinicByUserId(tx, user.id, { lock: true });
        assert(clinic, 404, 'CLINIC_NOT_FOUND', 'لا يوجد ملف عيادة لهذا الحساب');
        assert(clinic.status !== 'suspended', 403, 'PROVIDER_SUSPENDED', 'الحساب موقوف من الإدارة');
  
        const name = body.name === undefined ? clinic.name : cleanText(body.name, 120);
        const city = body.city === undefined ? clinic.city : cleanText(body.city, 60);
        const area = body.area === undefined ? clinic.area : cleanText(body.area, 80);
        const address = body.address === undefined ? clinic.address : cleanText(body.address, 200);
        const phone = body.phone === undefined ? clinic.phone : cleanText(body.phone, 30);
        const description = body.description === undefined ? clinic.description : cleanText(body.description, 500);
        assert(name.length >= 2, 400, 'VALIDATION', 'اسم العيادة مطلوب');
        assert(city.length >= 2, 400, 'VALIDATION', 'المدينة مطلوبة');
        assert(area.length >= 2, 400, 'VALIDATION', 'المنطقة مطلوبة');
        assert(address.length >= 3, 400, 'VALIDATION', 'العنوان مطلوب');
        assert(phone.length >= 3, 400, 'VALIDATION', 'هاتف العيادة مطلوب');
  
        yield statement(tx,
          `UPDATE clinics
           SET name = ?, city = ?, area = ?, address = ?, phone = ?, description = ?, updated_at = ?
           WHERE id = ?`,
        ).run(name, city, area, address, phone, description, nowIso(), clinic.id);
        yield audit(tx, context, 'clinic_profile_update', 'clinic', clinic.id, {});
        return reply(200, { data: yield profilePayload(tx, yield getClinicByUserId(tx, user.id)) });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/clinic/profile/resubmit',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield getClinicByUserId(tx, user.id, { lock: true });
        assert(clinic, 404, 'CLINIC_NOT_FOUND', 'لا يوجد ملف عيادة لهذا الحساب');
        assert(['pending', 'rejected'].includes(clinic.status), 409, 'INVALID_STATE', 'لا يمكن إعادة الإرسال في هذه الحالة');
        yield statement(tx,
          "UPDATE clinics SET status = 'pending', rejection_reason = NULL, updated_at = ? WHERE id = ?",
        ).run(nowIso(), clinic.id);
        yield notifyAdmins(
          tx,
          'provider_resubmitted',
          'إعادة إرسال طلب عيادة',
          `${clinic.name} أعادت إرسال طلب التحقق.`,
          { providerType: 'clinic', providerId: clinic.id },
        );
        yield audit(tx, context, 'clinic_resubmit', 'clinic', clinic.id, {});
        return reply(200, { ok: true, status: 'pending' });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'GET',
    path: '/api/clinic/stats',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, config, send }) {
      const clinic = await requireVerifiedClinic(db, user);
      const rows = await statement(db,
        'SELECT status, COUNT(*) AS count FROM bookings WHERE clinic_id = ? GROUP BY status',
      ).all(clinic.id);
      const counts = Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
      const today = todayIso(config.timezone);
      const todayBookings = await statement(db,
        `SELECT COUNT(*) AS count
         FROM bookings b JOIN doctor_slots s ON s.id = b.slot_id
         WHERE b.clinic_id = ? AND s.slot_date = ? AND b.status IN ('pending', 'confirmed')`,
      ).get(clinic.id, today);
      const revenue = await statement(db,
        "SELECT COALESCE(SUM(fee), 0) AS total FROM bookings WHERE clinic_id = ? AND status = 'completed'",
      ).get(clinic.id);
      const doctors = await statement(db,
        'SELECT COUNT(*) AS count FROM doctors WHERE clinic_id = ? AND active = 1',
      ).get(clinic.id);
      const slots = await statement(db,
        `SELECT COUNT(*) AS count
         FROM doctor_slots s JOIN doctors d ON d.id = s.doctor_id
         WHERE d.clinic_id = ? AND d.active = 1 AND s.status = 'open' AND s.slot_date >= ?`,
      ).get(clinic.id, today);

      return send(200, {
        data: {
          bookings: {
            total: Object.values(counts).reduce((sum, value) => sum + value, 0),
            pending: counts.pending || 0,
            confirmed: counts.confirmed || 0,
            completed: counts.completed || 0,
            cancelled: counts.cancelled || 0,
            rejected: counts.rejected || 0,
            noShow: counts.no_show || 0,
            today: Number(todayBookings.count || 0),
          },
          revenue: Number(revenue.total || 0),
          doctors: Number(doctors.count || 0),
          openSlots: Number(slots.count || 0),
        },
      });
    },
  },
  {
    method: 'GET',
    path: '/api/clinic/doctors',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, config, send }) {
      const clinic = await requireVerifiedClinic(db, user);
      const rows = await statement(db,
        `SELECT
           d.id, d.name, d.specialty, d.fee, d.experience, d.rating, d.days, d.bio, d.image,
           d.active, d.created_at AS "createdAt", d.updated_at AS "updatedAt",
           (SELECT COUNT(*) FROM doctor_slots s
             WHERE s.doctor_id = d.id AND s.status = 'open' AND s.slot_date >= ?) AS "openSlots"
         FROM doctors d
         WHERE d.clinic_id = ?
         ORDER BY d.active DESC, d.name ASC`,
      ).all(todayIso(config.timezone), clinic.id);
      return send(200, { data: rows.map(row => ({ ...row, openSlots: Number(row.openSlots) })) });
    },
  },
  {
    method: 'POST',
    path: '/api/clinic/doctors',
    auth: true,
    roles: ['clinic'],
    async handler({ db, body, user, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const data = validateDoctorInput(body);
        const at = nowIso();
        const result = yield statement(tx,
          `INSERT INTO doctors
            (clinic_id, name, specialty, fee, experience, rating, days, bio, image, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 1, ?, ?)`,
        ).run(
          clinic.id,
          data.name,
          data.specialty,
          data.fee,
          data.experience,
          data.days || '',
          data.bio || '',
          data.image || '',
          at,
          at,
        );
        const doctorId = Number(result.lastInsertRowid);
        yield audit(tx, context, 'doctor_create', 'doctor', doctorId, { name: data.name, specialty: data.specialty });
        return reply(201, {
          data: yield statement(tx,'SELECT * FROM doctors WHERE id = ?').get(doctorId),
        });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'PATCH',
    path: '/api/clinic/doctors/:id',
    auth: true,
    roles: ['clinic'],
    async handler({ db, body, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const doctorId = intValue(params.id, 'id', { min: 1 });
        const doctor = yield clinicDoctor(tx, clinic.id, doctorId, { lock: true });
        assert(doctor, 404, 'NOT_FOUND', 'الطبيب غير موجود في عيادتك');
        const data = validateDoctorInput(body, { partial: true });
  
        const next = {
          name: data.name ?? doctor.name,
          specialty: data.specialty ?? doctor.specialty,
          fee: data.fee ?? doctor.fee,
          experience: data.experience ?? doctor.experience,
          days: data.days ?? doctor.days,
          bio: data.bio ?? doctor.bio,
          image: data.image ?? doctor.image,
          active: body.active === undefined ? doctor.active : (body.active ? 1 : 0),
        };
  
        yield statement(tx,
          `UPDATE doctors
           SET name = ?, specialty = ?, fee = ?, experience = ?, days = ?, bio = ?, image = ?, active = ?, updated_at = ?
           WHERE id = ? AND clinic_id = ?`,
        ).run(
          next.name,
          next.specialty,
          next.fee,
          next.experience,
          next.days,
          next.bio,
          next.image,
          next.active,
          nowIso(),
          doctorId,
          clinic.id,
        );
        if (next.active === 0) {
          yield statement(tx,
            "UPDATE doctor_slots SET status = 'closed', updated_at = ? WHERE doctor_id = ? AND status = 'open'",
          ).run(nowIso(), doctorId);
        }
        yield audit(tx, context, 'doctor_update', 'doctor', doctorId, { active: next.active });
        return reply(200, {
          data: yield statement(tx,'SELECT * FROM doctors WHERE id = ?').get(doctorId),
        });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'DELETE',
    path: '/api/clinic/doctors/:id',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const doctorId = intValue(params.id, 'id', { min: 1 });
        const doctor = yield clinicDoctor(tx, clinic.id, doctorId, { lock: true });
        assert(doctor, 404, 'NOT_FOUND', 'الطبيب غير موجود في عيادتك');
        yield statement(tx,'UPDATE doctors SET active = 0, updated_at = ? WHERE id = ?')
          .run(nowIso(), doctorId);
        yield statement(tx,
          "UPDATE doctor_slots SET status = 'closed', updated_at = ? WHERE doctor_id = ? AND status = 'open'",
        ).run(nowIso(), doctorId);
        yield audit(tx, context, 'doctor_deactivate', 'doctor', doctorId, {});
        return reply(200, { ok: true });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'GET',
    path: '/api/clinic/slots',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, url, config, send }) {
      const clinic = await requireVerifiedClinic(db, user);
      const doctorId = intValue(url.searchParams.get('doctorId'), 'doctorId', { min: 1 });
      const doctor = await clinicDoctor(db, clinic.id, doctorId);
      assert(doctor, 404, 'NOT_FOUND', 'الطبيب غير موجود في عيادتك');
      const from = url.searchParams.get('from') || todayIso(config.timezone);
      const days = intValue(url.searchParams.get('days') || 14, 'days', { min: 1, max: 60 });
      assert(isDateIso(from) && Number.isFinite(Date.parse(from)), 400, 'VALIDATION', 'التاريخ غير صالح');
      const slots = await statement(db,
        `SELECT id, slot_date AS "slotDate", slot_time AS "slotTime", status
         FROM doctor_slots
         WHERE doctor_id = ? AND slot_date >= ? AND slot_date < ?
         ORDER BY slot_date, slot_time`,
      ).all(doctorId, from, addDaysIso(from, Math.max(1, Math.min(60, days))));
      return send(200, { data: slots });
    },
  },
  {
    method: 'POST',
    path: '/api/clinic/slots',
    auth: true,
    roles: ['clinic'],
    async handler({ db, body, user, config, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const doctorId = intValue(body.doctorId, 'doctorId', { min: 1 });
        const doctor = yield clinicDoctor(tx, clinic.id, doctorId, { lock: true });
        assert(doctor, 404, 'NOT_FOUND', 'الطبيب غير موجود في عيادتك');
        assert(doctor.active === 1, 409, 'INVALID_STATE', 'الطبيب غير مفعّل');
        const date = String(body.date || '');
        assert(isDateIso(date), 400, 'VALIDATION', 'التاريخ يجب أن يكون بصيغة YYYY-MM-DD');
        const today = todayIso(config.timezone);
        assert(date >= today, 400, 'VALIDATION', 'لا يمكن إضافة مواعيد في تاريخ ماضٍ');
        assert(date <= addDaysIso(today, 90), 400, 'VALIDATION', 'لا يمكن إضافة مواعيد أبعد من 90 يوماً');
        assert(Array.isArray(body.times) && body.times.length > 0, 400, 'VALIDATION', 'أضف وقتاً واحداً على الأقل');
        assert(body.times.length <= 48, 400, 'VALIDATION', 'الحد الأقصى 48 موعداً في الطلب');
  
        const times = [...new Set(body.times.map((time) => String(time).trim()))];
        for (const time of times) {
          assert(isTime24(time), 400, 'VALIDATION', `الوقت غير صالح: ${time}`);
        }
  
        const created = [];
        const skipped = [];
        for (const time of times) {
          const at = nowIso();
          const result = yield statement(tx,
            `INSERT INTO doctor_slots
              (doctor_id, slot_date, slot_time, status, created_at, updated_at)
             VALUES (?, ?, ?, 'open', ?, ?) ON CONFLICT (doctor_id, slot_date, slot_time) DO NOTHING`,
          ).run(doctorId, date, time, at, at);
          if (Number(result.changes) > 0) created.push(time);
          else skipped.push(time);
        }
        yield audit(tx, context, 'slots_create', 'doctor', doctorId, { date, created, skipped });
        return reply(201, { data: { created, skipped } });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'DELETE',
    path: '/api/clinic/slots/:id',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const slotId = intValue(params.id, 'id', { min: 1 });
        const slot = yield statement(tx,
          `SELECT s.* FROM doctor_slots s
           JOIN doctors d ON d.id = s.doctor_id
           WHERE s.id = ? AND d.clinic_id = ?` + lockClause(tx, ' FOR UPDATE OF s'),
        ).get(slotId, clinic.id);
        assert(slot, 404, 'NOT_FOUND', 'الموعد غير موجود');
        assert(slot.status === 'open', 409, 'INVALID_STATE', 'لا يمكن حذف موعد محجوز أو مغلق');
        const history = yield statement(tx, 'SELECT id FROM bookings WHERE slot_id = ? LIMIT 1').get(slotId);
        assert(!history, 409, 'SLOT_HAS_HISTORY', 'لا يمكن حذف موعد مرتبط بسجل حجز سابق');
        yield statement(tx, 'DELETE FROM doctor_slots WHERE id = ?').run(slotId);
        yield audit(tx, context, 'slot_delete', 'slot', slotId, {});
        return reply(200, { ok: true });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'GET',
    path: '/api/clinic/bookings',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, url, send }) {
      const clinic = await requireVerifiedClinic(db, user);
      const status = url.searchParams.get('status') || '';
      const doctorId = url.searchParams.get('doctorId') || '';
      const date = url.searchParams.get('date') || '';
      const { limit, offset } = parsePagination(url);
      const conditions = ['b.clinic_id = ?'];
      const args = [clinic.id];
      if (status) { conditions.push('b.status = ?'); args.push(status); }
      if (doctorId) { conditions.push('b.doctor_id = ?'); args.push(intValue(doctorId, 'doctorId', { min: 1 })); }
      if (date) { conditions.push('s.slot_date = ?'); args.push(date); }
      const where = conditions.join(' AND ');
      const rows = await statement(db,
        `${BOOKING_SELECT} WHERE ${where} ORDER BY s.slot_date DESC, s.slot_time DESC LIMIT ? OFFSET ?`,
      ).all(...args, limit, offset);
      const totalRow = await statement(db,
        `SELECT COUNT(*) AS count FROM bookings b JOIN doctor_slots s ON s.id = b.slot_id WHERE ${where}`,
      ).get(...args);
      return send(200, { data: rows, total: Number(totalRow.count || 0), limit, offset });
    },
  },
  {
    method: 'GET',
    path: '/api/clinic/bookings/:id',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, params, send }) {
      const clinic = await requireVerifiedClinic(db, user);
      const bookingId = intValue(params.id, 'id', { min: 1 });
      const booking = await bookingForClinic(db, clinic.id, bookingId);
      assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
      return send(200, {
        data: booking,
        slots: await doctorSlots(db, booking.doctorId, { days: 21 }),
      });
    },
  },
  {
    method: 'POST',
    path: '/api/clinic/bookings/:id/confirm',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const bookingId = intValue(params.id, 'id', { min: 1 });
        const result = yield* (function* () {
          const booking = yield bookingForClinic(tx, clinic.id, bookingId, { lock: true });
          assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
          if (booking.status === 'confirmed') return yield bookingDetail(tx, bookingId);
          assert(booking.status === 'pending', 409, 'INVALID_STATE', 'لا يمكن تأكيد الحجز في حالته الحالية');
          const at = nowIso();
          yield statement(tx,
            "UPDATE bookings SET status = 'confirmed', confirmed_at = ?, updated_at = ? WHERE id = ?",
          ).run(at, at, bookingId);
          yield notifyPatientBooking(
            tx,
            booking,
            'booking_confirmed',
            'تم تأكيد حجزك',
            `تم تأكيد موعدك مع ${booking.doctorName} يوم ${booking.slotDate} الساعة ${booking.slotTime}.`,
          );
          yield audit(tx, context, 'booking_confirm', 'booking', bookingId, { publicId: booking.publicId });
          return yield bookingDetail(tx, bookingId);
        })();
        return reply(200, { data: result });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/clinic/bookings/:id/reject',
    auth: true,
    roles: ['clinic'],
    async handler({ db, body, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const bookingId = intValue(params.id, 'id', { min: 1 });
        const reason = cleanText(body.reason, 300);
        const result = yield* (function* () {
          const booking = yield bookingForClinic(tx, clinic.id, bookingId, { lock: true });
          assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
          assert(['pending', 'confirmed'].includes(booking.status), 409, 'INVALID_STATE', 'لا يمكن رفض الحجز في حالته الحالية');
          const at = nowIso();
          yield statement(tx,
            "UPDATE bookings SET status = 'rejected', reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ?",
          ).run(reason || null, at, at, bookingId);
          yield releaseSlot(tx, booking.slotId);
          yield notifyPatientBooking(
            tx,
            booking,
            'booking_rejected',
            'تعذر تأكيد الحجز',
            reason || 'اعتذرت العيادة عن الموعد. يمكنك اختيار موعد آخر.',
          );
          yield audit(tx, context, 'booking_reject', 'booking', bookingId, {
            publicId: booking.publicId,
            reason,
          });
          return yield bookingDetail(tx, bookingId);
        })();
        return reply(200, { data: result });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/clinic/bookings/:id/reschedule',
    auth: true,
    roles: ['clinic'],
    async handler({ db, body, user, params, config, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const bookingId = intValue(params.id, 'id', { min: 1 });
        const newSlotId = intValue(body.slotId, 'slotId', { min: 1 });
        const result = yield* (function* () {
          const booking = yield bookingForClinic(tx, clinic.id, bookingId, { lock: true });
          assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
          assert(['pending', 'confirmed'].includes(booking.status), 409, 'INVALID_STATE', 'لا يمكن تعديل الحجز في حالته الحالية');
          assert(Number(newSlotId) !== Number(booking.slotId), 409, 'INVALID_STATE', 'اختر موعداً مختلفاً');
          const newSlot = yield slotById(tx, newSlotId, { lock: true });
          assert(newSlot, 404, 'NOT_FOUND', 'الموعد الجديد غير موجود');
          assert(newSlot.doctorActive === 1 && newSlot.clinicStatus === 'verified', 409, 'SLOT_UNAVAILABLE', 'الطبيب أو العيادة غير متاح');
          assert(newSlot.status === 'open', 409, 'SLOT_UNAVAILABLE', 'الموعد الجديد غير متاح');
          assert(Number(newSlot.doctor_id) === Number(booking.doctorId), 400, 'VALIDATION', 'يجب أن يكون الموعد الجديد مع نفس الطبيب');
          assert(newSlot.slot_date >= todayIso(config.timezone), 409, 'SLOT_UNAVAILABLE', 'لا يمكن اختيار تاريخ ماضٍ');
          assert(yield bookSlot(tx, newSlotId), 409, 'SLOT_UNAVAILABLE', 'الموعد الجديد لم يعد متاحاً');
          yield releaseSlot(tx, booking.slotId);
          const at = nowIso();
          yield statement(tx,
            `UPDATE bookings
             SET slot_id = ?, status = 'confirmed', confirmed_at = COALESCE(confirmed_at, ?), updated_at = ?
             WHERE id = ?`,
          ).run(newSlotId, at, at, bookingId);
          yield notifyPatientBooking(
            tx,
            booking,
            'booking_rescheduled',
            'تم تغيير موعدك',
            `تم نقل موعدك إلى ${newSlot.slot_date} الساعة ${newSlot.slot_time}.`,
          );
          yield audit(tx, context, 'booking_reschedule', 'booking', bookingId, {
            publicId: booking.publicId,
            oldSlotId: booking.slotId,
            newSlotId,
          });
          return yield bookingDetail(tx, bookingId);
        })();
        return reply(200, { data: result });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/clinic/bookings/:id/complete',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const bookingId = intValue(params.id, 'id', { min: 1 });
        const result = yield* (function* () {
          const booking = yield bookingForClinic(tx, clinic.id, bookingId, { lock: true });
          assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
          assert(booking.status === 'confirmed', 409, 'INVALID_STATE', 'لا يمكن إكمال الحجز قبل تأكيده');
          const at = nowIso();
          yield statement(tx,
            "UPDATE bookings SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?",
          ).run(at, at, bookingId);
          yield notifyPatientBooking(
            tx,
            booking,
            'booking_completed',
            'تمت الزيارة',
            `تم تسجيل حضورك لموعد ${booking.doctorName}.`,
          );
          yield audit(tx, context, 'booking_complete', 'booking', bookingId, { publicId: booking.publicId });
          return yield bookingDetail(tx, bookingId);
        })();
        return reply(200, { data: result });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'POST',
    path: '/api/clinic/bookings/:id/no-show',
    auth: true,
    roles: ['clinic'],
    async handler({ db, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const bookingId = intValue(params.id, 'id', { min: 1 });
        const result = yield* (function* () {
          const booking = yield bookingForClinic(tx, clinic.id, bookingId, { lock: true });
          assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
          assert(booking.status === 'confirmed', 409, 'INVALID_STATE', 'لا يمكن تسجيل عدم الحضور قبل تأكيد الحجز');
          const at = nowIso();
          yield statement(tx,
            "UPDATE bookings SET status = 'no_show', updated_at = ? WHERE id = ?",
          ).run(at, bookingId);
          yield notifyPatientBooking(
            tx,
            booking,
            'booking_no_show',
            'لم يتم تسجيل الحضور',
            `سجلت العيادة عدم الحضور لموعد ${booking.doctorName}.`,
          );
          yield audit(tx, context, 'booking_no_show', 'booking', bookingId, { publicId: booking.publicId });
          return yield bookingDetail(tx, bookingId);
        })();
        return reply(200, { data: result });
      });
      return send(response.status, response.payload);
    },
  },
  {
    method: 'PATCH',
    path: '/api/clinic/bookings/:id/note',
    auth: true,
    roles: ['clinic'],
    async handler({ db, body, user, params, context, send }) {
      const reply = (status, payload) => ({ status, payload });
      const response = await atomicWorkflow(db, function* (tx) {
        const account = yield statement(tx, "SELECT id FROM users WHERE id = ? AND role = 'clinic' AND status = 'active'" + lockClause(tx, ' FOR NO KEY UPDATE')).get(user.id);
        assert(account, 403, 'FORBIDDEN', 'الحساب غير متاح');
        const clinic = yield requireVerifiedClinic(tx, user, { lock: true });
        const bookingId = intValue(params.id, 'id', { min: 1 });
        const booking = yield bookingForClinic(tx, clinic.id, bookingId, { lock: true });
        assert(booking, 404, 'NOT_FOUND', 'الحجز غير موجود');
        const note = cleanText(body.note, 500);
        yield statement(tx,'UPDATE bookings SET internal_note = ?, updated_at = ? WHERE id = ?')
          .run(note || null, nowIso(), bookingId);
        yield audit(tx, context, 'booking_note', 'booking', bookingId, {});
        return reply(200, { data: yield bookingDetail(tx, bookingId) });
      });
      return send(response.status, response.payload);
    },
  },
];
