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

  final dateLabel = formatSlotDateLabel(date);
  final timeLabel = formatSlotTimeLabel(time);
  if (dateLabel.isEmpty) return timeLabel.isEmpty ? 'حسب الدوام' : timeLabel;
  if (timeLabel.isEmpty) return dateLabel;
  return '$dateLabel · $timeLabel';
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
    image: _string(json['image']),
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
    image: _string(json['image']),
    offers: offers,
  );
}

DoctorSlot doctorSlotFromApi(Map<String, dynamic> json) {
  return DoctorSlot(
    id: _int(json['id']),
    date: _string(json['slotDate']),
    time: _string(json['slotTime']),
    status: _string(json['status'], 'open'),
  );
}

DoctorDetail doctorDetailFromApi(Map<String, dynamic> json) {
  final slotsRaw = json['slots'];
  final slots = slotsRaw is List
      ? slotsRaw
          .whereType<Map<String, dynamic>>()
          .map(doctorSlotFromApi)
          .toList(growable: false)
      : const <DoctorSlot>[];

  return DoctorDetail(
    doctor: doctorFromApi(json),
    clinicPhone: _string(json['clinicPhone']),
    slots: slots,
  );
}

Booking bookingFromApi(Map<String, dynamic> json) {
  final createdAt = DateTime.tryParse(_string(json['createdAt']))?.toLocal();
  final serverId = _int(json['id']);

  return Booking(
    id: _string(json['publicId'], serverId > 0 ? '$serverId' : 'حجز'),
    serverId: serverId > 0 ? '$serverId' : null,
    slotId: _int(json['slotId']) > 0 ? _int(json['slotId']) : null,
    doctorId: _string(json['doctorId']),
    doctorName: _string(json['doctorName'], 'طبيب'),
    specialty: _string(json['specialty'], 'تخصص'),
    city: _string(json['city'], 'عدن'),
    fee: _int(json['fee']),
    date: formatSlotDateLabel(_string(json['slotDate'])),
    time: formatSlotTimeLabel(_string(json['slotTime'])),
    patientName: _string(json['patientName']),
    phone: _string(json['phone']),
    status: BookingStatus.fromApi(_string(json['status'], 'pending')),
    createdAt: createdAt ?? DateTime.now(),
  );
}

AuthSession authSessionFromApi(
  Map<String, dynamic> json, {
  String? token,
}) {
  final userRaw = json['user'];
  final user = userRaw is Map<String, dynamic>
      ? AuthUser(
          id: _int(userRaw['id']),
          name: _string(userRaw['name'], 'مستخدم'),
          phone: _string(userRaw['phone']),
          role: _string(userRaw['role'], 'patient'),
        )
      : const AuthUser(id: 0, name: 'مستخدم', phone: '', role: 'patient');

  return AuthSession(
    token: _string(json['token'], token ?? ''),
    expiresAt: DateTime.tryParse(_string(json['expiresAt']))?.toUtc() ??
        DateTime.now().toUtc().add(const Duration(days: 30)),
    user: user,
  );
}
