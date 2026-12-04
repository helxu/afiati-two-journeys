import { withTransaction } from './db.js';
import { hashPassword } from './security.js';
import {
  addDaysIso,
  makePublicId,
  nowIso,
  todayIso,
} from './util.js';

export const DEMO_ACCOUNTS = {
  admin: {
    phone: '700000000',
    password: 'Admin#2026',
    name: 'مدير المنصة',
    role: 'admin',
  },
  patient: {
    phone: '733333333',
    password: 'Patient#2026',
    name: 'أحمد علي',
    role: 'patient',
  },
  patientTwo: {
    phone: '733333334',
    password: 'Patient#2026',
    name: 'سارة أحمد',
    role: 'patient',
  },
  clinicAden: {
    phone: '711111111',
    password: 'Clinic#2026',
    name: 'عيادة النور',
    role: 'clinic',
  },
  clinicSanaa: {
    phone: '711111112',
    password: 'Clinic#2026',
    name: 'عيادة السلام',
    role: 'clinic',
  },
  clinicTaiz: {
    phone: '711111113',
    password: 'Clinic#2026',
    name: 'عيادة الشفاء',
    role: 'clinic',
  },
  clinicPending: {
    phone: '711111114',
    password: 'Clinic#2026',
    name: 'عيادة الأمل',
    role: 'clinic',
  },
  pharmacyAden: {
    phone: '722222221',
    password: 'Pharmacy#2026',
    name: 'صيدلية النور',
    role: 'pharmacy',
  },
  pharmacyAdenTwo: {
    phone: '722222222',
    password: 'Pharmacy#2026',
    name: 'صيدلية الشفاء',
    role: 'pharmacy',
  },
  pharmacySanaa: {
    phone: '722222223',
    password: 'Pharmacy#2026',
    name: 'صيدلية الحياة',
    role: 'pharmacy',
  },
  pharmacyTaiz: {
    phone: '722222224',
    password: 'Pharmacy#2026',
    name: 'صيدلية الأمل',
    role: 'pharmacy',
  },
  pharmacyPending: {
    phone: '722222225',
    password: 'Pharmacy#2026',
    name: 'صيدلية الرحمة',
    role: 'pharmacy',
  },
};

const DEMO_TIMES = ['09:00', '10:30', '12:00', '16:00'];

function insertUser(db, account) {
  const { hash, salt } = hashPassword(account.password);
  const at = nowIso();
  const result = db.prepare(
    `INSERT INTO users
      (phone, name, password_hash, password_salt, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
  ).run(account.phone, account.name, hash, salt, account.role, at, at);
  return Number(result.lastInsertRowid);
}

function insertClinic(db, { userId, name, city, area, address, phone, licenseNumber, description, status, verifiedBy = null }) {
  const at = nowIso();
  const result = db.prepare(
    `INSERT INTO clinics
      (user_id, name, city, area, address, phone, license_number, description, status, verified_at, verified_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    userId,
    name,
    city,
    area,
    address,
    phone,
    licenseNumber,
    description,
    status,
    status === 'verified' ? at : null,
    status === 'verified' ? verifiedBy : null,
    at,
    at,
  );
  return Number(result.lastInsertRowid);
}

function insertPharmacy(db, { userId, name, city, area, address, phone, licenseNumber, description, status, verifiedBy = null }) {
  const at = nowIso();
  const result = db.prepare(
    `INSERT INTO pharmacies
      (user_id, name, city, area, address, phone, license_number, description, status, verified_at, verified_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    userId,
    name,
    city,
    area,
    address,
    phone,
    licenseNumber,
    description,
    status,
    status === 'verified' ? at : null,
    status === 'verified' ? verifiedBy : null,
    at,
    at,
  );
  return Number(result.lastInsertRowid);
}

function insertDoctor(db, { clinicId, name, specialty, fee, experience, rating, days, bio }) {
  const at = nowIso();
  const result = db.prepare(
    `INSERT INTO doctors
      (clinic_id, name, specialty, fee, experience, rating, days, bio, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(clinicId, name, specialty, fee, experience, rating, days, bio, at, at);
  return Number(result.lastInsertRowid);
}

function insertMedicine(db, { name, generic, form, strength, company, barcode = null }) {
  const at = nowIso();
  const result = db.prepare(
    `INSERT INTO medicines
      (name, generic, form, strength, company, barcode, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(name, generic, form, strength, company, barcode, at, at);
  return Number(result.lastInsertRowid);
}

function insertOffer(db, { pharmacyId, medicineId, price, quantity }) {
  const at = nowIso();
  const status = quantity === 0 ? 'out_of_stock' : quantity <= 3 ? 'low_stock' : 'in_stock';
  const result = db.prepare(
    `INSERT INTO pharmacy_offers
      (pharmacy_id, medicine_id, price, quantity, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(pharmacyId, medicineId, price, quantity, status, at, at);
  return Number(result.lastInsertRowid);
}

function upsertSlot(db, doctorId, date, time, status = 'open') {
  const at = nowIso();
  const result = db.prepare(
    `INSERT OR IGNORE INTO doctor_slots
      (doctor_id, slot_date, slot_time, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(doctorId, date, time, status, at, at);
  if (Number(result.changes) > 0) return Number(result.lastInsertRowid);
  const row = db.prepare(
    'SELECT id FROM doctor_slots WHERE doctor_id = ? AND slot_date = ? AND slot_time = ?',
  ).get(doctorId, date, time);
  return row ? Number(row.id) : null;
}

export function ensureUpcomingSlots(db, config) {
  if (!config.autoSlotsDays) return 0;

  const today = todayIso(config.timezone);
  const doctors = db.prepare(
    `SELECT d.id
     FROM doctors d
     JOIN clinics c ON c.id = d.clinic_id
     WHERE d.active = 1 AND c.status = 'verified'`,
  ).all();

  let created = 0;
  for (const doctor of doctors) {
    for (let day = 0; day < config.autoSlotsDays; day += 1) {
      const date = addDaysIso(today, day);
      for (const time of DEMO_TIMES) {
        const at = nowIso();
        const result = db.prepare(
          `INSERT OR IGNORE INTO doctor_slots
            (doctor_id, slot_date, slot_time, status, created_at, updated_at)
           VALUES (?, ?, ?, 'open', ?, ?)`,
        ).run(doctor.id, date, time, at, at);
        created += Number(result.changes);
      }
    }
  }
  return created;
}

function seedDemoData(db, config) {
  const adminId = insertUser(db, DEMO_ACCOUNTS.admin);
  const patientId = insertUser(db, DEMO_ACCOUNTS.patient);
  const patientTwoId = insertUser(db, DEMO_ACCOUNTS.patientTwo);

  const clinicAdenUserId = insertUser(db, DEMO_ACCOUNTS.clinicAden);
  const clinicSanaaUserId = insertUser(db, DEMO_ACCOUNTS.clinicSanaa);
  const clinicTaizUserId = insertUser(db, DEMO_ACCOUNTS.clinicTaiz);
  const clinicPendingUserId = insertUser(db, DEMO_ACCOUNTS.clinicPending);

  const clinicAden = insertClinic(db, {
    userId: clinicAdenUserId,
    name: 'عيادة النور',
    city: 'عدن',
    area: 'المنصورة',
    address: 'شارع الرئيسي، المنصورة',
    phone: '711111111',
    licenseNumber: 'CL-AD-001',
    description: 'عيادة متعددة التخصصات للعرض التجريبي.',
    status: 'verified',
    verifiedBy: adminId,
  });
  const clinicSanaa = insertClinic(db, {
    userId: clinicSanaaUserId,
    name: 'عيادة السلام',
    city: 'صنعاء',
    area: 'حدة',
    address: 'شارع حدة، أمام المركز التجاري',
    phone: '711111112',
    licenseNumber: 'CL-SA-001',
    description: 'عيادة أطفال وقلب للعرض التجريبي.',
    status: 'verified',
    verifiedBy: adminId,
  });
  const clinicTaiz = insertClinic(db, {
    userId: clinicTaizUserId,
    name: 'عيادة الشفاء',
    city: 'تعز',
    area: 'الحوبان',
    address: 'شارع الحوبان',
    phone: '711111113',
    licenseNumber: 'CL-TA-001',
    description: 'عيادة جلدية وعظام للعرض التجريبي.',
    status: 'verified',
    verifiedBy: adminId,
  });
  const clinicPending = insertClinic(db, {
    userId: clinicPendingUserId,
    name: 'عيادة الأمل',
    city: 'صنعاء',
    area: 'السبعين',
    address: 'شارع السبعين',
    phone: '711111114',
    licenseNumber: 'CL-SA-002',
    description: 'طلب انضمام تجريبي بانتظار مراجعة الإدارة.',
    status: 'pending',
  });

  const doctors = {
    d1: insertDoctor(db, {
      clinicId: clinicAden,
      name: 'د. أحمد محمد',
      specialty: 'قلب',
      fee: 5000,
      experience: 12,
      rating: 4.8,
      days: 'السبت – الأربعاء',
      bio: 'أمراض القلب والضغط ومتابعة الحالات المزمنة.',
    }),
    d2: insertDoctor(db, {
      clinicId: clinicAden,
      name: 'د. سارة علي',
      specialty: 'عظام',
      fee: 6000,
      experience: 8,
      rating: 4.6,
      days: 'الأحد – الخميس',
      bio: 'آلام المفاصل والعمود الفقري وإصابات الرياضة.',
    }),
    d5: insertDoctor(db, {
      clinicId: clinicAden,
      name: 'د. يوسف عبدالله',
      specialty: 'باطنة',
      fee: 5000,
      experience: 14,
      rating: 4.9,
      days: 'السبت – الخميس',
      bio: 'الفحص العام ومتابعة السكري وضغط الدم.',
    }),
    d8: insertDoctor(db, {
      clinicId: clinicAden,
      name: 'د. ليلى قاسم',
      specialty: 'أطفال',
      fee: 4000,
      experience: 6,
      rating: 4.6,
      days: 'الأحد – الخميس',
      bio: 'حديثو الولادة والأطفال ومتابعة التغذية.',
    }),
    d3: insertDoctor(db, {
      clinicId: clinicSanaa,
      name: 'د. خالد صالح',
      specialty: 'أطفال',
      fee: 4500,
      experience: 10,
      rating: 4.7,
      days: 'السبت – الخميس',
      bio: 'صحة الأطفال ومتابعة النمو والتطعيمات.',
    }),
    d6: insertDoctor(db, {
      clinicId: clinicSanaa,
      name: 'د. نورة سالم',
      specialty: 'قلب',
      fee: 7000,
      experience: 9,
      rating: 4.7,
      days: 'الأحد – الخميس',
      bio: 'تخطيط القلب ومتابعة أمراض القلب عند البالغين.',
    }),
    d4: insertDoctor(db, {
      clinicId: clinicTaiz,
      name: 'د. مريم حسن',
      specialty: 'جلدية',
      fee: 5500,
      experience: 7,
      rating: 4.5,
      days: 'الأحد – الأربعاء',
      bio: 'الأمراض الجلدية والحساسية والعناية بالبشرة.',
    }),
    d7: insertDoctor(db, {
      clinicId: clinicTaiz,
      name: 'د. عمر ناصر',
      specialty: 'عظام',
      fee: 5500,
      experience: 11,
      rating: 4.4,
      days: 'السبت – الأربعاء',
      bio: 'الكسور والتمزقات ومشاكل العظام الشائعة.',
    }),
    d9: insertDoctor(db, {
      clinicId: clinicPending,
      name: 'د. هدى عادل',
      specialty: 'باطنة',
      fee: 4000,
      experience: 5,
      rating: 4.3,
      days: 'السبت – الخميس',
      bio: 'طبيب في عيادة بانتظار التحقق.',
    }),
  };

  const medicineRows = [
    ['m1', 'باراسيتامول 500 مج', 'Paracetamol', 'أقراص', '500 مج', 'شركة دواء تجريبية', '100000000001'],
    ['m2', 'أموكسيسيلين 500 مج', 'Amoxicillin', 'كبسولات', '500 مج', 'شركة دواء تجريبية', '100000000002'],
    ['m3', 'أوميبرازول 20 مج', 'Omeprazole', 'كبسولات', '20 مج', 'شركة دواء تجريبية', '100000000003'],
    ['m4', 'أملوديبين 5 مج', 'Amlodipine', 'أقراص', '5 مج', 'شركة دواء تجريبية', '100000000004'],
    ['m5', 'ميتفورمين 500 مج', 'Metformin', 'أقراص', '500 مج', 'شركة دواء تجريبية', '100000000005'],
    ['m6', 'لوراتادين 10 مج', 'Loratadine', 'أقراص', '10 مج', 'شركة دواء تجريبية', '100000000006'],
    ['m7', 'سيتيريزين 10 مج', 'Cetirizine', 'أقراص', '10 مج', 'شركة دواء تجريبية', '100000000007'],
    ['m8', 'إيبوبروفين 400 مج', 'Ibuprofen', 'أقراص', '400 مج', 'شركة دواء تجريبية', '100000000008'],
    ['m9', 'سالبيوتامول بخاخ', 'Salbutamol', 'بخاخ', '100 مكغ', 'شركة دواء تجريبية', '100000000009'],
    ['m10', 'فيتامين د 50000', 'Cholecalciferol', 'كبسولات', '50000 وحدة', 'شركة دواء تجريبية', '100000000010'],
    ['m11', 'حديد 65 مج', 'Ferrous sulfate', 'أقراص', '65 مج', 'شركة دواء تجريبية', '100000000011'],
    ['m12', 'أموكسيكلاف 625 مج', 'Amoxicillin/Clavulanate', 'أقراص', '625 مج', 'شركة دواء تجريبية', '100000000012'],
  ];

  const medicines = {};
  for (const [key, name, generic, form, strength, company, barcode] of medicineRows) {
    medicines[key] = insertMedicine(db, { name, generic, form, strength, company, barcode });
  }

  const pharmacyAdenUserId = insertUser(db, DEMO_ACCOUNTS.pharmacyAden);
  const pharmacyAdenTwoUserId = insertUser(db, DEMO_ACCOUNTS.pharmacyAdenTwo);
  const pharmacySanaaUserId = insertUser(db, DEMO_ACCOUNTS.pharmacySanaa);
  const pharmacyTaizUserId = insertUser(db, DEMO_ACCOUNTS.pharmacyTaiz);
  const pharmacyPendingUserId = insertUser(db, DEMO_ACCOUNTS.pharmacyPending);

  const pharmacyAden = insertPharmacy(db, {
    userId: pharmacyAdenUserId,
    name: 'صيدلية النور',
    city: 'عدن',
    area: 'المنصورة',
    address: 'شارع المنصورة',
    phone: '722222221',
    licenseNumber: 'PH-AD-001',
    description: 'صيدلية تجريبية في عدن.',
    status: 'verified',
    verifiedBy: adminId,
  });
  const pharmacyAdenTwo = insertPharmacy(db, {
    userId: pharmacyAdenTwoUserId,
    name: 'صيدلية الشفاء',
    city: 'عدن',
    area: 'خور مكسر',
    address: 'شارع خور مكسر',
    phone: '722222222',
    licenseNumber: 'PH-AD-002',
    description: 'صيدلية تجريبية في عدن.',
    status: 'verified',
    verifiedBy: adminId,
  });
  const pharmacySanaa = insertPharmacy(db, {
    userId: pharmacySanaaUserId,
    name: 'صيدلية الحياة',
    city: 'صنعاء',
    area: 'حدة',
    address: 'شارع حدة',
    phone: '722222223',
    licenseNumber: 'PH-SA-001',
    description: 'صيدلية تجريبية في صنعاء.',
    status: 'verified',
    verifiedBy: adminId,
  });
  const pharmacyTaiz = insertPharmacy(db, {
    userId: pharmacyTaizUserId,
    name: 'صيدلية الأمل',
    city: 'تعز',
    area: 'الحوبان',
    address: 'شارع الحوبان',
    phone: '722222224',
    licenseNumber: 'PH-TA-001',
    description: 'صيدلية تجريبية في تعز.',
    status: 'verified',
    verifiedBy: adminId,
  });
  const pharmacyPending = insertPharmacy(db, {
    userId: pharmacyPendingUserId,
    name: 'صيدلية الرحمة',
    city: 'صنعاء',
    area: 'السبعين',
    address: 'شارع السبعين',
    phone: '722222225',
    licenseNumber: 'PH-SA-002',
    description: 'طلب انضمام تجريبي بانتظار مراجعة الإدارة.',
    status: 'pending',
  });

  const offers = {
    pharmacyAden: [
      ['m1', 800, 20],
      ['m2', 1500, 10],
      ['m5', 900, 15],
      ['m6', 720, 8],
      ['m8', 850, 12],
      ['m10', 1100, 9],
      ['m12', 2500, 6],
    ],
    pharmacyAdenTwo: [
      ['m1', 850, 30],
      ['m2', 1550, 5],
      ['m3', 1250, 10],
      ['m4', 1800, 4],
      ['m8', 880, 7],
      ['m10', 1150, 3],
      ['m12', 2550, 2],
    ],
    pharmacySanaa: [
      ['m1', 900, 0],
      ['m3', 1200, 5],
      ['m5', 950, 5],
      ['m7', 650, 10],
      ['m9', 2200, 2],
      ['m11', 980, 6],
    ],
    pharmacyTaiz: [
      ['m2', 1600, 12],
      ['m4', 1750, 8],
      ['m5', 920, 6],
      ['m7', 680, 14],
      ['m9', 2300, 3],
      ['m11', 950, 4],
    ],
    pharmacyPending: [
      ['m1', 700, 100],
    ],
  };

  const offerIds = {};
  for (const [pharmacyKey, rows] of Object.entries(offers)) {
    const pharmacyId = {
      pharmacyAden,
      pharmacyAdenTwo,
      pharmacySanaa,
      pharmacyTaiz,
      pharmacyPending,
    }[pharmacyKey];
    for (const [medicineKey, price, quantity] of rows) {
      const id = insertOffer(db, {
        pharmacyId,
        medicineId: medicines[medicineKey],
        price,
        quantity,
      });
      if (pharmacyKey === 'pharmacyAden' && medicineKey === 'm1') {
        offerIds.paracetamol = id;
      }
    }
  }

  const today = todayIso(config.timezone);
  const tomorrow = addDaysIso(today, 1);
  for (const doctorId of Object.values(doctors)) {
    for (let day = 0; day < config.autoSlotsDays; day += 1) {
      const date = addDaysIso(today, day);
      for (const time of DEMO_TIMES) {
        upsertSlot(db, doctorId, date, time);
      }
    }
  }

  const demoSlotId = upsertSlot(db, doctors.d1, tomorrow, '10:30');
  db.prepare("UPDATE doctor_slots SET status = 'booked', updated_at = ? WHERE id = ?")
    .run(nowIso(), demoSlotId);
  const bookingAt = nowIso();
  const bookingPublicId = makePublicId('AF', tomorrow, 1);
  db.prepare(
    `INSERT INTO bookings
      (public_id, patient_user_id, clinic_id, doctor_id, slot_id, patient_name, phone, fee, status,
       created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
  ).run(
    bookingPublicId,
    patientId,
    clinicAden,
    doctors.d1,
    demoSlotId,
    DEMO_ACCOUNTS.patient.name,
    DEMO_ACCOUNTS.patient.phone,
    5000,
    bookingAt,
    bookingAt,
  );

  const offer = db.prepare('SELECT * FROM pharmacy_offers WHERE id = ?').get(offerIds.paracetamol);
  if (offer && offer.quantity > 0) {
    db.prepare('UPDATE pharmacy_offers SET quantity = quantity - 1, updated_at = ? WHERE id = ?')
      .run(nowIso(), offer.id);
    const reservationAt = nowIso();
    db.prepare(
      `INSERT INTO reservations
        (public_id, patient_user_id, pharmacy_id, offer_id, medicine_id, quantity, patient_name, phone,
         note, status, created_at, updated_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 'pending', ?, ?, ?)`,
    ).run(
      makePublicId('RS', today, 1),
      patientId,
      pharmacyAden,
      offer.id,
      medicines.m1,
      DEMO_ACCOUNTS.patient.name,
      DEMO_ACCOUNTS.patient.phone,
      'طلب عرض تجريبي',
      reservationAt,
      reservationAt,
      new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    );
  }

  return {
    adminId,
    patientId,
    patientTwoId,
    clinicAden,
    clinicSanaa,
    clinicTaiz,
    clinicPending,
    pharmacyAden,
    pharmacyAdenTwo,
    pharmacySanaa,
    pharmacyTaiz,
    pharmacyPending,
  };
}

export function seedDemo(db, config) {
  const count = Number(db.prepare('SELECT COUNT(*) AS count FROM users').get().count || 0);
  if (count > 0) {
    ensureUpcomingSlots(db, config);
    return { seeded: false };
  }

  const ids = withTransaction(db, () => seedDemoData(db, config));
  ensureUpcomingSlots(db, config);
  return { seeded: true, ids };
}
