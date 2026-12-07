import { catalogStatement } from './catalog-query.js';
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
    b.public_id AS publicId,
    b.patient_user_id AS patientUserId,
    b.clinic_id AS clinicId,
    b.doctor_id AS doctorId,
    b.slot_id AS slotId,
    b.patient_name AS patientName,
    b.phone,
    b.fee,
    b.status,
    b.reason,
    b.internal_note AS internalNote,
    b.created_at AS createdAt,
    b.updated_at AS updatedAt,
    b.confirmed_at AS confirmedAt,
    b.completed_at AS completedAt,
    b.cancelled_at AS cancelledAt,
    d.name AS doctorName,
    d.specialty,
    c.name AS clinicName,
    c.city,
    c.area,
    c.address AS clinicAddress,
    s.slot_date AS slotDate,
    s.slot_time AS slotTime
  FROM bookings b
  JOIN doctors d ON d.id = b.doctor_id
  JOIN clinics c ON c.id = b.clinic_id
  JOIN doctor_slots s ON s.id = b.slot_id
`;

export const RESERVATION_SELECT = `
  SELECT
    r.id,
    r.public_id AS publicId,
    r.patient_user_id AS patientUserId,
    r.pharmacy_id AS pharmacyId,
    r.offer_id AS offerId,
    r.medicine_id AS medicineId,
    r.quantity,
    r.patient_name AS patientName,
    r.phone,
    r.note,
    r.status,
    r.reason,
    r.created_at AS createdAt,
    r.updated_at AS updatedAt,
    r.expires_at AS expiresAt,
    r.completed_at AS completedAt,
    p.name AS pharmacyName,
    p.city,
    p.area,
    p.address AS pharmacyAddress,
    m.name AS medicineName,
    m.generic,
    m.form,
    m.strength,
    o.price,
    o.quantity AS pharmacyQuantity
  FROM reservations r
  JOIN pharmacies p ON p.id = r.pharmacy_id
  JOIN medicines m ON m.id = r.medicine_id
  JOIN pharmacy_offers o ON o.id = r.offer_id
`;

export function getClinicByUserId(db, userId) {
  return db.prepare('SELECT * FROM clinics WHERE user_id = ?').get(userId) || null;
}

export function getPharmacyByUserId(db, userId) {
  return db.prepare('SELECT * FROM pharmacies WHERE user_id = ?').get(userId) || null;
}

export function requireVerifiedClinic(db, user) {
  const clinic = getClinicByUserId(db, user.id);
  if (!clinic) fail(404, 'CLINIC_NOT_FOUND', 'لا يوجد ملف عيادة مرتبط بهذا الحساب');
  if (clinic.status !== 'verified') {
    fail(403, 'PROVIDER_NOT_VERIFIED', 'حساب العيادة بانتظار التحقق أو غير مفعّل', {
      status: clinic.status,
    });
  }
  return clinic;
}

export function requireVerifiedPharmacy(db, user) {
  const pharmacy = getPharmacyByUserId(db, user.id);
  if (!pharmacy) fail(404, 'PHARMACY_NOT_FOUND', 'لا يوجد ملف صيدلية مرتبط بهذا الحساب');
  if (pharmacy.status !== 'verified') {
    fail(403, 'PROVIDER_NOT_VERIFIED', 'حساب الصيدلية بانتظار التحقق أو غير مفعّل', {
      status: pharmacy.status,
    });
  }
  return pharmacy;
}

export function bookingDetail(db, bookingId) {
  return db.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(bookingId) || null;
}

export function reservationDetail(db, reservationId) {
  return db.prepare(`${RESERVATION_SELECT} WHERE r.id = ?`).get(reservationId) || null;
}

export function bookingForClinic(db, clinicId, bookingId) {
  return db.prepare(`${BOOKING_SELECT} WHERE b.clinic_id = ? AND b.id = ?`).get(clinicId, bookingId) || null;
}

export function reservationForPharmacy(db, pharmacyId, reservationId) {
  return db.prepare(`${RESERVATION_SELECT} WHERE r.pharmacy_id = ? AND r.id = ?`).get(pharmacyId, reservationId) || null;
}

export function clinicDoctor(db, clinicId, doctorId) {
  return db.prepare('SELECT * FROM doctors WHERE clinic_id = ? AND id = ?').get(clinicId, doctorId) || null;
}

export function slotById(db, slotId) {
  return db.prepare(
    `SELECT s.*, d.active AS doctorActive, d.clinic_id AS clinicId, c.status AS clinicStatus
     FROM doctor_slots s
     JOIN doctors d ON d.id = s.doctor_id
     JOIN clinics c ON c.id = d.clinic_id
     WHERE s.id = ?`,
  ).get(slotId) || null;
}

export function releaseSlot(db, slotId) {
  db.prepare(
    "UPDATE doctor_slots SET status = 'open', updated_at = ? WHERE id = ? AND status = 'booked'",
  ).run(nowIso(), slotId);
}

export function bookSlot(db, slotId) {
  const result = db.prepare(
    "UPDATE doctor_slots SET status = 'booked', updated_at = ? WHERE id = ? AND status = 'open'",
  ).run(nowIso(), slotId);
  return Number(result.changes) === 1;
}

export function nextPublicId(db, table, prefix, dateIso) {
  if (!['bookings', 'reservations'].includes(table)) {
    throw new Error('nextPublicId: جدول غير مدعوم');
  }
  const datePart = dateIso.replaceAll('-', '').slice(2);
  const like = `${prefix}-${datePart}-%`;
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE public_id LIKE ?`).get(like);
  return makePublicId(prefix, dateIso, Number(row.count || 0) + 1);
}

export function stockStatus(quantity) {
  if (quantity <= 0) return 'out_of_stock';
  if (quantity <= 3) return 'low_stock';
  return 'in_stock';
}

export function setOfferStock(db, offerId, quantity) {
  const safeQuantity = Math.max(0, Number(quantity) || 0);
  db.prepare(
    'UPDATE pharmacy_offers SET quantity = ?, status = ?, updated_at = ? WHERE id = ?',
  ).run(safeQuantity, stockStatus(safeQuantity), nowIso(), offerId);
}

export function restoreOfferStock(db, offerId, quantity) {
  const row = db.prepare('SELECT quantity FROM pharmacy_offers WHERE id = ?').get(offerId);
  if (!row) return;
  setOfferStock(db, offerId, Number(row.quantity || 0) + Number(quantity || 0));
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
     WHERE d.id = ? AND d.active = 1 AND c.status = 'verified'`,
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
  const rows = db.prepare(
    `SELECT r.*, p.user_id AS pharmacyUserId
     FROM reservations r
     JOIN pharmacies p ON p.id = r.pharmacy_id
     WHERE r.status IN ('pending', 'confirmed', 'ready')
       AND r.expires_at < ?`,
  ).all(now);

  if (!rows.length) return 0;

  for (const reservation of rows) {
    db.prepare(
      "UPDATE reservations SET status = 'expired', updated_at = ? WHERE id = ? AND status IN ('pending', 'confirmed', 'ready')",
    ).run(now, reservation.id);
    restoreOfferStock(db, reservation.offer_id, reservation.quantity);
    notify(
      db,
      reservation.patient_user_id,
      'reservation_expired',
      'انتهت مدة طلب الدواء',
      `انتهت مدة الطلب ${reservation.public_id} قبل الاستلام.`,
      { reservationId: reservation.id },
    );
    notify(
      db,
      reservation.pharmacyUserId,
      'reservation_expired',
      'انتهت مدة طلب دواء',
      `انتهت مدة الطلب ${reservation.public_id} وأُعيدت الكمية للمخزون.`,
      { reservationId: reservation.id },
    );
  }
  return rows.length;
}

export function getMePayload(db, user, session) {
  let provider = null;
  if (user.role === 'clinic') {
    const clinic = getClinicByUserId(db, user.id);
    if (clinic) {
      provider = {
        type: 'clinic',
        id: clinic.id,
        name: clinic.name,
        city: clinic.city,
        area: clinic.area,
        status: clinic.status,
        rejectionReason: clinic.rejection_reason,
        licenseNumber: clinic.license_number,
      };
    }
  } else if (user.role === 'pharmacy') {
    const pharmacy = getPharmacyByUserId(db, user.id);
    if (pharmacy) {
      provider = {
        type: 'pharmacy',
        id: pharmacy.id,
        name: pharmacy.name,
        city: pharmacy.city,
        area: pharmacy.area,
        status: pharmacy.status,
        rejectionReason: pharmacy.rejection_reason,
        licenseNumber: pharmacy.license_number,
      };
    }
  }

  return {
    user: sanitizeUser({
      id: user.id,
      phone: user.phone,
      name: user.name,
      role: user.role,
      status: user.status,
      created_at: user.created_at,
      last_login_at: user.last_login_at,
    }),
    provider,
    session,
    unreadNotifications: unreadNotificationCount(db, user.id),
  };
}

export function parseNotification(row) {
  return {
    ...row,
    data: parseJson(row.data, {}),
  };
}
