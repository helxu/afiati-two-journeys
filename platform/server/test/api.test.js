import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http'; // استيراد http
import { getApp } from '../src/app.js';
import { DEMO_ACCOUNTS } from '../src/seed.js';
import { checkRateLimit, resetRateLimits } from '../src/security.js';

let app;
let server;
let base;
const tokens = {};
const registered = {};

function unique(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

async function api(path, { method = 'GET', token, body, headers = {} } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: response.status, body: json, headers: response.headers, text };
}

async function login(phone, password) {
  const result = await api('/api/auth/login', { method: 'POST', body: { phone, password } });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body;
}

async function loginDemo(key) {
  const account = DEMO_ACCOUNTS[key];
  const result = await login(account.phone, account.password);
  tokens[key] = result.token;
  return result;
}

before(async () => {
  app = await getApp({ // لا تغيير هنا
    dbPath: ':memory:',
    config: {
      seedDemo: true,
      demoMode: true,
      autoSlotsDays: 3,
      rateLimitEnabled: false,
      logRequests: false,
      sessionTtlMs: 60 * 60 * 1000,
    },
  });
  // تصحيح إعداد الخادم
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
});

test('منصة عافيتي — تدفق API كامل', { concurrency: false }, async (t) => {
  await t.test('الصحة والبيانات العامة', async () => {
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);

    const meta = await api('/api/public/meta');
    assert.equal(meta.status, 200);
    assert.ok(meta.body.specialties.includes('قلب'));
    assert.ok(meta.body.cities.includes('عدن'));
    assert.ok(meta.body.pharmacyCities.includes('عدن'));

    const doctors = await api('/api/public/doctors?city=عدن');
    assert.equal(doctors.status, 200);
    assert.ok(doctors.body.total >= 1);
    assert.ok(doctors.body.data.every((doctor) => doctor.city === 'عدن'));

    const detail = await api(`/api/public/doctors/${doctors.body.data[0].id}`);
    assert.equal(detail.status, 200);
    assert.ok(Array.isArray(detail.body.data.slots));
    assert.equal(typeof detail.body.data.image, 'string');

    const cityMedicines = await api('/api/public/medicines?city=عدن');
    assert.equal(cityMedicines.status, 200);
    assert.ok(cityMedicines.body.total >= 1);
    assert.ok(cityMedicines.body.data.every((medicine) => medicine.inStock));
    assert.ok(cityMedicines.body.data.every((medicine) => (
      medicine.pharmacies.every((pharmacy) => pharmacy.city === 'عدن')
    )));
  });

  await t.test('عروض الأدوية في القائمة العامة', async () => {
    const all = await api('/api/public/medicines');
    assert.equal(all.status, 200);
    assert.ok(all.body.data.length >= 1);
    assert.ok(all.body.data.some((medicine) => medicine.offers.length > 0));
    for (const medicine of all.body.data) {
      assert.ok(Array.isArray(medicine.offers), `offers must be an array for medicine ${medicine.id}`);
      for (const offer of medicine.offers) {
        assert.equal(typeof offer.id, 'number');
        assert.equal(typeof offer.price, 'number');
        assert.ok(offer.price > 0);
        assert.equal(typeof offer.quantity, 'number');
        assert.ok(offer.quantity >= 0);
        assert.equal(typeof offer.status, 'string');
        assert.ok(offer.status.length > 0);
        assert.equal(typeof offer.pharmacyId, 'number');
        assert.equal(typeof offer.pharmacyName, 'string');
        assert.ok(offer.pharmacyName.length > 0);
        assert.equal(typeof offer.medicineId, 'number');
        assert.equal(typeof offer.medicineImage, 'string');
        assert.equal(typeof offer.city, 'string');
        assert.equal(typeof offer.area, 'string');
      }
    }

    const aden = await api('/api/public/medicines?city=عدن');
    assert.equal(aden.status, 200);
    assert.ok(aden.body.data.length >= 1);
    for (const medicine of aden.body.data) {
      assert.ok(Array.isArray(medicine.offers));
      assert.ok(medicine.offers.every((offer) => offer.city === 'عدن'));
      const prices = medicine.offers.map((offer) => Number(offer.price));
      assert.equal(medicine.minPrice, Math.min(...prices));
    }
  });

  await t.test('تسجيل الدخول والأدوار والحماية', async () => {
    await loginDemo('patient');
    await loginDemo('clinicAden');
    await loginDemo('pharmacyAden');
    await loginDemo('admin');

    const me = await api('/api/auth/me', { token: tokens.patient });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.role, 'patient');
    assert.ok(me.body.user.createdAt);

    const noToken = await api('/api/patient/bookings');
    assert.equal(noToken.status, 401);
    assert.equal(noToken.body.error.code, 'UNAUTHORIZED');

    const wrongRole = await api('/api/admin/stats', { token: tokens.patient });
    assert.equal(wrongRole.status, 403);
    assert.equal(wrongRole.body.error.code, 'FORBIDDEN');

    const wrongPassword = await api('/api/auth/login', {
      method: 'POST',
      body: { phone: DEMO_ACCOUNTS.patient.phone, password: 'Wrong#2026' },
    });
    assert.equal(wrongPassword.status, 401);

    const phone = unique('7339').replace(/\D/g, '').slice(0, 12);
    const registration = await api('/api/auth/register/patient', {
      method: 'POST',
      body: { phone, password: 'NewPatient#2026', name: 'مريض اختبار' },
    });
    assert.equal(registration.status, 201);
    assert.equal(registration.body.user.role, 'patient');
    registered.patient = {
      id: registration.body.user.id,
      phone,
      password: 'NewPatient#2026',
      token: registration.body.token,
    };

    const duplicate = await api('/api/auth/register/patient', {
      method: 'POST',
      body: { phone, password: 'NewPatient#2026', name: 'مريض مكرر' },
    });
    assert.equal(duplicate.status, 409);

    const weak = await api('/api/auth/register/patient', {
      method: 'POST',
      body: { phone: unique('7339').replace(/\D/g, '').slice(0, 12), password: '123', name: 'ضعيف' },
    });
    assert.equal(weak.status, 400);
    assert.equal(weak.body.error.code, 'WEAK_PASSWORD');
  });

  await t.test('تسجيل مزود بانتظار التحقق ثم التحقق الإداري', async () => {
    const clinicPhone = '711900001';
    const clinicRegistration = await api('/api/auth/register/provider', {
      method: 'POST',
      body: {
        role: 'clinic',
        name: 'مدير عيادة الاختبار',
        providerName: 'عيادة الاختبار',
        phone: clinicPhone,
        password: 'ClinicTest#2026',
        city: 'عدن',
        area: 'كريتر',
        address: 'شارع الاختبار',
        licenseNumber: 'CL-TEST-2026',
        description: 'عيادة لاختبار التحقق.',
      },
    });
    assert.equal(clinicRegistration.status, 201, JSON.stringify(clinicRegistration.body));
    assert.equal(clinicRegistration.body.provider.status, 'pending');
    registered.clinic = {
      id: clinicRegistration.body.provider.id,
      token: clinicRegistration.body.token,
      userId: clinicRegistration.body.user.id,
    };

    const blocked = await api('/api/clinic/doctors', {
      method: 'POST',
      token: registered.clinic.token,
      body: { name: 'د. اختبار', specialty: 'باطنة', fee: 4000, experience: 3 },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, 'PROVIDER_NOT_VERIFIED');

    const verify = await api(`/api/admin/providers/clinic/${registered.clinic.id}/verify`, {
      method: 'POST',
      token: tokens.admin,
    });
    assert.equal(verify.status, 200);
    assert.equal(verify.body.data.status, 'verified');

    const profile = await api('/api/clinic/profile', { token: registered.clinic.token });
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.status, 'verified');

    const doctor = await api('/api/clinic/doctors', {
      method: 'POST',
      token: registered.clinic.token,
      body: {
        name: 'د. اختبار التحقق',
        specialty: 'باطنة',
        fee: 4500,
        experience: 5,
        days: 'السبت – الخميس',
        bio: 'طبيب تجريبي بعد التحقق.',
        image: 'https://example.com/doctor.png',
      },
    });
    assert.equal(doctor.status, 201);
    registered.doctor = doctor.body.data;
    assert.equal(doctor.body.data.active, 1);
    assert.equal(doctor.body.data.image, 'https://example.com/doctor.png');

    const search = await api('/api/public/doctors?q=اختبار التحقق');
    assert.equal(search.status, 200);
    assert.ok(search.body.data.some((item) => item.id === registered.doctor.id));

    const audit = await api('/api/admin/audit?action=provider_verify_clinic', { token: tokens.admin });
    assert.equal(audit.status, 200);
    assert.ok(audit.body.data.some((item) => item.entityId === String(registered.clinic.id)));

    const pharmacyPhone = '722900001';
    const pharmacyRegistration = await api('/api/auth/register/provider', {
      method: 'POST',
      body: {
        role: 'pharmacy',
        name: 'مدير صيدلية الاختبار',
        providerName: 'صيدلية الاختبار',
        phone: pharmacyPhone,
        password: 'PharmacyTest#2026',
        city: 'عدن',
        area: 'المنصورة',
        address: 'شارع الاختبار',
        licenseNumber: 'PH-TEST-2026',
        description: 'صيدلية لاختبار الرفض.',
      },
    });
    assert.equal(pharmacyRegistration.status, 201, JSON.stringify(pharmacyRegistration.body));
    registered.pharmacy = {
      id: pharmacyRegistration.body.provider.id,
      token: pharmacyRegistration.body.token,
      userId: pharmacyRegistration.body.user.id,
    };

    const reject = await api(`/api/admin/providers/pharmacy/${registered.pharmacy.id}/reject`, {
      method: 'POST',
      token: tokens.admin,
      body: { reason: 'مستندات ناقصة للاختبار' },
    });
    assert.equal(reject.status, 200);
    assert.equal(reject.body.data.status, 'rejected');

    const pharmacyMe = await api('/api/auth/me', { token: registered.pharmacy.token });
    assert.equal(pharmacyMe.body.provider.status, 'rejected');
    assert.equal(pharmacyMe.body.provider.rejectionReason, 'مستندات ناقصة للاختبار');

    const notifications = await api('/api/notifications', { token: registered.pharmacy.token });
    assert.equal(notifications.status, 200);
    assert.ok(notifications.body.data.some((item) => item.type === 'provider_rejected'));
  });

  await t.test('المزوّد غير الموثق لا يظهر للعامة', async () => {
    const pendingDoctor = await api('/api/public/doctors?q=هدى عادل');
    assert.equal(pendingDoctor.status, 200);
    assert.equal(pendingDoctor.body.total, 0);

    const medicine = await api('/api/public/medicines?q=باراسيتامول');
    assert.equal(medicine.status, 200);
    const detail = await api(`/api/public/medicines/${medicine.body.data[0].id}`);
    assert.equal(detail.status, 200);
    assert.ok(detail.body.data.offers.every((offer) => offer.price >= 800));
    assert.equal(detail.body.data.minPrice, 800);
  });

  await t.test('دورة حجز الطبيب كاملة', async () => {
    const doctors = await api('/api/public/doctors?q=أحمد محمد');
    assert.equal(doctors.status, 200);
    const doctor = doctors.body.data.find((item) => item.name.includes('أحمد محمد'));
    assert.ok(doctor);
    const detail = await api(`/api/public/doctors/${doctor.id}`);
    const slot = detail.body.data.slots[0];
    assert.ok(slot);

    const clientRequestId = unique('booking');
    const created = await api('/api/patient/bookings', {
      method: 'POST',
      token: tokens.patient,
      body: {
        slotId: slot.id,
        patientName: 'أحمد علي',
        phone: DEMO_ACCOUNTS.patient.phone,
        clientRequestId,
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.status, 'pending');
    const bookingId = created.body.data.id;

    const replay = await api('/api/patient/bookings', {
      method: 'POST',
      token: tokens.patient,
      body: {
        slotId: slot.id,
        patientName: 'أحمد علي',
        phone: DEMO_ACCOUNTS.patient.phone,
        clientRequestId,
      },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.data.id, bookingId);

    const patientTwoLogin = await login(DEMO_ACCOUNTS.patientTwo.phone, DEMO_ACCOUNTS.patientTwo.password);
    const doubleBook = await api('/api/patient/bookings', {
      method: 'POST',
      token: patientTwoLogin.token,
      body: { slotId: slot.id, patientName: 'سارة أحمد', phone: DEMO_ACCOUNTS.patientTwo.phone },
    });
    assert.equal(doubleBook.status, 409);
    assert.equal(doubleBook.body.error.code, 'SLOT_UNAVAILABLE');

    const clinicBookings = await api('/api/clinic/bookings?status=pending', { token: tokens.clinicAden });
    assert.equal(clinicBookings.status, 200);
    assert.ok(clinicBookings.body.data.some((item) => item.id === bookingId));

    const confirm = await api(`/api/clinic/bookings/${bookingId}/confirm`, {
      method: 'POST',
      token: tokens.clinicAden,
    });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.body.data.status, 'confirmed');

    const patientView = await api(`/api/patient/bookings/${bookingId}`, { token: tokens.patient });
    assert.equal(patientView.body.data.status, 'confirmed');

    const bookingDetail = await api(`/api/clinic/bookings/${bookingId}`, { token: tokens.clinicAden });
    assert.equal(bookingDetail.status, 200);
    const newSlot = bookingDetail.body.slots.find((candidate) => candidate.id !== bookingDetail.body.data.slotId);
    assert.ok(newSlot);
    const oldSlotId = bookingDetail.body.data.slotId;

    const reschedule = await api(`/api/clinic/bookings/${bookingId}/reschedule`, {
      method: 'POST',
      token: tokens.clinicAden,
      body: { slotId: newSlot.id },
    });
    assert.equal(reschedule.status, 200, JSON.stringify(reschedule.body));
    assert.equal(reschedule.body.data.slotId, newSlot.id);
    assert.equal(reschedule.body.data.status, 'confirmed');

    const doctorAfter = await api(`/api/public/doctors/${doctor.id}`);
    assert.ok(doctorAfter.body.data.slots.some((candidate) => candidate.id === oldSlotId));

    const complete = await api(`/api/clinic/bookings/${bookingId}/complete`, {
      method: 'POST',
      token: tokens.clinicAden,
    });
    assert.equal(complete.status, 200);
    assert.equal(complete.body.data.status, 'completed');

    const cancelCompleted = await api(`/api/patient/bookings/${bookingId}/cancel`, {
      method: 'POST',
      token: tokens.patient,
    });
    assert.equal(cancelCompleted.status, 409);
  });

  await t.test('رفض الحجز وإلغاء المريض يعيدان الموعد', async () => {
    const doctors = await api('/api/public/doctors?q=أحمد محمد');
    const doctor = doctors.body.data.find((item) => item.name.includes('أحمد محمد'));
    const detail = await api(`/api/public/doctors/${doctor.id}`);
    const slots = detail.body.data.slots;
    const first = slots[0];
    const second = slots[1];
    assert.ok(first && second);

    const bookingOne = await api('/api/patient/bookings', {
      method: 'POST',
      token: tokens.patient,
      body: { slotId: first.id, patientName: 'أحمد علي', phone: DEMO_ACCOUNTS.patient.phone },
    });
    assert.equal(bookingOne.status, 201);
    const reject = await api(`/api/clinic/bookings/${bookingOne.body.data.id}/reject`, {
      method: 'POST',
      token: tokens.clinicAden,
      body: { reason: 'ظرف طارئ للاختبار' },
    });
    assert.equal(reject.status, 200);
    assert.equal(reject.body.data.status, 'rejected');
    const afterReject = await api(`/api/public/doctors/${doctor.id}`);
    assert.ok(afterReject.body.data.slots.some((slot) => slot.id === first.id));

    const bookingTwo = await api('/api/patient/bookings', {
      method: 'POST',
      token: tokens.patient,
      body: { slotId: second.id, patientName: 'أحمد علي', phone: DEMO_ACCOUNTS.patient.phone },
    });
    assert.equal(bookingTwo.status, 201);
    const cancel = await api(`/api/patient/bookings/${bookingTwo.body.data.id}/cancel`, {
      method: 'POST',
      token: tokens.patient,
    });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.data.status, 'cancelled');
    const afterCancel = await api(`/api/public/doctors/${doctor.id}`);
    assert.ok(afterCancel.body.data.slots.some((slot) => slot.id === second.id));
  });

  await t.test('دورة طلب الدواء والمخزون', async () => {
    const medicines = await api('/api/public/medicines?q=باراسيتامول');
    const medicineId = medicines.body.data[0].id;
    const before = await api(`/api/public/medicines/${medicineId}`);
    const offer = before.body.data.offers.find((item) => item.pharmacyName === 'صيدلية النور');
    assert.ok(offer);
    const initialQuantity = offer.quantity;

    const clientRequestId = unique('reservation');
    const created = await api('/api/patient/reservations', {
      method: 'POST',
      token: tokens.patient,
      body: {
        offerId: offer.id,
        quantity: 2,
        patientName: 'أحمد علي',
        phone: DEMO_ACCOUNTS.patient.phone,
        note: 'طلب اختبار',
        clientRequestId,
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const reservationId = created.body.data.id;
    assert.equal(created.body.data.status, 'pending');

    const replay = await api('/api/patient/reservations', {
      method: 'POST',
      token: tokens.patient,
      body: {
        offerId: offer.id,
        quantity: 2,
        patientName: 'أحمد علي',
        phone: DEMO_ACCOUNTS.patient.phone,
        note: 'طلب اختبار',
        clientRequestId,
      },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);

    const afterReserve = await api(`/api/public/medicines/${medicineId}`);
    const updatedOffer = afterReserve.body.data.offers.find((item) => item.id === offer.id);
    assert.equal(updatedOffer.quantity, initialQuantity - 2);

    const confirm = await api(`/api/pharmacy/reservations/${reservationId}/confirm`, {
      method: 'POST',
      token: tokens.pharmacyAden,
    });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.body.data.status, 'confirmed');

    const ready = await api(`/api/pharmacy/reservations/${reservationId}/ready`, {
      method: 'POST',
      token: tokens.pharmacyAden,
    });
    assert.equal(ready.status, 200);
    assert.equal(ready.body.data.status, 'ready');

    const complete = await api(`/api/pharmacy/reservations/${reservationId}/complete`, {
      method: 'POST',
      token: tokens.pharmacyAden,
    });
    assert.equal(complete.status, 200);
    assert.equal(complete.body.data.status, 'completed');

    const afterComplete = await api(`/api/public/medicines/${medicineId}`);
    const completedOffer = afterComplete.body.data.offers.find((item) => item.id === offer.id);
    assert.equal(completedOffer.quantity, initialQuantity - 2);

    const secondReservation = await api('/api/patient/reservations', {
      method: 'POST',
      token: tokens.patient,
      body: {
        offerId: offer.id,
        quantity: 1,
        patientName: 'أحمد علي',
        phone: DEMO_ACCOUNTS.patient.phone,
      },
    });
    assert.equal(secondReservation.status, 201);
    const beforeReject = await api(`/api/public/medicines/${medicineId}`);
    assert.equal(
      beforeReject.body.data.offers.find((item) => item.id === offer.id).quantity,
      initialQuantity - 3,
    );
    const reject = await api(`/api/pharmacy/reservations/${secondReservation.body.data.id}/reject`, {
      method: 'POST',
      token: tokens.pharmacyAden,
      body: { reason: 'غير متوفر فعلياً' },
    });
    assert.equal(reject.status, 200);
    assert.equal(reject.body.data.status, 'rejected');
    const afterReject = await api(`/api/public/medicines/${medicineId}`);
    assert.equal(
      afterReject.body.data.offers.find((item) => item.id === offer.id).quantity,
      initialQuantity - 2,
    );
  });

  await t.test('الإشعارات والقراءة', async () => {
    const notifications = await api('/api/notifications', { token: tokens.patient });
    assert.equal(notifications.status, 200);
    assert.ok(notifications.body.unread > 0);
    const first = notifications.body.data[0];
    assert.ok(first);
    const read = await api(`/api/notifications/${first.id}/read`, {
      method: 'POST',
      token: tokens.patient,
    });
    assert.equal(read.status, 200);
    const readAll = await api('/api/notifications/read-all', {
      method: 'POST',
      token: tokens.patient,
    });
    assert.equal(readAll.status, 200);
    assert.equal(readAll.body.unread, 0);
    const unread = await api('/api/notifications/unread-count', { token: tokens.patient });
    assert.equal(unread.body.unread, 0);
  });

  await t.test('لوحة الإدارة والتدقيق والأدوية', async () => {
    const stats = await api('/api/admin/stats', { token: tokens.admin });
    assert.equal(stats.status, 200);
    assert.ok(stats.body.data.users.total >= 12);
    assert.ok(stats.body.data.bookings.total >= 1);

    const providers = await api('/api/admin/providers?status=verified', { token: tokens.admin });
    assert.equal(providers.status, 200);
    assert.ok(providers.body.data.some((item) => item.id === registered.clinic.id));

    const users = await api('/api/admin/users?role=patient', { token: tokens.admin });
    assert.equal(users.status, 200);
    assert.ok(users.body.data.some((item) => item.id === registered.patient.id));

    const bookings = await api('/api/admin/bookings', { token: tokens.admin });
    assert.equal(bookings.status, 200);
    const reservations = await api('/api/admin/reservations', { token: tokens.admin });
    assert.equal(reservations.status, 200);

    const audit = await api('/api/admin/audit?limit=20', { token: tokens.admin });
    assert.equal(audit.status, 200);
    assert.ok(audit.body.data.length > 0);
    assert.ok(audit.body.data.some((item) => item.action === 'booking_confirm'));

    const medicines = await api('/api/admin/medicines', { token: tokens.admin });
    assert.equal(medicines.status, 200);
    const barcode = `99${Date.now()}`;
    const createdMedicine = await api('/api/admin/medicines', {
      method: 'POST',
      token: tokens.admin,
      body: {
        name: 'دواء اختبار',
        generic: 'Testmedicine',
        form: 'أقراص',
        strength: '10 مج',
        company: 'شركة اختبار',
        barcode,
        image: 'https://example.com/medicine.png',
      },
    });
    assert.equal(createdMedicine.status, 201);
    assert.equal(createdMedicine.body.data.image, 'https://example.com/medicine.png');
    const duplicateBarcode = await api('/api/admin/medicines', {
      method: 'POST',
      token: tokens.admin,
      body: {
        name: 'دواء مكرر',
        generic: 'Testmedicine',
        form: 'أقراص',
        strength: '10 مج',
        company: 'شركة اختبار',
        barcode,
      },
    });
    assert.equal(duplicateBarcode.status, 409);

    const updatedMedicine = await api(`/api/admin/medicines/${createdMedicine.body.data.id}`, {
      method: 'PATCH',
      token: tokens.admin,
      body: { active: false, image: 'https://example.com/medicine-updated.png' },
    });
    assert.equal(updatedMedicine.status, 200);
    assert.equal(updatedMedicine.body.data.active, 0);
    assert.equal(updatedMedicine.body.data.image, 'https://example.com/medicine-updated.png');
  });

  await t.test('إيقاف المستخدمين والمنشآت', async () => {
    const suspend = await api(`/api/admin/users/${registered.patient.id}/suspend`, {
      method: 'POST',
      token: tokens.admin,
      body: { reason: 'اختبار الإيقاف' },
    });
    assert.equal(suspend.status, 200);

    const blocked = await api('/api/patient/bookings', { token: registered.patient.token });
    assert.equal(blocked.status, 401);

    const reactivate = await api(`/api/admin/users/${registered.patient.id}/reactivate`, {
      method: 'POST',
      token: tokens.admin,
    });
    assert.equal(reactivate.status, 200);

    const relogin = await login(registered.patient.phone, registered.patient.password);
    assert.equal(relogin.user.status, 'active');

    const suspendProvider = await api(`/api/admin/providers/clinic/${registered.clinic.id}/suspend`, {
      method: 'POST',
      token: tokens.admin,
      body: { reason: 'اختبار إيقاف المنشأة' },
    });
    assert.equal(suspendProvider.status, 200);

    const hidden = await api('/api/public/doctors?q=اختبار التحقق');
    assert.equal(hidden.status, 200);
    assert.equal(hidden.body.total, 0);

    const restore = await api(`/api/admin/providers/clinic/${registered.clinic.id}/restore`, {
      method: 'POST',
      token: tokens.admin,
    });
    assert.equal(restore.status, 200);
    const visible = await api('/api/public/doctors?q=اختبار التحقق');
    assert.ok(visible.body.total >= 1);
  });

  await t.test('كلمة المرور والجلسات', async () => {
    const phone = unique('7338').replace(/\D/g, '').slice(0, 12);
    const registration = await api('/api/auth/register/patient', {
      method: 'POST',
      body: { phone, password: 'FirstPass#2026', name: 'مستخدم كلمة المرور' },
    });
    assert.equal(registration.status, 201);
    const token = registration.body.token;

    const change = await api('/api/auth/change-password', {
      method: 'POST',
      token,
      body: { currentPassword: 'FirstPass#2026', newPassword: 'SecondPass#2026' },
    });
    assert.equal(change.status, 200);

    const oldLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { phone, password: 'FirstPass#2026' },
    });
    assert.equal(oldLogin.status, 401);
    const newLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { phone, password: 'SecondPass#2026' },
    });
    assert.equal(newLogin.status, 200);

    const logout = await api('/api/auth/logout', { method: 'POST', token: newLogin.body.token });
    assert.equal(logout.status, 200);
    const revoked = await api('/api/auth/me', { token: newLogin.body.token });
    assert.equal(revoked.status, 401);
  });

  await t.test('الرؤوس الأمنية ومحدد المعدل', async () => {
    const home = await api('/');
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-security-policy') || '', /default-src 'self'/);
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');

    const traversal = await api('/..%2f..%2fetc%2fpasswd');
    assert.ok([400, 404].includes(traversal.status));

    resetRateLimits();
    assert.equal(checkRateLimit('unit-test', 2, 1000).allowed, true);
    assert.equal(checkRateLimit('unit-test', 2, 1000).allowed, true);
    assert.equal(checkRateLimit('unit-test', 2, 1000).allowed, false);
  });
});
