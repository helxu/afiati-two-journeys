# ربط تطبيق Flutter بالمنصة

> الحالة: **غير مربوط بعد.** تطبيق `afiati_two_journeys/` ما زال يعمل ببيانات محلية تجريبية. هذا المستند يحدد الربط الصحيح دون كسر النسخة الحالية، لكنه لم يُنفَّذ أو يُختبر لأن Flutter SDK غير متوفر في هذه البيئة.

## الهدف

الانتقال من:

```text
demo_data.dart + AppState المحلي
```

إلى:

```text
ApiClient → /api/public/* و /api/patient/* → SQLite المركزية
```

مع بقاء نفس واجهات الرحلتين العربية RTL.

## 1. إضافة الاعتماديات

في `pubspec.yaml`:

```yaml
dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.2
  flutter_secure_storage: ^9.2.2
```

`flutter_secure_storage` لتخزين التوكن على Android/iOS. لا تستخدم `shared_preferences` للتوكن في الإنتاج.

ثم:

```bash
flutter pub get
```

## 2. عنوان الخادم

| بيئة التشغيل | العنوان |
| --- | --- |
| محاكي Android | `http://10.0.2.2:9000` |
| جهاز Android حقيقي والخادم على نفس الجهاز | `http://127.0.0.1:9000` |
| جهاز حقيقي والخادم على حاسوب في الشبكة | `http://<IP-الحاسوب>:9000` |
| إنتاج | `https://health.example.com` |

للسماح بـ HTTP في تطوير Android أضف إعداد network security مؤقتاً، ولا تفعله في الإصدار النهائي:

```xml
<!-- android/app/src/main/res/xml/network_security_config.xml -->
<network-security-config>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="true">10.0.2.2</domain>
    <domain includeSubdomains="true">127.0.0.1</domain>
  </domain-config>
</network-security-config>
```

وأشره من `AndroidManifest.xml` عبر `android:networkSecurityConfig`. الإنتاج يجب أن يكون HTTPS فقط.

## 3. عميل API مقترح

أنشئ `lib/api/api_client.dart`:

```dart
import 'dart:convert';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  ApiException(this.status, this.code, this.message);
  final int status;
  final String code;
  final String message;

  @override
  String toString() => message;
}

class ApiClient {
  ApiClient({
    required this.baseUrl,
    http.Client? client,
  }) : _client = client ?? http.Client();

  final String baseUrl;
  final http.Client _client;
  String? token;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json; charset=utf-8',
        'Accept': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Future<Map<String, dynamic>> getJson(
    String path, {
    Map<String, String>? query,
  }) async {
    final uri = Uri.parse('$baseUrl$path').replace(queryParameters: query);
    final response = await _client.get(uri, headers: _headers);
    return _decode(response);
  }

  Future<Map<String, dynamic>> postJson(
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final response = await _client.post(
      Uri.parse('$baseUrl$path'),
      headers: _headers,
      body: jsonEncode(body ?? const {}),
    );
    return _decode(response);
  }

  Map<String, dynamic> _decode(http.Response response) {
    final text = utf8.decode(response.bodyBytes);
    final data = text.isEmpty ? <String, dynamic>{} : jsonDecode(text);
    if (response.statusCode >= 400) {
      final error = (data['error'] as Map?)?.cast<String, dynamic>();
      throw ApiException(
        response.statusCode,
        error?['code']?.toString() ?? 'ERROR',
        error?['message']?.toString() ?? 'تعذر إكمال الطلب',
      );
    }
    return (data as Map).cast<String, dynamic>();
  }
}
```

## 4. تخزين الجلسة

```dart
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SessionStore {
  static const _tokenKey = 'afiati_token';
  final _storage = const FlutterSecureStorage();

  Future<String?> read() => _storage.read(key: _tokenKey);
  Future<void> save(String token) =>
      _storage.write(key: _tokenKey, value: token);
  Future<void> clear() => _storage.delete(key: _tokenKey);
}
```

عند بدء التطبيق:

```dart
final token = await store.read();
if (token != null) {
  client.token = token;
  try {
    final me = await client.getJson('/api/auth/me');
    // استخدم me['user'] و me['unreadNotifications']
  } on ApiException catch (error) {
    if (error.status == 401) await store.clear();
  }
}
```

## 5. تحويل النماذج

### الطبيب

`Doctor` الحالي يستخدم `String id` و`city/area/fee/...`. الخادم يعيد أرقاماً:

```dart
Doctor doctorFromApi(Map<String, dynamic> json) {
  return Doctor(
    id: json['id'].toString(),
    name: json['name'] as String,
    specialty: json['specialty'] as String,
    city: json['city'] as String,
    area: json['area'] as String,
    fee: (json['fee'] as num).toInt(),
    experience: (json['experience'] as num).toInt(),
    rating: (json['rating'] as num).toDouble(),
    days: json['days'] as String? ?? '',
    bio: json['bio'] as String? ?? '',
    available: true,
  );
}
```

### الدواء

`/api/public/medicines/:id` يعيد `offers` كاملة. أضف `id` و`pharmacyId` إلى `PharmacyOffer`:

```dart
class PharmacyOffer {
  PharmacyOffer({
    required this.id,
    required this.pharmacy,
    required this.pharmacyId,
    required this.area,
    required this.price,
    required this.available,
    this.quantity = 0,
    this.updated = '',
  });

  final String id;
  final String pharmacyId;
  final String pharmacy;
  final String area;
  final int price;
  final bool available;
  final int quantity;
  final String updated;
}

Medicine medicineFromApi(Map<String, dynamic> json) {
  final offers = (json['offers'] as List? ?? const [])
      .cast<Map<String, dynamic>>()
      .map((offer) => PharmacyOffer(
            id: offer['id'].toString(),
            pharmacyId: offer['pharmacyId'].toString(),
            pharmacy: offer['pharmacyName'] as String,
            area: offer['area'] as String,
            price: (offer['price'] as num).toInt(),
            quantity: (offer['quantity'] as num).toInt(),
            available: (offer['quantity'] as num) > 0,
          ))
      .toList();

  return Medicine(
    id: json['id'].toString(),
    name: json['name'] as String,
    generic: json['generic'] as String? ?? '',
    form: json['form'] as String? ?? '',
    strength: json['strength'] as String? ?? '',
    company: json['company'] as String? ?? '',
    offers: offers,
  );
}
```

### الموعد والحجز

أضف نموذج `Slot`:

```dart
class Slot {
  const Slot({required this.id, required this.date, required this.time});

  final int id;
  final String date;
  final String time;

  factory Slot.fromApi(Map<String, dynamic> json) => Slot(
        id: (json['id'] as num).toInt(),
        date: json['slotDate'] as String,
        time: json['slotTime'] as String,
      );
}
```

`Booking` الحالي لا يحمل `slotId` ولا رقم الحجز العام. أضف:

```dart
final int slotId;
final String publicId;
```

وعند التحويل استخدم `booking['slotId']`, `booking['publicId']`, `booking['doctorName']`, إلخ.

## 6. استبدال نقاط النهاية

| الشاشة الحالية | البيانات المحلية | البديل |
| --- | --- | --- |
| بحث الأطباء | `demoDoctors` + `searchDoctors` | `GET /api/public/doctors?q=&specialty=&city=` |
| تفاصيل الطبيب | `demoDoctors` | `GET /api/public/doctors/:id` (يحمل `slots`) |
| الحجز | `createBooking` محلي | `POST /api/patient/bookings` بـ `slotId` |
| حجوزاتي | `AppState.bookings` | `GET /api/patient/bookings` |
| إلغاء الحجز | `AppState.cancelBooking` | `POST /api/patient/bookings/:id/cancel` |
| بحث الأدوية | `demoMedicines` + `searchMedicines` | `GET /api/public/medicines?q=` |
| تفاصيل الدواء | `demoMedicines` | `GET /api/public/medicines/:id` |
| طلب الدواء | غير موجود محلياً | `POST /api/patient/reservations` بـ `offerId` |
| طلباتي | غير موجودة محلياً | `GET /api/patient/reservations` |

## 7. تسجيل الدخول

الرحلتان تحتاجان حساب مريض لحفظ الحجز والطلب:

```dart
Future<void> login(String phone, String password) async {
  final result = await client.postJson('/api/auth/login', body: {
    'phone': phone,
    'password': password,
  });
  client.token = result['token'] as String;
  await store.save(client.token!);
}
```

أو التسجيل:

```dart
POST /api/auth/register/patient
{ "name": "...", "phone": "...", "password": "..." }
```

يمكن إبقاء التصفح العام بدون حساب، وطلب الدخول فقط عند تأكيد الحجز/الطلب. هذا يطابق سلوك الويب.

## 8. الحجز من التطبيق

```dart
Future<Map<String, dynamic>> createBooking({
  required int slotId,
  required String patientName,
  required String phone,
}) async {
  final result = await client.postJson('/api/patient/bookings', body: {
    'slotId': slotId,
    'patientName': patientName,
    'phone': phone,
    'clientRequestId': _uuid(),
  });
  return (result['data'] as Map).cast<String, dynamic>();
}
```

- اعرض حالة `pending` وليس تأكيداً نهائياً.
- بعد الرد انتقل إلى «حجوزاتي» واعرض الرقم العام.
- عند 409 `SLOT_UNAVAILABLE` أعد تحميل مواعيد الطبيب واشرح أن الموعد حُجز.
- استخدم `clientRequestId` واحداً لكل محاولة مستخدم، لا تولّده عند كل إعادة محاولة شبكية.

## 9. طلب الدواء

```dart
Future<Map<String, dynamic>> reserveMedicine({
  required int offerId,
  required int quantity,
  required String patientName,
  required String phone,
  String note = '',
}) async {
  final result = await client.postJson('/api/patient/reservations', body: {
    'offerId': offerId,
    'quantity': quantity,
    'patientName': patientName,
    'phone': phone,
    'note': note,
    'clientRequestId': _uuid(),
  });
  return (result['data'] as Map).cast<String, dynamic>();
}
```

الطلب `pending` صالح 24 ساعة. اعرض الحالات: بانتظار التأكيد، مؤكد، جاهز للاستلام، مكتمل، مرفوض، ملغي، منتهٍ.

## 10. معالجة الأخطاء

| الحالة | الرسالة للمستخدم |
| --- | --- |
| 401 | «انتهت الجلسة، سجّل الدخول من جديد» ثم امسح التوكن |
| 403 `PROVIDER_NOT_VERIFIED` | خاصة بلوحات المزوّدين، لا تظهر للمريض |
| 409 `SLOT_UNAVAILABLE` | «حجز موعد آخر، هذا الموعد لم يعد متاحاً» |
| 409 `OUT_OF_STOCK` | «الكمية تغيّرت، حدّث الصفحة» |
| 429 | «محاولات كثيرة، انتظر قليلاً» |
| 500 | «حدث خطأ غير متوقع» مع زر إعادة المحاولة |
| انقطاع الشبكة | «تحقق من الاتصال» مع إعادة محاولة يدوية |

لا تعرض `error.toString()` الخام. استخدم `error.message` العربي من الخادم.

## 11. خطة الترحيل التدريجي

1. أضف `ApiClient` و`SessionStore` دون تغيير الشاشات.
2. استبدل مصادر بيانات بحث الأطباء فقط.
3. اربط تفاصيل الطبيب والمواعيد.
4. اربط الحجز وأضف شاشة الدخول.
5. استبدل بحث الأدوية والتفاصيل.
6. أضف طلب الدواء و«طلباتي».
7. أضف الإشعارات وعدّادها.
8. أبقِ `demo_data.dart` كبيانات احتياطية عند فشل الشبكة في وضع العرض فقط.
9. اختبر على محاكي وجهاز حقيقي.

## 12. ما لا يجب فعله

- لا تضع توكن المدير أو كلمات مرور العرض داخل التطبيق.
- لا تستدعِ `/api/admin/*` أو `/api/clinic/*` من تطبيق المريض.
- لا تعتمد على `demo_data` في قرار حجز حقيقي.
- لا تفعّل `usesCleartextTraffic` في الإنتاج.
- لا تخزّن بيانات مرضى في `shared_preferences` غير المشفرة.
- لا تفترض أن الحجز مؤكد؛ انتظر تأكيد العيادة.
- لا تعِد إرسال طلب بمبلغ/كمية مختلفة بنفس `clientRequestId`.

## 13. الاختبار المقترح بعد الربط

```bash
flutter pub get
flutter analyze
flutter test
flutter run
```

سيناريوهات يدوية:

- تسجيل مريض جديد ثم دخول.
- بحث طبيب وفتح موعد وحجزه، ثم ظهوره في «حجوزاتي».
- محاولة حجز الموعد نفسه من حساب آخر → رسالة تعارض.
- إلغاء الحجز ثم عودة الموعد للظهور.
- بحث دواء وطلب كمية، ثم رؤية الطلب في «طلباتي».
- إيقاف الخادم → رسالة شبكة واضحة، لا شاشة بيضاء.
- انتهاء الجلسة → تحويل إلى الدخول دون فقدان واضح للسياق.
