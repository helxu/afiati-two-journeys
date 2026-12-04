# واجهة برمجة عافيتي (API)

الخادم HTTP واحد، بلا اعتماديات، ويقدّم JSON تحت `/api/` والواجهة الثابتة من الجذر.

- العنوان المحلي: `http://127.0.0.1:9000`
- الترميز: `application/json; charset=utf-8`
- التوقيت: ISO 8601 بتوقيت UTC
- العملة: أرقام صحيحة بالريال اليمني التجريبي (لا كسور)
- كل البيانات تجريبية.

## الاتفاقيات

### المصادقة

كل مسار محمي يحتاج ترويسة:

```http
Authorization: Bearer <token>
```

التوكن يُصدر من التسجيل أو الدخول، ويُخزَّن في قاعدة البيانات **مُجزَّأً** (SHA-256)، ولا يمكن استرجاعه بعد إنشائه. عمره الافتراضي 7 أيام، ويمكن إبطاله بتسجيل الخروج أو تغيير كلمة المرور أو إيقاف المستخدم.

### غلاف الاستجابة

```json
{
  "data": {},
  "requestId": "2e1f..."
}
```

القوائم تضيف:

```json
{
  "data": [],
  "total": 12,
  "limit": 50,
  "offset": 0,
  "requestId": "..."
}
```

### الأخطاء

```json
{
  "error": {
    "code": "VALIDATION",
    "message": "رسالة عربية مناسبة للعرض",
    "details": {}
  },
  "requestId": "..."
}
```

| HTTP | الرمز | المعنى |
| --- | --- | --- |
| 400 | `VALIDATION`, `WEAK_PASSWORD`, `BAD_PATH` | مدخل غير صالح |
| 401 | `UNAUTHORIZED`, `INVALID_CREDENTIALS` | لا جلسة أو بيانات دخول خاطئة |
| 403 | `FORBIDDEN`, `PROVIDER_NOT_VERIFIED` | الدور أو حالة المنشأة لا تسمح |
| 404 | `NOT_FOUND`, `CLINIC_NOT_FOUND` | المورد غير موجود أو لا تملكه |
| 409 | `PHONE_TAKEN`, `LICENSE_TAKEN`, `SLOT_UNAVAILABLE`, `OUT_OF_STOCK`, `INVALID_STATE`, `CONFLICT` | تعارض حالة أو تكرار |
| 429 | `RATE_LIMITED` | تجاوز حد المحاولات؛ راجع `Retry-After` |
| 500 | `INTERNAL_ERROR` | خطأ غير متوقع |

### الترقيم

`limit` افتراضي 50 وأقصى 100 لمعظم القوائم (200 في الإدارة)، و`offset` يبدأ من 0.

### منع التكرار (Idempotency)

إنشاء الحجز أو طلب الدواء يقبل `clientRequestId` نصياً حتى 100 حرف. إعادة الإرسال بنفس القيمة ونفس المستخدم تعيد السجل نفسه مع `replayed: true` بدلاً من إنشاء نسخة ثانية.

```json
{
  "slotId": 12,
  "patientName": "أحمد علي",
  "phone": "733333333",
  "clientRequestId": "c0a8...-uuid"
}
```

### تحديد المعدل

- 600 طلب/دقيقة لكل IP على كل `/api/`.
- 10 محاولات دخول/15 دقيقة لكل IP + هاتف.
- 5 تسجيلات/ساعة لكل IP.

### الترويسات الأمنية

كل استجابة تحمل `X-Request-Id` و`X-Content-Type-Options` و`X-Frame-Options` و`Content-Security-Policy` وغيرها. `CORS` مقصور على `CORS_ORIGINS`. راجع `SECURITY.md`.

---

## الصحة والعام

### `GET /api/health`

عام. يعيد `{ ok, service, time, demoMode }`.

### `GET /api/public/meta`

عام. التخصصات والمدن المتاحة من الأطباء النشطين في عيادات موثقة.

```json
{
  "specialties": ["باطنة", "قلب"],
  "cities": ["عدن", "تعز"],
  "pharmacyCities": ["تعز", "عدن", "صنعاء"],
  "demo": true,
  "notice": "كل البيانات تجريبية للعرض فقط."
}
```

### `GET /api/public/doctors`

عام. يعيد الأطباء النشطين في عيادات `verified` فقط.

| معامل | القيمة |
| --- | --- |
| `q` | بحث في الاسم والتخصص والمدينة والمنطقة والسيرة واسم العيادة |
| `specialty` | تخصص أو `الكل` |
| `city` | مدينة أو `الكل` |
| `limit`, `offset` | ترقيم |

كل طبيب في القائمة يحمل `nextSlot` و`openSlotCount` لمواعيد 14 يوماً.

### `GET /api/public/doctors/:id`

عام. تفاصيل الطبيب مع قائمة `slots` المتاحة (21 يوماً افتراضياً). غير المتاح أو غير الموثق يعيد 404.

### `GET /api/public/medicines`

عام. أدوية نشطة فقط، مع الصيدليات الموثقة التي لديها كمية متاحة.

| معامل | القيمة |
| --- | --- |
| `q` | الاسم التجاري، المادة الفعالة، الشكل، التركيز، الشركة، اسم الصيدلية، المدينة، المنطقة |
| `city` | يقصر العروض على مدينة معينة |
| `limit`, `offset` | ترقيم |

```json
{
  "data": [{
    "id": 4,
    "name": "أملوديبين 5 مج",
    "generic": "Amlodipine",
    "form": "أقراص",
    "strength": "5 مج",
    "company": "شركة دواء تجريبية",
    "barcode": "100000000004",
    "offerCount": 2,
    "minPrice": 1750,
    "maxPrice": 1800,
    "inStock": true,
    "pharmacies": [
      { "id": 4, "name": "صيدلية الأمل", "city": "تعز", "area": "الحوبان" }
    ]
  }]
}
```

### `GET /api/public/medicines/:id`

عام. تفاصيل الدواء مع `offers` الكاملة (السعر، الكمية، الصيدلية، العنوان) و`minPrice` و`maxPrice` و`inStock`.

---

## المصادقة

### `POST /api/auth/register/patient`

```json
{
  "name": "أحمد علي",
  "phone": "733333333",
  "password": "Patient#2026"
}
```

ينشئ مستخدم `patient` وجلسة. يعيد 201 مع `token` و`expiresAt` و`user` و`session` و`unreadNotifications`.

### `POST /api/auth/register/provider`

```json
{
  "role": "clinic",
  "name": "مدير العيادة",
  "providerName": "عيادة النور",
  "phone": "711111119",
  "password": "Clinic#2026",
  "city": "عدن",
  "area": "المنصورة",
  "address": "شارع الرئيسي",
  "licenseNumber": "CL-1001",
  "description": "عيادة عامة"
}
```

`role` إما `clinic` أو `pharmacy`. المنشأة تبدأ `pending`، ويُشعر المديرون. لا وصول تشغيلي قبل التحقق.

### `POST /api/auth/login`

```json
{ "phone": "733333333", "password": "Patient#2026" }
```

يعيد 200 مع نفس شكل التسجيل. بيانات خاطئة = 401، حساب موقوف = 403 بعد التحقق.

### `POST /api/auth/logout`

محمي. يبطل الجلسة الحالية. يعيد `{ ok: true }`.

### `GET /api/auth/me`

محمي. يعيد المستخدم والمنشأة (للمزوّد) وعدد الإشعارات غير المقروءة.

### `POST /api/auth/change-password`

محمي.

```json
{ "currentPassword": "Old#2026", "newPassword": "New#2026" }
```

يتحقق من قوة الكلمة، يحدّث الهاش، ويبطل كل الجلسات الأخرى.

---

## المريض

كل مسارات المريض تتطلب دور `patient`.

### `GET /api/patient/profile`

بيانات الحساب الأساسية.

### `PATCH /api/patient/profile`

```json
{ "name": "أحمد علي محمد" }
```

### `GET /api/patient/bookings?status=&limit=&offset=`

حجوزات المريض فقط، الأحدث أولاً.

### `GET /api/patient/bookings/:id`

حجز يملكه المريض، وإلا 404.

### `POST /api/patient/bookings`

```json
{
  "slotId": 25,
  "patientName": "أحمد علي",
  "phone": "733333333",
  "clientRequestId": "اختياري"
}
```

- يتحقق أن الموعد `open`، والطبيب نشط، والعيادة موثقة، والتاريخ ليس ماضياً.
- يقفل الموعد داخل معاملة، ثم ينشئ الحجز `pending` ورقم `AF-YYYYMMDD-XXXX`.
- يُشعر العيادة والمريض، ويسجل التدقيق.
- 201 عند الإنشاء، 200 عند إعادة الطلب نفسه، 409 إذا حُجز الموعد.

### `POST /api/patient/bookings/:id/cancel`

يلغي حجزاً `pending` أو `confirmed`، يعيد الموعد `open`، ويشعر العيادة.

### `GET /api/patient/reservations?status=&limit=&offset=`

طلبات الدواء للمريض.

### `GET /api/patient/reservations/:id`

طلب يملكه المريض.

### `POST /api/patient/reservations`

```json
{
  "offerId": 10,
  "quantity": 2,
  "patientName": "أحمد علي",
  "phone": "733333333",
  "note": "اختياري",
  "clientRequestId": "اختياري"
}
```

- الكمية 1..5.
- الصيدلية `verified`، الدواء نشط، والكمية متوفرة.
- يخصم المخزون فوراً، ينشئ طلباً `pending` صالحاً 24 ساعة، ويُشعر الصيدلية والمريض.

### `POST /api/patient/reservations/:id/cancel`

يلغي `pending` أو `confirmed` أو `ready`، ويعيد الكمية للمخزون.

---

## العيادة

تتطلب دور `clinic` ومنشأة `verified` لكل المسارات ما عدا `GET/PATCH profile` و`resubmit`، حيث يمكن للمعلّق عرض ملفه وإعادة إرساله.

### `GET /api/clinic/profile`

بيانات المنشأة والحالة وسبب الرفض إن وجد.

### `PATCH /api/clinic/profile`

```json
{
  "name": "عيادة النور",
  "city": "عدن",
  "area": "المنصورة",
  "address": "شارع الرئيسي",
  "phone": "711111111",
  "description": "عيادة عامة"
}
```

### `POST /api/clinic/profile/resubmit`

للمنشآت `rejected` أو `pending`: يعيدها `pending` ويشعر الإدارة.

### `GET /api/clinic/stats`

أعداد الحجوزات حسب الحالة، مواعيد اليوم، إيراد الزيارات المكتملة، وعدد الأطباء النشطين.

### `GET /api/clinic/doctors`

أطباء العيادة.

### `POST /api/clinic/doctors`

```json
{
  "name": "د. أحمد محمد",
  "specialty": "قلب",
  "fee": 5000,
  "experience": 12,
  "days": "السبت – الخميس",
  "bio": "استشاري قلب.",
  "active": true
}
```

### `PATCH /api/clinic/doctors/:id`

تعديل جزئي لنفس الحقول. التحقق من ملكية الطبيب للعيادة.

### `DELETE /api/clinic/doctors/:id`

إيقاف الطبيب (`active = 0`) وإغلاق مواعيده المتاحة، لا حذفاً فعلياً.

### `GET /api/clinic/slots?doctorId=&date=`

مواعيد طبيب يملكه المستخدم. `doctorId` مطلوب.

### `POST /api/clinic/slots`

```json
{
  "doctorId": 1,
  "date": "2026-12-10",
  "times": ["09:00", "09:30", "10:00"]
}
```

ينشئ المتاح فقط، ويتجاهل المكرر، ويعيد `{ created: [], skipped: [] }`.

### `DELETE /api/clinic/slots/:id`

يحذف موعداً `open` فقط. الموعد المحجوز لا يُحذف.

### `GET /api/clinic/bookings?status=&doctorId=&date=&limit=&offset=`

حجوزات العيادة مع بيانات الطبيب والموعد.

### `GET /api/clinic/bookings/:id`

تفاصيل حجز + مواعيد بديلة للطبيب.

### `POST /api/clinic/bookings/:id/confirm`

`pending → confirmed`، ويشعر المريض.

### `POST /api/clinic/bookings/:id/reject`

```json
{ "reason": "الطبيب غير متاح" }
```

`pending|confirmed → rejected`، يعيد الموعد، ويشعر المريض.

### `POST /api/clinic/bookings/:id/reschedule`

```json
{ "slotId": 88 }
```

ينقل الحجز إلى موعد متاح للطبيب نفسه، يعيد القديم `open` ويحجز الجديد.

### `POST /api/clinic/bookings/:id/complete`

`confirmed → completed`.

### `POST /api/clinic/bookings/:id/no-show`

`confirmed → no_show`.

### `PATCH /api/clinic/bookings/:id/note`

```json
{ "note": "ملاحظة داخلية" }
```

ملاحظة داخلية لا تظهر للمريض.

---

## الصيدلية

تتطلب دور `pharmacy` ومنشأة `verified`، باستثناء الملف وإعادة الإرسال.

### `GET /api/pharmacy/profile`

### `PATCH /api/pharmacy/profile`

نفس حقول العيادة: `name`, `city`, `area`, `address`, `phone`, `description`.

### `POST /api/pharmacy/profile/resubmit`

### `GET /api/pharmacy/stats`

عدد العروض، نقص المخزون، الطلبات حسب الحالة، وقيمة الطلبات المكتملة.

### `GET /api/pharmacy/offers?q=&status=`

عروض الصيدلية مع اسم الدواء والمادة الفعالة والمخزون.

### `POST /api/pharmacy/offers`

```json
{ "medicineId": 1, "price": 1200, "quantity": 30 }
```

`price > 0`، `quantity >= 0`. لا يُسمح بعرضين لنفس الدواء؛ استخدم التعديل.

### `PATCH /api/pharmacy/offers/:id`

```json
{ "price": 1300, "quantity": 12 }
```

الحالة تُحسب من الكمية: `out_of_stock` عند 0، `low_stock` عند أقل من 5، وإلا `in_stock`.

### `DELETE /api/pharmacy/offers/:id`

إيقاف العرض (`out_of_stock` وكمية 0) وإخفاؤه من البحث.

### `GET /api/pharmacy/reservations?status=&limit=&offset=`

طلبات الصيدلية.

### `GET /api/pharmacy/reservations/:id`

### `POST /api/pharmacy/reservations/:id/confirm`

`pending → confirmed`.

### `POST /api/pharmacy/reservations/:id/ready`

`confirmed → ready`، ويشعر المريض بأن الطلب جاهز.

### `POST /api/pharmacy/reservations/:id/complete`

`ready → completed`.

### `POST /api/pharmacy/reservations/:id/reject`

```json
{ "reason": "الكمية غير متوفرة" }
```

`pending|confirmed|ready → rejected`، ويعيد الكمية للمخزون.

---

## الإدارة

كل المسارات تتطلب دور `admin`.

### `GET /api/admin/stats`

إحصاءات المستخدمين والمنشآت والحجوزات والطلبات والإيرادات التجريبية وعدد الأدوية وأحداث التدقيق.

### `GET /api/admin/providers?type=&status=&q=`

`type`: `all|clinic|pharmacy`. `status`: `pending|verified|rejected|suspended`. البحث في الاسم والمدينة والمنطقة والترخيص وهاتف المدير.

### `POST /api/admin/providers/:type/:id/verify`

`type`: `clinic|pharmacy`. يعتمد المنشأة، يضبط `verified_at` و`verified_by`، ويشعر صاحبها.

### `POST /api/admin/providers/:type/:id/reject`

```json
{ "reason": "الترخيص غير واضح" }
```

`→ rejected` مع سبب، ويشعر صاحبها.

### `POST /api/admin/providers/:type/:id/suspend`

```json
{ "reason": "شكوى متكررة" }
```

`→ suspended`، يخفي خدماتها من العام ويشعر صاحبها.

### `POST /api/admin/providers/:type/:id/restore`

`suspended|rejected → verified` ويشعر صاحبها.

### `GET /api/admin/users?role=&status=&q=`

بيانات المستخدمين بلا هاش كلمة المرور.

### `POST /api/admin/users/:id/suspend`

```json
{ "reason": "اختياري" }
```

يوقف المستخدم ويبطل كل جلساته. لا يمكن للمدير إيقاف نفسه.

### `POST /api/admin/users/:id/reactivate`

يعيد `active`.

### `GET /api/admin/bookings?status=&date=&q=`

كل الحجوزات مع بيانات المريض والعيادة والطبيب.

### `GET /api/admin/reservations?status=&q=`

كل طلبات الدواء.

### `GET /api/admin/audit?action=&actorRole=&limit=&offset=`

سجل التدقيق مع `detail` كـ JSON مفكوك.

### `GET /api/admin/medicines?q=`

كتالوج الأدوية كاملاً، بما فيه غير النشط.

### `POST /api/admin/medicines`

```json
{
  "name": "باراسيتامول 500 مج",
  "generic": "Paracetamol",
  "form": "أقراص",
  "strength": "500 مج",
  "company": "شركة تجريبية",
  "barcode": "100000000013",
  "active": true
}
```

### `PATCH /api/admin/medicines/:id`

تعديل جزئي. إيقاف الدواء (`active = false`) يخفيه من البحث ويمنع الطلبات الجديدة.

---

## الإشعارات

محمية لأي دور.

### `GET /api/notifications?unreadOnly=true&limit=50`

```json
{
  "data": [{
    "id": 1,
    "type": "booking_confirmed",
    "title": "تم تأكيد حجزك",
    "body": "...",
    "data": { "bookingId": 3 },
    "readAt": null,
    "createdAt": "2026-12-02T10:00:00.000Z"
  }],
  "unread": 1
}
```

### `GET /api/notifications/unread-count`

```json
{ "data": { "unread": 3 } }
```

### `POST /api/notifications/:id/read`

### `POST /api/notifications/read-all`

---

## أمثلة سريعة

```bash
BASE=http://127.0.0.1:9000

# دخول
TOKEN=$(curl -sS -X POST "$BASE/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"phone":"733333333","password":"Patient#2026"}' \
  | node -pe 'JSON.parse(fs.readFileSync(0)).token')

# بحث أطباء
curl -sS "$BASE/api/public/doctors?specialty=%D9%82%D9%84%D8%A8&city=%D8%B9%D8%AF%D9%86"

# حجوزاتي
curl -sS "$BASE/api/patient/bookings" -H "Authorization: Bearer $TOKEN"

# بحث دواء مع فلترة مدينة
curl -sS --get --data-urlencode 'q=باراسيتامول' --data-urlencode 'city=عدن' \
  "$BASE/api/public/medicines"
```

## ما لا توفره الواجهة

لا مدفوعات، لا رفع ملفات، لا SMS/بريد، لا WebSocket، لا تصدير PDF/CSV، لا وصفات طبية، ولا تكامل خارجي. جميعها خارج نطاق النسخة التجريبية.
