// ignore_for_file: avoid_print

import 'package:afiati_two_journeys/demo_data.dart';
import 'package:afiati_two_journeys/logic.dart';
import 'package:afiati_two_journeys/models.dart';

int checks = 0;

void check(bool condition, String message) {
  if (!condition) {
    throw StateError('FAILED: $message');
  }
  checks++;
  print('PASS $message');
}

void main() {
  check(normalizeArabic('أحمد') == 'احمد', 'تطبيع الهمزة');
  check(normalizeArabic('الجلدية') == 'الجلديه', 'تطبيع التاء المربوطة');
  check(normalizeArabic('  عافية  ') == 'عافيه', 'تطبيع المسافات');

  final byName = searchDoctors(demoDoctors, query: 'احمد');
  check(byName.length == 1 && byName.first.id == 'd1', 'البحث عن طبيب بالاسم');

  final bySpecialty = searchDoctors(demoDoctors, specialty: 'قلب');
  check(
    bySpecialty.map((doctor) => doctor.id).join(',') == 'd1,d6',
    'البحث عن طبيب بالتخصص',
  );

  final byCity = searchDoctors(demoDoctors, city: 'صنعاء');
  check(
    byCity.map((doctor) => doctor.id).join(',') == 'd3,d6',
    'البحث عن طبيب بالمدينة',
  );

  check(
    searchDoctors(demoDoctors, query: 'جراحة أعصاب').isEmpty,
    'البحث غير المطابق يعيد قائمة فارغة',
  );

  check(
    searchDoctors(demoDoctors, sort: DoctorSort.topRated).first.id == 'd5',
    'ترتيب الأطباء حسب التقييم',
  );
  check(
    searchDoctors(demoDoctors, sort: DoctorSort.lowestFee).first.id == 'd8',
    'ترتيب الأطباء حسب أقل كشفية',
  );
  check(
    searchDoctors(demoDoctors, sort: DoctorSort.mostExperienced).first.id ==
        'd5',
    'ترتيب الأطباء حسب الخبرة',
  );
  check(
    searchDoctors(demoDoctors, verifiedOnly: true)
        .every((doctor) => doctor.id != 'd7'),
    'تصفية الأطباء الموثّقين',
  );
  check(
    searchDoctors(demoDoctors, acceptingNewOnly: true)
        .every((doctor) => doctor.id != 'd7'),
    'تصفية الأطباء المستقبلين لمرضى جدد',
  );
  check(findDoctorById(demoDoctors, 'd3')?.name == 'د. خالد صالح', 'البحث بالمعرّف');

  final paracetamol = searchMedicines(demoMedicines, 'باراسيتامول');
  check(
    paracetamol.length == 1 && paracetamol.first.id == 'm1',
    'البحث عن علاج بالاسم',
  );

  final byGeneric = searchMedicines(demoMedicines, 'paracetamol');
  check(byGeneric.length == 1 && byGeneric.first.id == 'm1', 'البحث بالمادة الفعالة');

  final byPharmacy = searchMedicines(demoMedicines, 'صيدلية النور');
  check(
    byPharmacy.any((medicine) => medicine.id == 'm1'),
    'البحث باسم الصيدلية',
  );

  check(
    demoMedicines.firstWhere((medicine) => medicine.id == 'm1').priceLabel ==
        '800 ريال – 850 ريال',
    'حساب نطاق السعر من العروض المتوفرة',
  );

  check(
    demoMedicines.firstWhere((medicine) => medicine.id == 'm12').priceLabel ==
        '2,500 ريال – 2,550 ريال',
    'استبعاد العرض غير المتوفر من السعر',
  );

  final cheapest = searchMedicines(
    demoMedicines,
    '',
    sort: MedicineSort.lowestPrice,
  );
  check(cheapest.first.id == 'm7', 'ترتيب الأدوية حسب أقل سعر');
  check(
    searchMedicines(demoMedicines, '', city: 'صنعاء')
        .every((medicine) => medicine.id != 'm2'),
    'تصفية الأدوية بالمدينة',
  );

  final paracetamolOffers =
      demoMedicines.firstWhere((medicine) => medicine.id == 'm1');
  check(paracetamolOffers.offersByPrice.first.price == 800, 'ترتيب عروض الصيدليات');
  check(paracetamolOffers.savings == 50, 'حساب التوفير بين الصيدليات');

  check(!isValidPatientName('أح') && isValidPatientName('أحمد'), 'التحقق من اسم المريض');
  check(!isValidPhone('123') && isValidPhone('777123456'), 'التحقق من رقم الهاتف');

  final emptyErrors = validateBooking(
    date: '',
    time: '',
    patientName: '',
    phone: '',
  );
  check(
    emptyErrors.keys.toSet().join(',') == 'date,time,patientName,phone',
    'كشف حقول الحجز الناقصة',
  );

  final validErrors = validateBooking(
    date: 'غداً',
    time: '10:30 ص',
    patientName: 'أحمد علي',
    phone: '777123456',
  );
  check(validErrors.isEmpty, 'قبول بيانات الحجز الصحيحة');

  final doctor = demoDoctors.firstWhere((item) => item.id == 'd1');
  final booking = createBooking(
    doctor: doctor,
    date: 'غداً',
    time: '10:30 ص',
    patientName: '  أحمد علي  ',
    phone: ' 777123456 ',
    sequence: 7,
    now: DateTime(2026, 12, 2, 10),
  );

  check(booking.id == 'AF-261202-007', 'توليد رقم الحجز');
  check(booking.patientName == 'أحمد علي', 'تنظيف اسم المريض');
  check(booking.status == BookingStatus.pending, 'حالة الحجز الابتدائية');
  check(booking.isPending && !booking.isCancelled, 'أدوات فحص حالة الحجز');

  print('ALL $checks DART LOGIC CHECKS PASSED');
}
