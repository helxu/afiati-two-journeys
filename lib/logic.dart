import 'demo_data.dart';
import 'models.dart';

const _arabicReplacements = <String, String>{
  'أ': 'ا',
  'إ': 'ا',
  'آ': 'ا',
  'ٱ': 'ا',
  'ى': 'ي',
  'ة': 'ه',
  'ـ': '',
};

final _arabicDiacritics = RegExp(r'[\u064B-\u0652]');
final _extraWhitespace = RegExp(r'\s+');
final _nonPhoneDigits = RegExp(r'\D');

const _minimumPatientNameLength = 3;
const _minimumPhoneDigits = 7;
const _maximumPhoneDigits = 15;

String normalizeArabic(String value) {
  var text = value.toLowerCase().trim();

  for (final entry in _arabicReplacements.entries) {
    text = text.replaceAll(entry.key, entry.value);
  }

  return text
      .replaceAll(_arabicDiacritics, '')
      .replaceAll(_extraWhitespace, ' ')
      .trim();
}

List<Doctor> searchDoctors(
  List<Doctor> doctors, {
  String query = '',
  String specialty = allOption,
  String city = allOption,
  DoctorSort sort = DoctorSort.bestMatch,
  bool verifiedOnly = false,
  bool acceptingNewOnly = false,
}) {
  final normalizedQuery = normalizeArabic(query);

  final results = doctors.where((doctor) {
    if (!doctor.available) return false;
    if (verifiedOnly && !doctor.verified) return false;
    if (acceptingNewOnly && !doctor.acceptingNewPatients) return false;

    final searchableFields = <String>[
      doctor.name,
      doctor.specialty,
      doctor.city,
      doctor.area,
      doctor.bio,
    ];
    final matchesQuery = normalizedQuery.isEmpty ||
        searchableFields.any(
          (value) => normalizeArabic(value).contains(normalizedQuery),
        );

    final matchesSpecialty =
        specialty == allOption || doctor.specialty == specialty;
    final matchesCity = city == allOption || doctor.city == city;

    return matchesQuery && matchesSpecialty && matchesCity;
  }).toList();

  switch (sort) {
    case DoctorSort.bestMatch:
      break;
    case DoctorSort.topRated:
      results.sort((a, b) {
        final rating = b.rating.compareTo(a.rating);
        if (rating != 0) return rating;
        return b.reviewCount.compareTo(a.reviewCount);
      });
      break;
    case DoctorSort.lowestFee:
      results.sort((a, b) {
        final fee = a.fee.compareTo(b.fee);
        if (fee != 0) return fee;
        return b.rating.compareTo(a.rating);
      });
      break;
    case DoctorSort.mostExperienced:
      results.sort((a, b) {
        final experience = b.experience.compareTo(a.experience);
        if (experience != 0) return experience;
        return b.rating.compareTo(a.rating);
      });
      break;
  }

  return List<Doctor>.unmodifiable(results);
}

List<Medicine> searchMedicines(
  List<Medicine> medicines,
  String query, {
  MedicineSort sort = MedicineSort.bestMatch,
  String city = allOption,
}) {
  final normalizedQuery = normalizeArabic(query);

  final results = medicines.where((medicine) {
    final matchesQuery = normalizedQuery.isEmpty ||
        <String>[
          medicine.name,
          medicine.generic,
          medicine.form,
          medicine.strength,
          medicine.company,
          ...medicine.offers
              .expand((offer) => <String>[offer.pharmacy, offer.area]),
        ].any(
          (value) => normalizeArabic(value).contains(normalizedQuery),
        );

    if (!matchesQuery) return false;
    if (city == allOption) return true;

    return medicine.availableOffers.any((offer) => offer.area == city);
  }).toList();

  switch (sort) {
    case MedicineSort.bestMatch:
      break;
    case MedicineSort.lowestPrice:
      results.sort((a, b) {
        final aPrice = a.minPrice;
        final bPrice = b.minPrice;
        if (aPrice == null && bPrice == null) return 0;
        if (aPrice == null) return 1;
        if (bPrice == null) return -1;
        return aPrice.compareTo(bPrice);
      });
      break;
    case MedicineSort.mostOffers:
      results.sort(
        (a, b) => b.availableOffers.length.compareTo(a.availableOffers.length),
      );
      break;
  }

  return List<Medicine>.unmodifiable(results);
}

Doctor? findDoctorById(List<Doctor> doctors, String id) {
  for (final doctor in doctors) {
    if (doctor.id == id) return doctor;
  }
  return null;
}

bool isValidPatientName(String value) {
  return value.trim().length >= _minimumPatientNameLength;
}

bool isValidPhone(String value) {
  final digits = value.replaceAll(_nonPhoneDigits, '');
  return digits.length >= _minimumPhoneDigits &&
      digits.length <= _maximumPhoneDigits;
}

Map<String, String> validateBooking({
  required String date,
  required String time,
  required String patientName,
  required String phone,
}) {
  final errors = <String, String>{};

  if (!bookingDates.contains(date)) {
    errors['date'] = 'اختر يوماً متاحاً';
  }

  if (!bookingTimes.contains(time)) {
    errors['time'] = 'اختر وقتاً متاحاً';
  }

  if (!isValidPatientName(patientName)) {
    errors['patientName'] = 'اكتب اسم المريض (3 أحرف على الأقل)';
  }

  if (!isValidPhone(phone)) {
    errors['phone'] = 'أدخل رقم هاتف صحيحاً (7 إلى 15 رقماً)';
  }

  return errors;
}

Booking createBooking({
  required Doctor doctor,
  required String date,
  required String time,
  required String patientName,
  required String phone,
  required int sequence,
  DateTime? now,
}) {
  final timestamp = now ?? DateTime.now();
  final year = (timestamp.year % 100).toString().padLeft(2, '0');
  final month = timestamp.month.toString().padLeft(2, '0');
  final day = timestamp.day.toString().padLeft(2, '0');
  final id = 'AF-$year$month$day-${sequence.toString().padLeft(3, '0')}';

  return Booking(
    id: id,
    doctorId: doctor.id,
    doctorName: doctor.name,
    specialty: doctor.specialty,
    city: doctor.city,
    fee: doctor.fee,
    date: date,
    time: time,
    patientName: patientName.trim(),
    phone: phone.trim(),
    status: BookingStatus.pending,
    createdAt: timestamp,
  );
}
