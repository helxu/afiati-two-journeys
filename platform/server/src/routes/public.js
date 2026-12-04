import {
  assert,
  intValue,
  normalizeArabic,
  parsePagination,
} from '../util.js';
import {
  doctorSlots,
  offersForMedicine,
  publicDoctorDetail,
  publicMedicineDetail,
} from '../domain.js';

function doctorList(db, { q, specialty, city }) {
  const rows = db.prepare(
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
       c.id AS clinicId,
       c.name AS clinicName,
       c.city,
       c.area,
       c.address AS clinicAddress
     FROM doctors d
     JOIN clinics c ON c.id = d.clinic_id
     WHERE d.active = 1 AND c.status = 'verified'
     ORDER BY d.rating DESC, d.name ASC`,
  ).all();

  const query = normalizeArabic(q);
  const specialtyValue = String(specialty || 'الكل');
  const cityValue = String(city || 'الكل');

  return rows.filter((doctor) => {
    const matchesQuery = !query || [
      doctor.name,
      doctor.specialty,
      doctor.city,
      doctor.area,
      doctor.bio,
      doctor.clinicName,
    ].some((value) => normalizeArabic(value).includes(query));
    const matchesSpecialty = specialtyValue === 'الكل' || specialtyValue === '' || doctor.specialty === specialtyValue;
    const matchesCity = cityValue === 'الكل' || cityValue === '' || doctor.city === cityValue;
    return matchesQuery && matchesSpecialty && matchesCity;
  });
}

export const publicRoutes = [
  {
    method: 'GET',
    path: '/api/public/meta',
    handler({ db, send }) {
      const specialties = db.prepare(
        `SELECT DISTINCT d.specialty
         FROM doctors d JOIN clinics c ON c.id = d.clinic_id
         WHERE d.active = 1 AND c.status = 'verified'
         ORDER BY d.specialty`,
      ).all().map((row) => row.specialty);
      const cities = db.prepare(
        `SELECT DISTINCT c.city
         FROM doctors d JOIN clinics c ON c.id = d.clinic_id
         WHERE d.active = 1 AND c.status = 'verified'
         ORDER BY c.city`,
      ).all().map((row) => row.city);
      const pharmacyCities = db.prepare(
        `SELECT DISTINCT p.city
         FROM pharmacy_offers o JOIN pharmacies p ON p.id = o.pharmacy_id
         WHERE p.status = 'verified' AND o.status <> 'out_of_stock' AND o.quantity > 0
         ORDER BY p.city`,
      ).all().map((row) => row.city);
      return send(200, {
        specialties,
        cities,
        pharmacyCities,
        demo: true,
        notice: 'كل البيانات تجريبية للعرض فقط.',
      });
    },
  },
  {
    method: 'GET',
    path: '/api/public/doctors',
    handler({ db, url, send }) {
      const q = url.searchParams.get('q') || '';
      const specialty = url.searchParams.get('specialty') || 'الكل';
      const city = url.searchParams.get('city') || 'الكل';
      const { limit, offset } = parsePagination(url, { defaultLimit: 50, maxLimit: 100 });
      const all = doctorList(db, { q, specialty, city });
      const page = all.slice(offset, offset + limit).map((doctor) => {
        const slots = doctorSlots(db, doctor.id, { days: 14 });
        return {
          ...doctor,
          nextSlot: slots[0] || null,
          openSlotCount: slots.length,
        };
      });
      return send(200, {
        data: page,
        total: all.length,
        limit,
        offset,
        filters: { q, specialty, city },
      });
    },
  },
  {
    method: 'GET',
    path: '/api/public/doctors/:id',
    handler({ db, params, send }) {
      const id = intValue(params.id, 'id', { min: 1 });
      const doctor = publicDoctorDetail(db, id);
      assert(doctor, 404, 'NOT_FOUND', 'الطبيب غير موجود أو غير متاح');
      return send(200, { data: doctor });
    },
  },
  {
    method: 'GET',
    path: '/api/public/medicines',
    handler({ db, url, send }) {
      const q = url.searchParams.get('q') || '';
      const city = url.searchParams.get('city') || 'الكل';
      const query = normalizeArabic(q);
      const cityValue = String(city);
      const { limit, offset } = parsePagination(url, { defaultLimit: 50, maxLimit: 100 });
      const medicines = db.prepare(
        `SELECT id, name, generic, form, strength, company, barcode, image
         FROM medicines
         WHERE active = 1
         ORDER BY name ASC`,
      ).all();

      const enriched = medicines
        .map((medicine) => {
          const allOffers = offersForMedicine(db, medicine.id);
          const offers = cityValue === 'الكل' || cityValue === ''
            ? allOffers
            : allOffers.filter((offer) => offer.city === cityValue);
          const prices = offers.map((offer) => Number(offer.price));
          return {
            ...medicine,
            image: medicine.image || '',
            offers,
            offerCount: offers.length,
            minPrice: prices.length ? Math.min(...prices) : null,
            maxPrice: prices.length ? Math.max(...prices) : null,
            inStock: offers.length > 0,
            pharmacies: offers.map((offer) => ({
              id: offer.pharmacyId,
              name: offer.pharmacyName,
              city: offer.city,
              area: offer.area,
            })),
          };
        })
        .filter((medicine) => {
          if (cityValue !== 'الكل' && cityValue !== '') {
            if (!medicine.inStock) return false;
          }
          if (!query) return true;
          const searchable = [
            medicine.name,
            medicine.generic,
            medicine.form,
            medicine.strength,
            medicine.company,
            ...medicine.pharmacies.flatMap((pharmacy) => [pharmacy.name, pharmacy.city, pharmacy.area]),
          ];
          return searchable.some((value) => normalizeArabic(value).includes(query));
        });

      return send(200, {
        data: enriched.slice(offset, offset + limit),
        total: enriched.length,
        limit,
        offset,
        filters: { q, city: cityValue },
      });
    },
  },
  {
    method: 'GET',
    path: '/api/public/medicines/:id',
    handler({ db, params, send }) {
      const id = intValue(params.id, 'id', { min: 1 });
      const medicine = publicMedicineDetail(db, id);
      assert(medicine, 404, 'NOT_FOUND', 'العلاج غير موجود');
      return send(200, { data: medicine });
    },
  },
];
