# GitHub Actions — بناء عافيتي وتشغيله

هذا المستند يشرح كيف يُبنى التطبيق ويُختبر تلقائياً على GitHub، وكيف تحصل على APK قابل للتثبيت على هاتف أندرويد.

## ما الذي يعمل تلقائياً؟

عند كل `push` أو `pull request`:

| Workflow | ماذا يفعل | الناتج |
|---|---|---|
| `Flutter CI / Analyze` | `flutter pub get` ثم `flutter analyze` | تقرير أخطاء وملاحظات |
| `Flutter CI / Tests` | `flutter test` | نتيجة اختبارات المنطق والواجهة |
| `Flutter CI / Build APK` | يولّد `android/` ثم `flutter build apk --release` | ملف APK قابل للتحميل |
| `Platform CI` | `npm run check` و`npm test` و`npm run reset` للخادم | التحقق من سلامة المنصة |

المهام الثلاث في `Flutter CI` تعمل بالتوازي. مهمة بناء APK مستقلة عمداً: حتى لو فشل التحليل أو الاختبارات، يبقى لديك APK للتجربة على الجهاز.

## كيف تحصل على APK؟

1. افتح المستودع على GitHub.
2. تبويب **Actions**.
3. اختر **Flutter CI** ثم آخر تشغيل ناجح جزئياً على الأقل.
4. في أسفل صفحة التشغيل، قسم **Artifacts**.
5. حمّل `afiati-aden-beta` (ملف مضغوط بداخله `afiati-aden-beta.apk`).
6. فك الضغط على الهاتف، واسمح بتثبيت التطبيقات من هذا المصدر، ثم ثبّت.

> APK الحالي يُوقّع بمفتاح التطوير الافتراضي. هذا مقبول للتجربة المغلقة، **وليس** للنشر على Google Play.

## أول تشغيل: توقّع أخطاء

هذه أول مرة يُشغَّل فيها `flutter analyze` و`flutter test` فعلياً. من المرجّح ظهور أخطاء أو تحذيرات لم تظهر في الفحص النصي السابق. هذا طبيعي ومطلوب:

1. افتح سجل المهمة الفاشلة.
2. أصلح الأخطاء في الكود.
3. ادفع التعديل.
4. أعد التشغيل حتى يصبح التحليل والاختبار أخضر.

لا تُخفِ الأخطاء بتعطيل القواعد أو حذف الاختبارات.

## إعداد المستودع لأول مرة

إذا لم يكن المستودع موجوداً بعد:

```bash
# من داخل مجلد afiati_two_journeys
git init -b main
git add .
git commit -m "Initial AFIATI two-journeys app with CI"
git remote add origin https://github.com/<owner>/afiati-two-journeys.git
git push -u origin main
```

يفضّل أن يكون المستودع **خاصاً (Private)** لأنه يحتوي منتجاً صحياً قيد التطوير.

## الأسرار (Secrets) — لاحقاً فقط

لا يحتاج البناء الحالي أي أسرار. عند الوصول إلى نسخة موقّعة للإنتاج أضف في
**Settings → Secrets and variables → Actions**:

| الاسم | الاستخدام |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | ملف keystore مشفّر بـ base64 |
| `ANDROID_KEYSTORE_PASSWORD` | كلمة مرور الـ keystore |
| `ANDROID_KEY_ALIAS` | اسم المفتاح |
| `ANDROID_KEY_PASSWORD` | كلمة مرور المفتاح |

عندها يُعدَّل `android/app/build.gradle` لاستخدام توقيع الإنتاج، ويُبنى `appbundle` للنشر.

## متغيرات البيئة في التطبيق

عند ربط الـ API لاحقاً، مرّر عنوان الخادم وقت البناء بدلاً من كتابته في الكود:

```bash
flutter build apk --release --dart-define=API_BASE_URL=https://api.example.com
```

وفي GitHub Actions أضفه كـ `env` أو `secret`. لا تضع عنواناً محلياً في نسخة الإنتاج.

## حدود الخطة الحالية

- البناء على GitHub يستخدم **بيانات تجريبية محلية** حتى تُنجز المرحلة 1 (ربط API).
- لا يوجد توقيع إنتاج ولا نشر على المتجر بعد.
- لا تُرفع قاعدة بيانات حقيقية أو بيانات مرضى إلى المستودع.
- iOS غير مشمول في هذه المرحلة.

## التكلفة والوقت

- المستودع العام: دقائق Actions مجانية.
- المستودع الخاص: تُحسب من حصة الحساب (2000 دقيقة/شهر في الخطة المجانية عادةً).
- كل تشغيل كامل (تحليل + اختبار + APK) يستغرق تقريباً 5–10 دقائق.

## التحقق المحلي قبل الدفع

على جهاز فيه Flutter:

```bash
cd afiati_two_journeys
bash tool/bootstrap_android.sh
flutter pub get
flutter analyze
flutter test
flutter build apk --release
```

هذه نفس الخطوات التي تنفّذها GitHub Actions، لذا أي نجاح محلي يجب أن ينجح هناك والعكس، مع فارق إصدار Flutter المثبّت `3.24.5`.
