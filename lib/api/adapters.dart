import '../models.dart';

String _string(Object? value, [String fallback = '']) {
  if (value == null) return fallback;
  final text = value.toString().trim();
  return text.isEmpty ? fallback : text;
}

int _int(Object? value, [int fallback = 0]) {
  if (value is int) return value;
  if (value is num) return value.round();
  if (value is String) return int.tryParse(value.trim()) ?? fallback;
  return fallback;
}

double _double(Object? value, [double fallback = 0]) {
  if (value is double) return value;
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value.trim()) ?? fallback;
  return fallback;
}


String _nextAvailableLabel(Object? nextSlot) {
  if (nextSlot is! Map<String, dynamic>) return 'حسب الدوام';
  final date = _string(nextSlot['slotDate']);
  final time = _string(nextSlot['slotTime']);
  if (date.isEmpty && time.isEmpty) return 'حسب الدوام';

  // واجهة تجريبية: نبسّط العرض بدون منطق مناطق زمنية معقد.
  final dateLabel = switch (date) {
    '' => '',
    _ when _isToday(date) => 'اليوم',
    _ when _isTomorrow(date) => 'غداً',
    _ => date,
  };

  final timeLabel = _formatTimeLabel(time);
  if (dateLabel.isEmpty) return timeLabel.isEmpty ? 'حسب الدوام' : timeLabel;
  if (timeLabel.isEmpty) return dateLabel;
  return '$dateLabel · $timeLabel';
}

bool _isToday(String isoDate) {
  final now = DateTime.now();
  final today =
      '${now.year.toString().padLeft(4, '0')}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
  return isoDate == today;
}

bool _isTomorrow(String isoDate) {
  final now = DateTime.now().add(const Duration(days: 1));
  final tomorrow =
      '${now.year.toString().padLeft(4, '0')}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
  return isoDate == tomorrow;
}

String _formatTimeLabel(String raw) {
  if (raw.isEmpty) return '';
  final parts = raw.split(':');
  if (parts.length < 2) return raw;
  final hour = int.tryParse(parts[0]);
  final minute = int.tryParse(parts[1]);
  if (hour == null || minute == null) return raw;
  final period = hour >= 12 ? 'م' : 'ص';
  final hour12 = hour % 12 == 0 ? 12 : hour % 12;
  final minuteText = minute.toString().padLeft(2, '0');
  return '$hour12:$minuteText $period';
}

String _offerUpdatedLabel(Object? value) {
  final raw = _string(value);
  if (raw.isEmpty) return 'منذ قليل';
  final parsed = DateTime.tryParse(raw);
  if (parsed == null) return 'منذ قليل';
  final diff = DateTime.now().difference(parsed.toLocal());
  if (diff.inMinutes < 2) return 'منذ قليل';
  if (diff.inMinutes < 60) return 'منذ ${diff.inMinutes} دقيقة';
  if (diff.inHours < 24) return 'منذ ${diff.inHours} ساعة';
  return 'منذ ${diff.inDays} يوم';
}

Doctor doctorFromApi(Map<String, dynamic> json) {
  return Doctor(
    id: _int(json['id']).toString(),
    name: _string(json['name'], 'طبيب'),
    specialty: _string(json['specialty'], 'تخصص'),
    city: _string(json['city'], 'عدن'),
    area: _string(json['area'], ''),
    fee: _int(json['fee'], 0),
    experience: _int(json['experience'], 0),
    rating: _double(json['rating'], 0),
    days: _string(json['days'], 'حسب الدوام'),
    bio: _string(json['bio'], ''),
    available: true,
    verified: true,
    acceptingNewPatients: _int(json['openSlotCount'], 0) > 0 || json['nextSlot'] != null,
    nextAvailable: _nextAvailableLabel(json['nextSlot']),
    reviewCount: 0,
    reviews: const <DoctorReview>[],
  );
}

PharmacyOffer pharmacyOfferFromApi(Map<String, dynamic> json) {
  final quantity = _int(json['quantity'], 0);
  final status = _string(json['status'], 'in_stock');
  final available = status != 'out_of_stock' && quantity > 0;
  return PharmacyOffer(
    pharmacy: _string(json['pharmacyName'], 'صيدلية'),
    area: _string(json['city'], 'عدن'),
    price: _int(json['price'], 0),
    available: available,
    updated: _offerUpdatedLabel(json['updatedAt']),
  );
}

Medicine medicineFromApi(Map<String, dynamic> json) {
  final offersRaw = json['offers'];
  final offers = offersRaw is List
      ? offersRaw
          .whereType<Map<String, dynamic>>()
          .map(pharmacyOfferFromApi)
          .toList(growable: false)
      : const <PharmacyOffer>[];

  return Medicine(
    id: _int(json['id']).toString(),
    name: _string(json['name'], 'دواء'),
    generic: _string(json['generic'], ''),
    form: _string(json['form'], ''),
    strength: _string(json['strength'], ''),
    company: _string(json['company'], ''),
    offers: offers,
  );
}
