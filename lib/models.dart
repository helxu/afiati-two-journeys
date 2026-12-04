/// القيمة المستخدمة في الفلاتر لتعني «بلا تصفية».
const String allOption = 'الكل';

/// طرق ترتيب نتائج الأطباء كما تفعل تطبيقات الحجز الكبرى.
enum DoctorSort { bestMatch, topRated, lowestFee, mostExperienced }

extension DoctorSortLabel on DoctorSort {
  String get label => switch (this) {
        DoctorSort.bestMatch => 'الأفضل مطابقة',
        DoctorSort.topRated => 'الأعلى تقييماً',
        DoctorSort.lowestFee => 'الأقل كشفية',
        DoctorSort.mostExperienced => 'الأكثر خبرة',
      };
}

/// طرق ترتيب نتائج الأدوية لمقارنة العروض بسرعة.
enum MedicineSort { bestMatch, lowestPrice, mostOffers }

extension MedicineSortLabel on MedicineSort {
  String get label => switch (this) {
        MedicineSort.bestMatch => 'الأفضل مطابقة',
        MedicineSort.lowestPrice => 'الأقل سعراً',
        MedicineSort.mostOffers => 'أكثر الصيدليات',
      };
}

/// قيم حالات الحجز في مكان واحد بدل تكرار النصوص في الواجهات.
abstract final class BookingStatus {
  static const pendingPrefix = 'بانتظار';
  static const pending = 'بانتظار تأكيد العيادة';
  static const cancelled = 'ملغي';
  static const confirmed = 'مؤكد';

  static bool isPending(String status) => status.startsWith(pendingPrefix);
  static bool isCancelled(String status) => status.contains(cancelled);
  static bool isConfirmed(String status) => status.contains(confirmed);
}

class DoctorReview {
  const DoctorReview({
    required this.author,
    required this.rating,
    required this.comment,
    required this.dateLabel,
    this.verified = true,
  });

  final String author;
  final double rating;
  final String comment;
  final String dateLabel;
  final bool verified;
}

class Doctor {
  const Doctor({
    required this.id,
    required this.name,
    required this.specialty,
    required this.city,
    required this.area,
    required this.fee,
    required this.experience,
    required this.rating,
    required this.days,
    required this.bio,
    this.available = true,
    this.verified = true,
    this.acceptingNewPatients = true,
    this.nextAvailable = 'حسب الدوام',
    this.reviewCount = 0,
    this.reviews = const <DoctorReview>[],
  });

  final String id;
  final String name;
  final String specialty;
  final String city;
  final String area;
  final int fee;
  final int experience;
  final double rating;
  final String days;
  final String bio;
  final bool available;
  final bool verified;
  final bool acceptingNewPatients;
  final String nextAvailable;
  final int reviewCount;
  final List<DoctorReview> reviews;
}

class PharmacyOffer {
  const PharmacyOffer({
    required this.pharmacy,
    required this.area,
    required this.price,
    this.available = true,
    this.updated = 'منذ 5 دقائق',
  });

  final String pharmacy;
  final String area;
  final int price;
  final bool available;
  final String updated;
}

class Medicine {
  const Medicine({
    required this.id,
    required this.name,
    required this.generic,
    required this.form,
    required this.strength,
    required this.company,
    required this.offers,
  });

  final String id;
  final String name;
  final String generic;
  final String form;
  final String strength;
  final String company;
  final List<PharmacyOffer> offers;

  List<PharmacyOffer> get availableOffers =>
      offers.where((offer) => offer.available).toList(growable: false);

  List<PharmacyOffer> get offersByPrice {
    final sorted = availableOffers.toList();
    sorted.sort((a, b) => a.price.compareTo(b.price));
    return List<PharmacyOffer>.unmodifiable(sorted);
  }

  List<String> get offerCities {
    final cities = <String>{for (final offer in availableOffers) offer.area};
    return List<String>.unmodifiable(cities);
  }

  int? get savings {
    final low = minPrice;
    final high = maxPrice;
    if (low == null || high == null || high <= low) return null;
    return high - low;
  }

  int? get minPrice {
    final available = availableOffers;
    if (available.isEmpty) return null;
    return available.map((offer) => offer.price).reduce((a, b) => a < b ? a : b);
  }

  int? get maxPrice {
    final available = availableOffers;
    if (available.isEmpty) return null;
    return available.map((offer) => offer.price).reduce((a, b) => a > b ? a : b);
  }

  String get priceLabel {
    final low = minPrice;
    final high = maxPrice;
    if (low == null || high == null) return 'غير متوفر';
    if (low == high) return formatMoney(low);
    return '${formatMoney(low)} – ${formatMoney(high)}';
  }
}

class Booking {
  const Booking({
    required this.id,
    required this.doctorId,
    required this.doctorName,
    required this.specialty,
    required this.city,
    required this.fee,
    required this.date,
    required this.time,
    required this.patientName,
    required this.phone,
    required this.status,
    required this.createdAt,
  });

  final String id;
  final String doctorId;
  final String doctorName;
  final String specialty;
  final String city;
  final int fee;
  final String date;
  final String time;
  final String patientName;
  final String phone;
  final String status;
  final DateTime createdAt;

  Booking copyWith({String? status}) {
    return Booking(
      id: id,
      doctorId: doctorId,
      doctorName: doctorName,
      specialty: specialty,
      city: city,
      fee: fee,
      date: date,
      time: time,
      patientName: patientName,
      phone: phone,
      status: status ?? this.status,
      createdAt: createdAt,
    );
  }

  bool get isPending => BookingStatus.isPending(status);
  bool get isCancelled => BookingStatus.isCancelled(status);
  bool get isConfirmed => BookingStatus.isConfirmed(status);
}

String formatMoney(num amount) {
  final digits = amount.round().toString();
  final buffer = StringBuffer();

  for (var index = 0; index < digits.length; index++) {
    if (index > 0 && (digits.length - index) % 3 == 0) {
      buffer.write(',');
    }
    buffer.write(digits[index]);
  }

  return '${buffer.toString()} ريال';
}
