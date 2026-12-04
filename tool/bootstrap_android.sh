#!/usr/bin/env bash
# يُنشئ مجلد android/ عند غيابه، ثم يضبط اسم التطبيق العربي وصلاحية الإنترنت.
# يُستخدم محلياً وفي GitHub Actions. آمن للتشغيل أكثر من مرة.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [ -d android ]; then
  echo "android/ موجود مسبقاً — لا حاجة لتوليده."
  exit 0
fi

if ! command -v flutter >/dev/null 2>&1; then
  echo "خطأ: flutter غير مثبت أو غير موجود في PATH." >&2
  exit 1
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

echo "توليد هيكل Android في $tmp ..."
flutter create \
  --org com.afiati \
  --project-name afiati_two_journeys \
  --platforms=android \
  --no-pub \
  "$tmp" >/dev/null

cp -R "$tmp/android" .
if [ -f "$tmp/.metadata" ]; then
  cp "$tmp/.metadata" .
fi

manifest="android/app/src/main/AndroidManifest.xml"

# اسم التطبيق كما يظهر على الهاتف.
sed -i 's/android:label="afiati_two_journeys"/android:label="عافيتي"/' "$manifest"

# صلاحية الإنترنت مطلوبة للاتصال بالـ API لاحقاً.
if ! grep -q 'android.permission.INTERNET' "$manifest"; then
  sed -i '/<application/i\    <uses-permission android:name="android.permission.INTERNET" />' "$manifest"
fi

# يسمح بـ HTTP أثناء البيتا/الاختبار المحلي (127.0.0.1 / LAN). يقيّد لاحقاً قبل الإصدار العام.
if ! grep -q 'android:usesCleartextTraffic' "$manifest"; then
  sed -i 's/<application/<application android:usesCleartextTraffic="true"/' "$manifest"
fi

echo "تم تجهيز android/ بنجاح."
echo "applicationId: com.afiati.afiati_two_journeys"
