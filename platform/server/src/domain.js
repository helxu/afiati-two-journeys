import { catalogStatement } from './catalog-query.js';
import { atomicWorkflow, mapResult, statement } from './query-compat.js';
import {
  addDaysIso,
  fail,
  makePublicId,
  nowIso,
  parseJson,
  todayIso,
} from './util.js';
import { notify, sanitizeUser, unreadNotificationCount } from './security.js';

export const BOOKING_SELECT = `
  SELECT
    b.id,
    b.public_id AS "publicId",
    b.patient_user_id AS "patientUserId",
    b.clinic_id AS "clinicId",
    b.doctor_id AS "doctorId",
    b.slot_id AS "slotId",
    b.patient_name AS "patientName",
    b.phone,
    b.fee,
    b.status,
    b.reason,
    b.internal_note AS "internalNote",
    b.created_at AS "createdAt",
    b.updated_at AS "updatedAt",
    b.confirmed_at AS "confirmedAt",
    b.completed_at AS "completedAt",
    b.cancelled_at AS "cancelledAt",
    d.name AS "doctorName",
    d.specialty,
    c.name AS "clinicName",
    c.city,
    c.area,
    c.address AS "clinicAddress",
    s.slot_date AS "slotDate",
    s.slot_time AS "slotTime"
  FROM bookings b
  JOIN doctors d ON d.id = b.doctor_id
  JOIN clinics c ON c.id = b.clinic_id
  JOIN doctor_slots s ON s.id = b.slot_id
`;

export const RESERVATION_SELECT = `
  SELECT
    r.id,
    r.public_id AS "publicId",
    r.patient_user_id AS "patientUserId",
    r.pharmacy_id AS "pharmacyId",
    r.offer_id AS "offerId",
    r.medicine_id AS "medicineId",
    r.quantity,
    r.patient_name AS "patientName",
    r.phone,
    r.note,
    r.status,
    r.reason,
    r.created_at AS "createdAt",
    r.updated_at AS "updatedAt",
    r.expires_at AS "expiresAt",
    r.completed_at AS "completedAt",
    p.name AS "pharmacyName",
    p.city,
    p.area,
    p.address AS "pharmacyAddress",
    m.name AS "medicineName",
    m.generic,
    m.form,
    m.strength,
    o.price,
    o.quantity AS "pharmacyQuantity"
  FROM reservations r
  JOIN pharmacies p ON p.id = r.pharmacy_id
  JOIN medicines m ON m.id = r.medicine_id
  JOIN pharmacy_offers o ON o.id = r.offer_id
`;

export function getClinicByUserId(db, userId, { lock = false } = {}) {
  const clause = lock && typeof db.prepare !== 'function' ? ' FOR NO KEY UPDATE' : '';
  return mapResult(statement(db, 'SELECT * FROM clinics WHERE user_id = ?' + clause).get(userId), row => row || null);
}

export function getPharmacyByUserId(db, userId, { lock = false } = {}) {
  const clause = lock && typeof db.prepare !== 'function' ? ' FOR NO KEY UPDATE' : '';
  return mapResult(statement(db, 'SELECT * FROM pharmacies WHERE user_id = ?' + clause).get(userId), row => row || null);
}

export function requireVerifiedClinic(db, user, options = {}) {
  return mapResult(getClinicByUserId(db, user.id, options), clinic => {
    if (!clinic) fail(404, 'CLINIC_NOT_FOUND', 'لا يوجد ملف عيادة مرتبط بهذا الحساب');
    if (clinic.status !== 'verified') {
      fail(403, 'PROVIDER_NOT_VERIFIED', 'حساب العيادة بانتظار التحقق أو غير مفعّل', { status: clinic.status });
    }
    return clinic;
  });
}

export function requireVerifiedPharmacy(db, user, options = {}) {
  return mapResult(getPharmacyByUserId(db, user.id, options), pharmacy => {
    if (!pharmacy) fail(404, 'PHARMACY_NOT_FOUND', 'لا يوجد ملف صيدلية مرتبط بهذا الحساب');
    if (pharmacy.status !== 'verified') {
      fail(403, 'PROVIDER_NOT_VERIFIED', 'حساب الصيدلية بانتظار التحقق أو غير مفعّل', { status: pharmacy.status });
    }
    return pharmacy;
  });
}

export function bookingDetail(db, bookingId) {
  return mapResult(statement(db, `${BOOKING_SELECT} WHERE b.id = ?`).get(bookingId), row => row || null);
}

export function reservationDetail(db, reservationId) {
  return mapResult(statement(db, `${RESERVATION_SELECT} WHERE r.id = ?`).get(reservationId), row => row || null);
}

export function bookingForClinic(db, clinicId, bookingId, { lock = false } = {}) {
  const clause = lock && typeof db.prepare !== 'function' ? ' FOR UPDATE OF b' : '';
  return mapResult(statement(db, `${BOOKING_SELECT} WHERE b.clinic_id = ? AND b.id = ?` + clause).get(clinicId, bookingId), row => row || null);
}

export function reservationForPharmacy(db, pharmacyId, reservationId, { lock = false } = {}) {
  const clause = lock && typeof db.prepare !== 'function' ? ' FOR NO KEY UPDATE OF r' : '';
  return mapResult(statement(db, `${RESERVATION_SELECT} WHERE r.pharmacy_id = ? AND r.id = ?` + clause).get(pharmacyId, reservationId), row => row || null);
}

export function clinicDoctor(db, clinicId, doctorId, { lock = false } = {}) {
  const clause = lock && typeof db.prepare !== 'function' ? ' FOR UPDATE' : '';
  return mapResult(statement(db, 'SELECT * FROM doctors WHERE clinic_id = ? AND id = ?' + clause).get(clinicId, doctorId), row => row || null);
}

export function slotById(db, slotId, { lock = false } = {}) {
  const select = `SELECT s.*, d.active AS "doctorActive", d.clinic_id AS "clinicId", c.status AS "clinicStatus", c.user_id AS "providerUserId", u.status AS "providerUserStatus"
     FROM doctor_slots s
     JOIN doctors d ON d.id = s.doctor_id
     JOIN clinics c ON c.id = d.clinic_id JOIN users u ON u.id = c.user_id
     WHERE s.id = ?`;
  if (!lock || typeof db.prepare === 'function') {
    return mapResult(statement(db, select).get(slotId), row => row || null);
  }
  // All booking/clinic writes lock the parent provider before doctor/slot.
  // NO KEY UPDATE allows notification/audit foreign-key checks to proceed.
  return (async () => {
    const scope = await statement(db, select).get(slotId);
    if (!scope) return null;
    const account = await statement(db, 'SELECT id FROM users WHERE id = ? FOR NO KEY UPDATE').get(scope.providerUserId);
    if (!account) return null;
    const clinic = await statement(db, 'SELECT id FROM clinics WHERE id = ? FOR NO KEY UPDATE').get(scope.clinicId);
    if (!clinic) return null;
    const doctor = await statement(db, 'SELECT id FROM doctors WHERE id = ? AND clinic_id = ? FOR NO KEY UPDATE')
      .get(scope.doctor_id, scope.clinicId);
    if (!doctor) return null;
    const slot = await statement(db, 'SELECT id FROM doctor_slots WHERE id = ? AND doctor_id = ? FOR NO KEY UPDATE')
      .get(slotId, scope.doctor_id);
    if (!slot) return null;
    return (await statement(db, select).get(slotId)) || null;
  })();
}

export function releaseSlot(db, slotId) {
  return statement(db,
    "UPDATE doctor_slots SET status = 'open', updated_at = ? WHERE id = ? AND status = 'booked'",
  ).run(nowIso(), slotId);
}

export function bookSlot(db, slotId) {
  const result = statement(db,
    "UPDATE doctor_slots SET status = 'booked', updated_at = ? WHERE id = ? AND status = 'open'",
  ).run(nowIso(), slotId);
  return mapResult(result, row => Number(row.changes) === 1);
}

export function nextPublicId(db, table, prefix, dateIso) {
  if (!['bookings', 'reservations'].includes(table) || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)
      || prefix !== (table === 'bookings' ? 'AF' : 'RS')) {
    throw new Error('Invalid public ID scope');
  }
  const datePart = dateIso.replaceAll('-', '').slice(2);
  const like = `${prefix}-${datePart}-%`;
  // Allocate only within the caller's write transaction. Per-day advisory
  // lock serializes IDs for different patients and different slots/offers.
  const allocate = () => mapResult(statement(db,
    `SELECT MAX(CAST(SUBSTR(public_id, 11) AS INTEGER)) AS highest FROM ${table} WHERE public_id LIKE ?`
  ).get(like), row => makePublicId(prefix, dateIso, Number(row.highest || 0) + 1));
  if (typeof db.prepare === 'function') return allocate();
  return db.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)',
    [table === 'bookings' ? 617244 : 617245, Number(datePart)]).then(allocate);
}

export function offerById(db, offerId, { lock = false } = {}) {
  const select = `SELECT o.*, p.status AS "pharmacyStatus", p.user_id AS "pharmacyUserId", u.status AS "providerUserStatus",
      m.active AS "medicineActive", m.name AS "medicineName"
    FROM pharmacy_offers o JOIN pharmacies p ON p.id = o.pharmacy_id
    JOIN medicines m ON m.id = o.medicine_id JOIN users u ON u.id = p.user_id WHERE o.id = ?`;
  if (!lock || typeof db.prepare === 'function') {
    return mapResult(statement(db, select).get(offerId), row => row || null);
  }
  return (async () => {
    const scope = await statement(db, select).get(offerId);
    if (!scope) return null;
    const account = await statement(db, 'SELECT id FROM users WHERE id = ? FOR NO KEY UPDATE').get(scope.pharmacyUserId);
    if (!account) return null;
    const pharmacy = await statement(db, 'SELECT id FROM pharmacies WHERE id = ? FOR NO KEY UPDATE').get(scope.pharmacy_id);
    if (!pharmacy) return null;
    const medicine = await statement(db, 'SELECT id FROM medicines WHERE id = ? FOR NO KEY UPDATE').get(scope.medicine_id);
    if (!medicine) return null;
    const offer = await statement(db, 'SELECT id FROM pharmacy_offers WHERE id = ? AND pharmacy_id = ? AND medicine_id = ? FOR NO KEY UPDATE')
      .get(offerId, scope.pharmacy_id, scope.medicine_id);
    if (!offer) return null;
    return (await statement(db, select).get(offerId)) || null;
  })();
}

export function stockStatus(quantity) {
  if (quantity <= 0) return 'out_of_stock';
  if (quantity <= 3) return 'low_stock';
  return 'in_stock';
}

export function setOfferStock(db, offerId, quantity) {
  const safeQuantity = Math.max(0, Number(quantity) || 0);
  return statement(db,
    'UPDATE pharmacy_offers SET quantity = ?, status = ?, updated_at = ? WHERE id = ?',
  ).run(safeQuantity, stockStatus(safeQuantity), nowIso(), offerId);
}

export function restoreOfferStock(db, offerId, quantity) {
  const amount = Number(quantity);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Invalid stock restoration quantity');
  // Atomic increment; another reservation cannot overwrite the restored stock.
  return statement(db,
    `UPDATE pharmacy_offers SET quantity = quantity + ?,
       status = CASE WHEN quantity + ? <= 0 THEN 'out_of_stock'
                     WHEN quantity + ? <= 3 THEN 'low_stock' ELSE 'in_stock' END,
       updated_at = ? WHERE id = ?`
  ).run(amount, amount, amount, nowIso(), offerId);
}

export async function doctorSlots(db, doctorId, { from = todayIso(), days = 14, includeBooked = false } = {}) {
  const to = addDaysIso(from, Math.max(1, Math.min(60, days)));
  const statusSql = includeBooked ? '' : "AND s.status = 'open'";
  return catalogStatement(db,
    `SELECT s.id, s.slot_date AS "slotDate", s.slot_time AS "slotTime", s.status
     FROM doctor_slots s
     WHERE s.doctor_id = ?
       AND s.slot_date >= ?
       AND s.slot_date < ?
       ${statusSql}
     ORDER BY s.slot_date, s.slot_time`,
  ).all(doctorId, from, to);
}

export async function offersForMedicine(db, medicineId) {
  return catalogStatement(db,
    `SELECT
       o.id,
       o.medicine_id AS "medicineId",
       o.price,
       o.quantity,
       o.status,
       o.updated_at AS "updatedAt",
       p.id AS "pharmacyId",
       p.name AS "pharmacyName",
       p.city,
       p.area,
       p.address AS "pharmacyAddress",
       m.image AS "medicineImage"
     FROM pharmacy_offers o
     JOIN pharmacies p ON p.id = o.pharmacy_id
     JOIN medicines m ON m.id = o.medicine_id
     WHERE o.medicine_id = ?
       AND p.status = 'verified'
       AND m.active = 1
       AND EXISTS (SELECT 1 FROM users u WHERE u.id = p.user_id AND u.status = 'active')
       AND o.status <> 'out_of_stock'
       AND o.quantity > 0
     ORDER BY o.price ASC, p.name ASC`,
  ).all(medicineId);
}

export async function publicDoctorDetail(db, doctorId) {
  const doctor = await catalogStatement(db,
    `SELECT
       d.id,
       d.name,
       d.specialty,
       d.fee,
       d.experience,
       d.rating,
       d.days,
       d.bio,
       d.image,
       c.id AS "clinicId",
       c.name AS "clinicName",
       c.city,
       c.area,
       c.address AS "clinicAddress",
       c.phone AS "clinicPhone"
     FROM doctors d
     JOIN clinics c ON c.id = d.clinic_id
     WHERE d.id = ? AND d.active = 1 AND c.status = 'verified'
       AND EXISTS (SELECT 1 FROM users u WHERE u.id = c.user_id AND u.status = 'active')`,
  ).get(doctorId);
  if (!doctor) return null;
  return {
    ...doctor,
    slots: await doctorSlots(db, doctor.id, { days: 14 }),
  };
}

export async function publicMedicineDetail(db, medicineId) {
  const medicine = await catalogStatement(db,
    `SELECT id, name, generic, form, strength, company, barcode, image
     FROM medicines
     WHERE id = ? AND active = 1`,
  ).get(medicineId);
  if (!medicine) return null;
  const offers = await offersForMedicine(db, medicine.id);
  const prices = offers.map((offer) => Number(offer.price));
  return {
    ...medicine,
    offers,
    minPrice: prices.length ? Math.min(...prices) : null,
    maxPrice: prices.length ? Math.max(...prices) : null,
    inStock: offers.length > 0,
  };
}

export function expireReservations(db, config) {
  const now = nowIso();
  return atomicWorkflow(db, function* (tx) {
    const lock = typeof tx.prepare === 'function' ? '' : ' FOR UPDATE OF r SKIP LOCKED';
    const rows = yield statement(tx,
      `SELECT r.*, p.user_id AS "pharmacyUserId"
       FROM reservations r JOIN pharmacies p ON p.id = r.pharmacy_id
       WHERE r.status IN ('pending', 'confirmed', 'ready') AND r.expires_at < ?
       ORDER BY r.offer_id, r.id LIMIT 100` + lock
    ).all(now);
    let expired = 0;
    for (const reservation of rows) {
      const changed = yield statement(tx,
        "UPDATE reservations SET status = 'expired', updated_at = ? WHERE id = ? AND status IN ('pending', 'confirmed', 'ready')"
      ).run(now, reservation.id);
      if (Number(changed.changes) !== 1) continue;
      yield restoreOfferStock(tx, reservation.offer_id, reservation.quantity);
      yield notify(tx, reservation.patient_user_id, 'reservation_expired',
        'انتهت مدة طلب الدواء', `انتهت مدة الطلب ${reservation.public_id} قبل الاستلام.`,
        { reservationId: reservation.id });
      yield notify(tx, reservation.pharmacyUserId, 'reservation_expired',
        'انتهت مدة طلب دواء', `انتهت مدة الطلب ${reservation.public_id} وأُعيدت الكمية للمخزون.`,
        { reservationId: reservation.id });
      expired++;
    }
    return expired;
  });
}

export function getMePayload(db, user, session) {
  const providerRow = user.role === 'clinic' ? getClinicByUserId(db, user.id)
    : user.role === 'pharmacy' ? getPharmacyByUserId(db, user.id) : null;
  return mapResult(providerRow, row => {
    const provider = row ? {
      type: user.role,
      id: row.id,
      name: row.name,
      city: row.city,
      area: row.area,
      status: row.status,
      rejectionReason: row.rejection_reason,
      licenseNumber: row.license_number,
    } : null;
    return mapResult(unreadNotificationCount(db, user.id), unreadNotifications => ({
      user: sanitizeUser(user),
      provider,
      session,
      unreadNotifications,
    }));
  });
}

export function parseNotification(row) {
  return {
    ...row,
    data: parseJson(row.data, {}),
  };
}
