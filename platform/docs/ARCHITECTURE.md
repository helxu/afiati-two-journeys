# المعمارية

## نظرة عامة

```text
┌──────────────────────────────────────────────────────────────┐
│                       المتصفح / الهاتف                       │
│  SPA عربية RTL — web/index.html + ES Modules + CSS محلي      │
│  hash router → views → api.js → fetch('/api/...')            │
└──────────────────────────────┬───────────────────────────────┘
                               │ HTTP/JSON + Bearer
┌──────────────────────────────▼───────────────────────────────┐
│                    خادم Node.js واحد                         │
│  app.js: أمان + CORS + توجيه + ملفات ثابتة + أخطاء            │
│  security.js: PBKDF2 + جلسات + تدقيق + إشعارات + حد معدل     │
│  routes/*: auth public patient clinic pharmacy admin          │
│  domain.js: استعلامات المجال + معاملات الحجز والمخزون          │
│  db.js + schema.sql: SQLite مدمجة عبر node:sqlite            │
└──────────────────────────────┬───────────────────────────────┘
                               │
                 server/data/afiati.sqlite
```

خادم واحد بلا اعتماديات خارجية. هذا قرار متعمد ليبقى التشغيل ممكناً على هاتف أو جهاز صغير، وليكون العرض التجريبي قابلاً للنقل.

## طبقات الخادم

| الملف | المسؤولية |
| --- | --- |
| `config.js` | قراءة البيئة، المسارات، الحدود، CORS، المنطقة الزمنية |
| `util.js` | أخطاء HTTP، تحقق النصوص والأرقام والهواتف، تطبيع العربية، ترقيم، JSON |
| `security.js` | PBKDF2، مقارنة آمنة، جلسات، تدقيق، إشعارات، حد معدل في الذاكرة |
| `db.js` | فتح SQLite، تطبيق المخطط، معاملات `BEGIN IMMEDIATE` |
| `domain.js` | استعلامات الحجز والدواء، состояния المواعيد والمخزون، `getMePayload` |
| `seed.js` | بيانات عرض متسقة وقابلة لإعادة الزرع |
| `app.js` | دورة الطلب، التوجيه، الأدوار، الملفات الثابتة، الرؤوس، الأخطاء |
| `server.js` | التشغيل، الإغلاق الآمن، نسخ احتياطي دوري اختياري |
| `routes/*` | نقاط النهاية فقط؛ المنطق المشترك في `domain.js` و`security.js` |

## دورة الطلب

```text
1. إنشاء requestId + رؤوس أمنية + CORS
2. OPTIONS؟ → 204
3. ليس /api؟ → ملف ثابت أو index.html أو 404
4. حد معدل عام (600/دقيقة/IP)
5. /api/health → استجابة مباشرة
6. مطابقة method + path وتفكيك :params
7. auth؟ → توكن ← hash ← جلسة غير منتهية وغير ملغاة ← مستخدم active
8. roles؟ → تحقق الدور
9. قراءة JSON ضمن الحد
10. تنفيذ handler داخل try
11. HttpError → رمز عربي مناسب؛ قيود SQLite → 409؛ غير ذلك → 500
12. تسجيل الطلب مع المدة ورقم الطلب
```

## نموذج البيانات

```text
users 1──1 clinics 1──* doctors 1──* doctor_slots 1──1 bookings
  │                └────────────────────── bookings
  │ 1──1 pharmacies 1──* pharmacy_offers 1──* reservations
  │                                └── medicines 1──* pharmacy_offers
  ├──* sessions
  ├──* notifications
  └──* audit_logs (actor, SET NULL)
```

### الجداول

| الجدول | الغرض | قيود مهمة |
| --- | --- | --- |
| `users` | كل الحسابات | هاتف فريد، دور محدود، حالة active/suspended |
| `sessions` | جلسات Bearer | `token_hash` فريد، انتهاء، إلغاء |
| `clinics` | ملفات العيادات | مستخدم فريد، ترخيص فريد، حالة تحقق |
| `doctors` | أطباء العيادة | حذف تتابعي مع العيادة، إيقاف بدل حذف |
| `doctor_slots` | مواعيد | فريد (طبيب، تاريخ، وقت)، open/booked/closed |
| `bookings` | حجوزات | رقم عام فريد، منع تكرار لكل مريض |
| `medicines` | كتالوج الأدوية | باركود فريد اختياري، نشط/غير نشط |
| `pharmacies` | ملفات الصيدليات | مستخدم فريد، ترخيص فريد، حالة تحقق |
| `pharmacy_offers` | سعر ومخزون | فريد (صيدلية، دواء)، كمية ≥ 0 |
| `reservations` | طلبات الدواء | رقم عام فريد، انتهاء، منع تكرار |
| `notifications` | إشعارات داخلية | مستخدم + قراءة + وقت |
| `audit_logs` | تدقيق | فاعل/دور/إجراء/كيان/تفاصيل/IP |

كل الأوقات نصوص ISO 8601 UTC. تواريخ المواعيد `YYYY-MM-DD` وأوقاتها `HH:MM` محلية حسب `APP_TIMEZONE`.

### فهارس حاسمة

- `(patient_user_id, client_request_id)` فريد جزئي للحجوزات والطلبات.
- `(doctor_id, slot_date, slot_time)` فريد للمواعيد.
- `(pharmacy_id, medicine_id)` فريد للعروض.
- فهارس حالة/تاريخ للقوائم ولوحات التحكم.
- `(status, expires_at)` لتنظيف الطلبات المنتهية.

## المعاملات والسباق

### حجز موعد

```text
withTransaction:
  إن كان clientRequestId مكرراً → أعد الحجز السابق
  اقرأ الموعد مع حالة الطبيب والعيادة
  تحقق: open + طبيب نشط + عيادة verified + تاريخ غير ماضٍ
  UPDATE slot SET status='booked' WHERE id=? AND status='open'
  إن لم يتغير صف → 409 (سباق)
  INSERT booking pending
  إشعارات + تدقيق
COMMIT
```

التحقق من تغيّر الصف هو القفل الفعلي. لا يمكن لمريضين حجز الموعد نفسه.

### طلب دواء

```text
withTransaction:
  إعادة الطلب المكرر إن وجد
  اقرأ العرض + حالة الصيدلية + نشاط الدواء
  تحقق الكمية
  UPDATE offer SET quantity = quantity - ?
  INSERT reservation pending + expires_at = now + 24h
  إشعارات + تدقيق
COMMIT
```

الإلغاء والرفض والانتهاء تستدعي `restoreOfferStock` داخل معاملة. الحالة تُشتق من الكمية عبر `setOfferStock`، فلا تتناقض الحالة مع الرقم.

### انتهاء الطلبات

`expireReservations` تعمل عند الإقلاع وكل 60 ثانية. تنتقل `pending|confirmed|ready` المنتهية إلى `expired`، وتعيد المخزون، وتشعر الطرفين.

## الأدوار والتحقق

| الدور | يستطيع | لا يستطيع |
| --- | --- | --- |
| `patient` | البحث، الحجز، الطلب، إلغاء ما يملكه، إشعاراته | رؤية بيانات غيره أو دخول لوحات المزوّدين |
| `clinic` | ملفه، أطباؤه، مواعيده، حجوزاته | رؤية عيادة أخرى أو طلبات دواء |
| `pharmacy` | ملفه، عروضه، طلباته | رؤية صيدلية أخرى أو حجوزات الأطباء |
| `admin` | كل المنشآت والمستخدمين والسجلات والكتالوج | لا يمارس حجزاً كمريض بنفس الحساب |

التحقق من الملكية يتم في الاستعلام نفسه: `WHERE clinic_id = ?` أو `WHERE patient_user_id = ?`. لا يكفي فحص الدور.

العيادة/الصيدلية غير الموثقة:

- لا تظهر في `/api/public/*`.
- لا تستطيع إدارة الأطباء/المواعيد/العروض/الطلبات.
- تستطيع عرض ملفها وتعديله وإعادة إرسال الطلب.

## الواجهة

### التقسيم

| الملف | المحتوى |
| --- | --- |
| `api.js` | `fetch`، توكن في `localStorage`، `ApiError`، مسح الجلسة عند 401 |
| `lib.js` | هروب HTML، تنسيق سعر/تاريخ، شرائح حالة، بحث/فرز آمن |
| `views.js` | صفحة الدخول/التسجيل، التخطيط والشريط الجانبي، واجهات المريض والإشعارات والحساب |
| `views-provider.js` | لوحات العيادة والصيدلية وجداولها ونماذجها |
| `views-admin.js` | لوحات الإدارة والتحقق والمستخدمين والسجلات والكتالوج |
| `app.js` | hash router، حراسة الأدوار، تحميل البيانات، النماذج، الإجراءات، التنبيهات |
| `index.html` | `#app` و`#toast`، تحميل `app.js` كنمط module |
| `styles.css` | RTL، Cairo محلي، استجابة كاملة، بطاقات/جداول/نماذج/توست |

### التوجيه

```text
#/login  #/register
#/patient
#/patient/doctors?q=&specialty=&city=
#/patient/doctors/:id
#/patient/book/:doctorId/:slotId
#/patient/bookings
#/patient/medicines?q=
#/patient/medicines/:id
#/patient/reserve/:medicineId/:offerId
#/patient/reservations
#/clinic  #/clinic/doctors  #/clinic/doctors/new  #/clinic/doctors/:id
#/clinic/slots  #/clinic/bookings  #/clinic/bookings/:id  #/clinic/profile
#/pharmacy  #/pharmacy/offers  #/pharmacy/offers/new  #/pharmacy/offers/:id
#/pharmacy/reservations  #/pharmacy/profile
#/admin  #/admin/providers  #/admin/users  #/admin/bookings
#/admin/reservations  #/admin/audit  #/admin/medicines  #/admin/medicines/new
#/account  #/notifications
```

`loadRoute` يتحقق من الدور قبل جلب البيانات، ويمنع مزوّداً غير موثق من مغادرة ملفه. كل تحميل يحمل `loadSeq` لمنع استجابة قديمة من الكتابة فوق الأحدث.

### الأمان في الواجهة

- كل النصوص القادمة من API تمر عبر `escapeHtml` قبل الإدراج.
- لا `innerHTML` لمحتوى مستخدم خام.
- لا مفاتيح أو أسرار في الواجهة.
- `CSP` يمنع السكربتات المضمنة والاتصالات الخارجية.
- الخطوط محلية، بلا Google Fonts.

## قرارات ونقاط تمديد

| القرار | السبب | التمديد المقترح |
| --- | --- | --- |
| SQLite | صفر إعداد، مناسب لهاتف/عرض | PostgreSQL + migrations عند التوسع |
| بلا إطار واجهة | حجم صغير وسرعة تحميل | React/Vue/Svelte عند تعقيد الشاشات |
| توكن في localStorage | بساطة العرض | HttpOnly cookie + CSRF عند الإنتاج |
| حد معدل في الذاكرة | بلا Redis | Redis أو حد على الوكيل |
| إشعارات داخلية | بلا مزوّدين | SMS/بريد/Web Push عبر outbox |
| تحقق يدوي | لا رفع مستندات | تخزين كائنات + مراجعة مستندات |
| SPA hash | لا يحتاج إعداد خادم | history API + fallback |
| بلا مدفوعات | خارج النطاق | مزوّد دفع + فواتير + تسوية |

## مسار التوسع إلى الإنتاج

1. PostgreSQL + migrations ونسخ احتياطي PITR.
2. HTTPS إجباري وكوكيز HttpOnly وآلية CSRF.
3. تخزين جلسات/حدود مشترك (Redis).
4. رفع مستندات التراخيص ومراجعة بشرية موثقة.
5. سجلات منظمة ومراقبة وأخطاء (OpenTelemetry/Sentry).
6. اختبارات متصفح واختبارات حمل.
7. فصل خدمات الإشعارات والدفع والمهام الدورية.
8. سياسة خصوصية وموافقة واحتفاظ وأرشفة، ومراجعة قانونية.
