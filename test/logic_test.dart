import 'package:afiati_two_journeys/demo_data.dart';
import 'package:afiati_two_journeys/logic.dart';
import 'package:afiati_two_journeys/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('البحث عن طبيب', () {
    test('تطبيع البحث العربي', () {
      expect(normalizeArabic('أحمد'), 'احمد');
      expect(normalizeArabic('إبراهيم'), 'ابراهيم');
      expect(normalizeArabic('الجلدية'), 'الجلديه');
      expect(normalizeArabic('  عافية  '), 'عافيه');
    });

    test('البحث بالاسم يعمل دون همزة', () {
      final results = searchDoctors(demoDoctors, query: 'احمد');
      expect(results.length, 1);
      expect(results.first.id, 'd1');
    });

    test('التصفية بالتخصص والمدينة', () {
      final heartDoctors = searchDoctors(demoDoctors, specialty: 'قلب');
      expect(heartDoctors.map((doctor) => doctor.id).toList(), <String>['d1', 'd6']);

      final sanaaDoctors = searchDoctors(demoDoctors, city: 'صنعاء');
      expect(sanaaDoctors.map((doctor) => doctor.id).toList(), <String>['d3', 'd6']);

      final adenPediatricians = searchDoctors(
        demoDoctors,
        specialty: 'أطفال',
        city: 'عدن',
      );
      expect(adenPediatricians.map((doctor) => doctor.id).toList(), <String>['d8']);
    });

    test('البحث غير المطابق يعيد قائمة فارغة', () {
      expect(searchDoctors(demoDoctors, query: 'جراحة أعصاب'), isEmpty);
    });

    test('الترتيب حسب التقييم والكشفية والخبرة', () {
      expect(
        searchDoctors(demoDoctors, sort: DoctorSort.topRated).first.id,
        'd5',
      );
      expect(
        searchDoctors(demoDoctors, sort: DoctorSort.lowestFee).first.id,
        'd8',
      );
      expect(
        searchDoctors(demoDoctors, sort: DoctorSort.mostExperienced).first.id,
        'd5',
      );
    });

    test('تصفية الأطباء الموثّقين والمستقبلين لمرضى جدد', () {
      final verified = searchDoctors(demoDoctors, verifiedOnly: true);
      expect(verified.any((doctor) => doctor.id == 'd7'), isFalse);
      expect(verified.length, demoDoctors.length - 1);

      final accepting = searchDoctors(demoDoctors, acceptingNewOnly: true);
      expect(accepting.any((doctor) => doctor.id == 'd7'), isFalse);
      expect(accepting.length, demoDoctors.length - 1);
    });

    test('البحث عن طبيب بالمعرّف', () {
      expect(findDoctorById(demoDoctors, 'd3')?.name, 'د. خالد صالح');
      expect(findDoctorById(demoDoctors, 'غير-موجود'), isNull);
    });
  });

  group('البحث عن علاج', () {
    test('البحث بالاسم التجاري أو المادة الفعالة أو الصيدلية', () {
      expect(searchMedicines(demoMedicines, 'باراسيتامول').first.id, 'm1');
      expect(searchMedicines(demoMedicines, 'paracetamol').first.id, 'm1');
      expect(
        searchMedicines(demoMedicines, 'صيدلية النور')
            .any((medicine) => medicine.id == 'm1'),
        isTrue,
      );
    });

    test('البحث غير المطابق يعيد قائمة فارغة', () {
      expect(searchMedicines(demoMedicines, 'دواء غير موجود'), isEmpty);
    });

    test('نطاق السعر يحسب العروض المتوفرة فقط', () {
      final paracetamol = demoMedicines.firstWhere((medicine) => medicine.id == 'm1');
      expect(paracetamol.priceLabel, '800 ريال – 850 ريال');

      final clavulanate = demoMedicines.firstWhere((medicine) => medicine.id == 'm12');
      expect(clavulanate.priceLabel, '2,500 ريال – 2,550 ريال');
    });

    test('ترتيب الأدوية وتصفية المدينة', () {
      final cheapest = searchMedicines(
        demoMedicines,
        '',
        sort: MedicineSort.lowestPrice,
      );
      expect(cheapest.first.id, 'm7');

      final sanaa = searchMedicines(demoMedicines, '', city: 'صنعاء');
      expect(sanaa.any((medicine) => medicine.id == 'm3'), isTrue);
      expect(sanaa.any((medicine) => medicine.id == 'm2'), isFalse);
    });

    test('ترتيب عروض الصيدليات وحساب التوفير', () {
      final paracetamol = demoMedicines.firstWhere((medicine) => medicine.id == 'm1');
      expect(paracetamol.offersByPrice.length, 2);
      expect(paracetamol.offersByPrice.first.price, 800);
      expect(paracetamol.offersByPrice.last.price, 850);
      expect(paracetamol.savings, 50);

      final clavulanate = demoMedicines.firstWhere((medicine) => medicine.id == 'm12');
      expect(clavulanate.savings, 50);
      expect(clavulanate.offerCities, <String>['عدن']);
    });
  });

  group('الحجز', () {
    test('أدوات التحقق من الاسم والهاتف', () {
      expect(isValidPatientName('أح'), isFalse);
      expect(isValidPatientName('أحمد'), isTrue);
      expect(isValidPhone('123'), isFalse);
      expect(isValidPhone('777123456'), isTrue);
      expect(isValidPhone('1234567890123456'), isFalse);
    });

    test('كشف الحقول الناقصة', () {
      final errors = validateBooking(
        date: '',
        time: '',
        patientName: '',
        phone: '',
      );
      expect(errors.keys.toSet(), <String>{'date', 'time', 'patientName', 'phone'});
    });

    test('يقبل بيانات الحجز الصحيحة', () {
      final errors = validateBooking(
        date: 'غداً',
        time: '10:30 ص',
        patientName: 'أحمد علي',
        phone: '777123456',
      );
      expect(errors, isEmpty);
    });

    test('يرفض الاسم القصير والهاتف غير الصالح', () {
      final errors = validateBooking(
        date: 'غداً',
        time: '10:30 ص',
        patientName: 'أح',
        phone: '12',
      );
      expect(errors['patientName'], isNotNull);
      expect(errors['phone'], isNotNull);
    });

    test('إنشاء الحجز يعيد مرجعاً وبيانات كاملة', () {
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

      expect(booking.id, 'AF-261202-007');
      expect(booking.doctorId, 'd1');
      expect(booking.doctorName, 'د. أحمد محمد');
      expect(booking.patientName, 'أحمد علي');
      expect(booking.phone, '777123456');
      expect(booking.status, BookingStatus.pending);
      expect(booking.isPending, isTrue);
      expect(booking.isCancelled, isFalse);

      final cancelled = booking.copyWith(status: BookingStatus.cancelled);
      expect(cancelled.isPending, isFalse);
      expect(cancelled.isCancelled, isTrue);
    });

    test('تنسيق المبلغ يضيف الفواصل', () {
      expect(formatMoney(800), '800 ريال');
      expect(formatMoney(5000), '5,000 ريال');
      expect(formatMoney(2500), '2,500 ريال');
    });
  });
}
