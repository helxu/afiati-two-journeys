import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const webDir = fileURLToPath(new URL('../../web/', import.meta.url));

function read(name) {
  return fs.readFileSync(path.join(webDir, name), 'utf8');
}

const viewSources = ['views.js', 'views-provider.js', 'views-admin.js']
  .map(read)
  .join('\n');
const appSource = read('app.js');

test('واجهة الويب — الملفات الأساسية والخطوط', () => {
  const html = read('index.html');
  const css = read('styles.css');
  assert.match(html, /id="app"/);
  assert.match(html, /id="toast"/);
  assert.match(html, /app\.js/);
  assert.match(html, /styles\.css/);
  assert.match(html, /dir="rtl"/);
  assert.match(html, /boot-note/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /\.btn-spinner/);
  assert.match(appSource, /function setBusy/);

  for (const font of ['cairo-400.ttf', 'cairo-600.ttf', 'cairo-700.ttf', 'cairo-800.ttf']) {
    const file = path.join(webDir, 'fonts', font);
    assert.ok(fs.existsSync(file), `الخط مفقود: ${font}`);
    assert.ok(fs.statSync(file).size > 10_000, `الخط صغير بشكل غير متوقع: ${font}`);
  }

  for (const module of ['api.js', 'lib.js', 'views.js', 'views-provider.js', 'views-admin.js', 'app.js']) {
    assert.ok(fs.existsSync(path.join(webDir, module)), `الوحدة مفقودة: ${module}`);
  }
});

test('واجهة الويب — كل زر إجراء له معالج', () => {
  const actions = [...new Set(
    [...viewSources.matchAll(/data-action="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((action) => !action.includes('${')),
  )];
  const handled = new Set(
    [...appSource.matchAll(/action === '([^']+)'/g)].map((match) => match[1]),
  );
  const missing = actions.filter((action) => !handled.has(action));
  assert.deepEqual(missing, [], `إجراءات بلا معالج: ${missing.join(', ')}`);
});

test('واجهة الويب — كل نموذج له معالج', () => {
  const forms = [...new Set(
    [...viewSources.matchAll(/data-form="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((name) => !name.includes('${')),
  )];
  const handled = new Set(
    [...appSource.matchAll(/formName === '([^']+)'/g)].map((match) => match[1]),
  );
  const missing = forms.filter((name) => !handled.has(name));
  assert.deepEqual(missing, [], `نماذج بلا معالج: ${missing.join(', ')}`);
});

test('واجهة الويب — عرض صفحات المريض الأساسية', async () => {
  const views = await import('../../web/views.js');
  const doctor = {
    id: 1,
    name: 'د. تجريبي',
    specialty: 'قلب',
    fee: 5000,
    experience: 10,
    rating: 4.8,
    days: 'السبت – الخميس',
    bio: 'طبيب تجريبي.',
    clinicId: 1,
    clinicName: 'عيادة تجريبية',
    city: 'عدن',
    area: 'المنصورة',
    clinicAddress: 'شارع تجريبي',
    clinicPhone: '711111111',
    nextSlot: null,
    openSlotCount: 0,
  };
  const search = views.doctorSearchView({
    meta: { specialties: ['قلب'], cities: ['عدن'] },
    doctors: [doctor],
    filters: { q: '', specialty: 'الكل', city: 'الكل' },
    total: 1,
  });
  assert.match(search, /د\. تجريبي/);
  assert.match(search, /عيادة تجريبية/);

  const auth = views.authPage('login');
  assert.match(auth, /تسجيل الدخول/);
  assert.match(auth, /data-form="login"/);

  const currency = views.doctorDetailView({ doctor: { ...doctor, slots: [] } });
  assert.match(currency, /لا توجد مواعيد متاحة/);
});
