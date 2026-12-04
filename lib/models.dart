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
  static const rejected = 'مرفوض';
  static const completed = 'مكتمل';
  static const noShow = 'لم يحضر';
  static const expired = 'منتهي';

  static String fromApi(String status) => switch (status) {
        'confirmed' => confirmed,
        'cancelled' => cancelled,
        'rejected' => rejected,
        'completed' => completed,
        'no_show' => noShow,
        'expired' => expired,
        _ => pending,
      };

  static bool isPending(String status) => status.startsWith(pendingPrefix);
  static bool isCancelled(String status) =>
      status.contains(cancelled) ||
      status.contains(rejected) ||
      status.contains(expired);
  static bool isConfirmed(String status) =>
      status.contains(confirmed) || status.contains(completed);
}

/// موعد متاح لطبيب كما يعيده الخادم.
class DoctorSlot {
  const DoctorSlot({
    required this.id,
    required this.date,
    required this.time,
    this.status = 'open',
  });

  final int id;
  final String date;
  final String time;
  final String status;

  bool get isOpen => status == 'open';

  String get dateLabel => formatSlotDateLabel(date);
  String get timeLabel => formatSlotTimeLabel(time);
}

/// تفاصيل الطبيب العامة مع مواعيده المتاحة.
class DoctorDetail {
  const DoctorDetail({
    required this.doctor,
    required this.clinicPhone,
    required this.slots,
  });

  final Doctor doctor;
  final String clinicPhone;
  final List<DoctorSlot> slots;
}

class AuthUser {
  const AuthUser({
    required this.id,
    required this.name,
    required this.phone,
    required this.role,
  });

  final int id;
  final String name;
  final String phone;
  final String role;
}

class AuthSession {
  const AuthSession({
    required this.token,
    required this.expiresAt,
    required this.user,
  });

  final String token;
  final DateTime expiresAt;
  final AuthUser user;

  bool get isExpired => expiresAt.isBefore(DateTime.now());
}

/// يعرض تاريخ الموعد بصيغة عربية قصيرة مع إبقاء التاريخ الأصلي.
String formatSlotDateLabel(String isoDate) {
  final parsed = DateTime.tryParse(isoDate);
  if (parsed == null) return isoDate;

  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final day = DateTime(parsed.year, parsed.month, parsed.day);
  final short = '${parsed.day.toString().padLeft(2, '0')}/'
      '${parsed.month.toString().padLeft(2, '0')}';

  final difference = day.difference(today).inDays;
  if (difference == 0) return 'اليوم $short';
  if (difference == 1) return 'غداً $short';
  return short;
}

/// يحوّل 14:30 إلى 2:30 م.
String formatSlotTimeLabel(String raw) {
  final parts = raw.split(':');
  if (parts.length < 2) return raw;
  final hour = int.tryParse(parts[0]);
  final minute = int.tryParse(parts[1]);
  if (hour == null || minute == null) return raw;
  final period = hour >= 12 ? 'م' : 'ص';
  final hour12 = hour % 12 == 0 ? 12 : hour % 12;
  return '$hour12:${minute.toString().padLeft(2, '0')} $period';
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
    this.image = '',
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
  final String image;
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
    this.image = '',
  });

  final String id;
  final String name;
  final String generic;
  final String form;
  final String strength;
  final String company;
  final String image;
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
    this.serverId,
    this.slotId,
  });

  /// رقم الحجز المرجعي الظاهر للمستخدم (مثل AF-261204-001).
  final String id;

  /// معرّف الحجز في الخادم، ويكون فارغاً للحجوزات التجريبية المحلية.
  final String? serverId;
  final int? slotId;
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

  bool get isServerBooking => serverId != null;

  Booking copyWith({String? status}) {
    return Booking(
      id: id,
      serverId: serverId,
      slotId: slotId,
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
