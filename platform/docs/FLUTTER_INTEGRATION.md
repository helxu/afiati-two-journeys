# ربط تطبيق Flutter بالمنصة

> الحالة: **مُنفَّذ للحجز والمصادقة.** تطبيق `afiati_two_journeys/` يقرأ الكتالوج العام من الخادم عند ضبط `API_BASE_URL`، ويسجّل دخول المريض، ويعرض مواعيد الطبيب الحقيقية، وينشئ الحجز ويتابعه ويلغيه. عند غياب العنوان أو فشل الاتصال يبقى وضع البيانات التجريبية الآمن.

## 1. الاعتماديات

```yaml
dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.2
  shared_preferences: 2.3.2
```

`shared_preferences` تحفظ جلسة المريض بين مرات فتح التطبيق في بيتا عدن. **قبل الإصدار العام** يجب استبدالها بتخزين مشفّر (Android Keystore / `flutter_secure_storage`) لأن التوكن بيانات اعتماد.

## 2. عنوان الخادم

| بيئة التشغيل | العنوان |
| --- | --- |
| محاكي Android | `http://10.0.2.2:9000` |
| جهاز Android حقيقي والخادم على نفس الجهاز | `http://127.0.0.1:9000` |
| جهاز حقيقي والخادم على حاسوب في الشبكة | `http://<IP-الحاسوب>:9000` |
| إنتاج | `https://api.example.com` |

أمثلة البناء:

```bash
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:9000

flutter build apk --release \
  --dart-define=API_BASE_URL=https://api.example.com
```

نسخة `afiati-aden-beta-local-api.apk` في CI مبنية بـ:

```text
API_BASE_URL=http://127.0.0.1:9000
```

وتحتاج تشغيل الخادم محلياً:

```bash
cd platform
npm start
```

`tool/bootstrap_android.sh` يضيف `android:usesCleartextTraffic="true"` لبيتا HTTP. الإنتاج يجب أن يكون HTTPS فقط.

## 3. البنية الحالية

```text
lib/
  api/
    api_client.dart       GET/POST + Authorization + تحليل أخطاء الخادم
    adapters.dart         تحويل JSON إلى نماذج التطبيق
  auth/
    session_store.dart    حفظ/استعادة/مسح جلسة المريض
  screens/
    auth_screen.dart      تسجيل دخول/إنشاء حساب مريض
    account_screen.dart   بيانات الحساب وتسجيل الخروج
  app_state.dart          الجلسة + الكتالوج + الحجوزات + AppScope
```

### تدفق الحجز الحقيقي

```text
الرئيسية → حسابي/دخول (عند الحاجة)
        → بحث الأطباء (GET /api/public/doctors)
        → ملف الطبيب + المواعيد (GET /api/public/doctors/{id})
        → اختيار slot
        → تسجيل دخول/إنشاء حساب (POST /api/auth/login أو /api/auth/register/patient)
        → إنشاء الحجز (POST /api/patient/bookings)
        → شاشة النجاح + «حجوزاتي»
        → إلغاء اختياري (POST /api/patient/bookings/{id}/cancel)
```

### المسارات المستخدمة

| الطريقة | المسار | الغرض |
| --- | --- | --- |
| GET | `/api/public/doctors` | قائمة الأطباء |
| GET | `/api/public/doctors/{id}` | تفاصيل الطبيب + المواعيد المتاحة |
| GET | `/api/public/medicines` | كتالوج الأدوية |
| POST | `/api/auth/login` | دخول مريض |
| POST | `/api/auth/register/patient` | إنشاء حساب مريض |
| GET | `/api/auth/me` | بيانات الجلسة الحالية |
| POST | `/api/auth/logout` | إنهاء الجلسة |
| GET | `/api/patient/bookings` | حجوزات المريض |
| POST | `/api/patient/bookings` | إنشاء حجز من `slotId` |
| POST | `/api/patient/bookings/{id}/cancel` | إلغاء حجز |

كل مسارات المريض تتطلب:

```http
Authorization: Bearer <token>
```

وإنشاء الحجز يرسل:

```json
{
  "slotId": 29,
  "patientName": "أحمد علي",
  "phone": "733333333",
  "clientRequestId": "bk-1764864000000000"
}
```

`clientRequestId` يمنع تكرار الحجز عند إعادة المحاولة.

## 4. حساب تجريبي

```text
الهاتف: 733333333
كلمة المرور: Patient#2026
```

حساب بيانات تجريبية على الخادم، وليس حساب مريض حقيقي.

## 5. سلوك الفشل

- بلا `API_BASE_URL`: الكتالوج والحجز التجريبيان المحليان كما كانا.
- فشل تحميل الكتالوج: يبقى الكتالوج التجريبي، وتظهر رسالة خطأ غير معطِّلة.
- فشل تحميل مواعيد الطبيب: زر الحجز معطّل مع «إعادة المحاولة».
- انتهاء الجلسة (401): تُمسح الجلسة المحلية ويُطلب تسجيل الدخول من جديد.
- تعارض الموعد (409): تظهر رسالة الخادم العربية، ويُحدَّث الاختيار.
- انقطاع الشبكة: رسالة واضحة مع إمكانية إعادة المحاولة.

## 6. حدود بيتا عدن الحالية

- البيانات في الخادم التجريبي ليست بيانات عدن الحقيقية بعد.
- لا توجد إشعارات Push؛ حالة الحجز تظهر عند فتح «حجوزاتي» أو السحب للتحديث.
- التوكن محفوظ في SharedPreferences مؤقتاً.
- المفضلة ومحفوظات الأدوية ما زالت محلية داخل الجلسة.
- التطبيق المثبت لا يتحدّث تلقائياً؛ كل تغيير يحتاج APK جديد وتثبيتاً يدوياً.

## 7. الخطوة التالية

1. نشر الخادم بعنوان عام وHTTPS ونسخ احتياطي.
2. إدخال 3 عيادات و4 صيدليات حقيقية في عدن مع مواعيدها.
3. بناء APK جديد بعنوان الخادم العام وتثبيته يدوياً.
4. اختبار رحلة الحجز على الهاتف، ثم بدء بيتا 50–100 مستخدم.
