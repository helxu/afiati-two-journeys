import {
  badge,
  bookingStatusLabel,
  checked,
  escapeHtml,
  formatDate,
  formatDateTime,
  formatTime,
  initials,
  money,
  offerStatusLabel,
  providerStatusLabel,
  roleLabel,
  selected,
  statusBadge,
  todayInputValue,
  truncate,
  userStatusLabel,
} from './lib.js';

export const DEMO_ACCOUNTS = [
  {
    key: 'patient',
    label: 'مريض',
    name: 'أحمد علي',
    phone: '733333333',
    password: 'Patient#2026',
    note: 'حجوزات وأدوية',
  },
  {
    key: 'patientTwo',
    label: 'مريضة',
    name: 'سارة أحمد',
    phone: '733333334',
    password: 'Patient#2026',
    note: 'حساب مريض ثانٍ',
  },
  {
    key: 'clinicAden',
    label: 'عيادة موثقة',
    name: 'عيادة النور',
    phone: '711111111',
    password: 'Clinic#2026',
    note: 'إدارة الحجوزات والأطباء',
  },
  {
    key: 'clinicPending',
    label: 'عيادة بانتظار التحقق',
    name: 'عيادة الأمل',
    phone: '711111114',
    password: 'Clinic#2026',
    note: 'لتجربة شاشة التحقق',
  },
  {
    key: 'pharmacyAden',
    label: 'صيدلية موثقة',
    name: 'صيدلية النور',
    phone: '722222221',
    password: 'Pharmacy#2026',
    note: 'المخزون وطلبات الدواء',
  },
  {
    key: 'pharmacyPending',
    label: 'صيدلية بانتظار التحقق',
    name: 'صيدلية الوفاء',
    phone: '722222225',
    password: 'Pharmacy#2026',
    note: 'لتجربة شاشة التحقق',
  },
  {
    key: 'admin',
    label: 'الإدارة',
    name: 'مدير المنصة',
    phone: '700000000',
    password: 'Admin#2026',
    note: 'التحقق والرقابة والتدقيق',
  },
];

export function homeForRole(role) {
  if (role === 'clinic') return '/clinic';
  if (role === 'pharmacy') return '/pharmacy';
  if (role === 'admin') return '/admin';
  return '/patient';
}

function navItems(role) {
  if (role === 'patient') {
    return [
      { path: '/patient', label: 'الرئيسية', exact: true },
      { path: '/patient/doctors', label: 'ابحث عن طبيب' },
      { path: '/patient/bookings', label: 'حجوزاتي' },
      { path: '/patient/medicines', label: 'ابحث عن دواء' },
      { path: '/patient/reservations', label: 'طلبات الدواء' },
    ];
  }
  if (role === 'clinic') {
    return [
      { path: '/clinic', label: 'الرئيسية', exact: true },
      { path: '/clinic/bookings', label: 'الحجوزات' },
      { path: '/clinic/doctors', label: 'الأطباء' },
      { path: '/clinic/slots', label: 'المواعيد' },
      { path: '/clinic/profile', label: 'ملف العيادة' },
    ];
  }
  if (role === 'pharmacy') {
    return [
      { path: '/pharmacy', label: 'الرئيسية', exact: true },
      { path: '/pharmacy/offers', label: 'العروض والمخزون' },
      { path: '/pharmacy/reservations', label: 'طلبات الدواء' },
      { path: '/pharmacy/profile', label: 'ملف الصيدلية' },
    ];
  }
  return [
    { path: '/admin', label: 'الرئيسية', exact: true },
    { path: '/admin/providers', label: 'المنشآت' },
    { path: '/admin/users', label: 'المستخدمون' },
    { path: '/admin/bookings', label: 'الحجوزات' },
    { path: '/admin/reservations', label: 'طلبات الدواء' },
    { path: '/admin/medicines', label: 'الأدوية' },
    { path: '/admin/audit', label: 'التدقيق' },
  ];
}

function isActiveItem(item, path) {
  if (item.exact) return path === item.path;
  return path === item.path || path.startsWith(`${item.path}/`);
}

function providerBanner(provider) {
  if (!provider) return '';
  if (provider.status === 'verified') return '';
  if (provider.status === 'pending') {
    return `
      <div class="banner banner-warning">
        <strong>الحساب بانتظار تحقق الإدارة.</strong>
        <span>يمكنك استكمال ملف المنشأة الآن، وستظهر خدماتك للعامة بعد التحقق.</span>
        <a href="#/${escapeHtml(provider.type)}/profile">استكمال الملف</a>
      </div>`;
  }
  if (provider.status === 'rejected') {
    return `
      <div class="banner banner-danger">
        <strong>لم يتم التحقق من الحساب.</strong>
        <span>${escapeHtml(provider.rejectionReason || 'راجع بيانات المنشأة ثم أعد الإرسال.')}</span>
        <a href="#/${escapeHtml(provider.type)}/profile">تعديل الملف وإعادة الإرسال</a>
      </div>`;
  }
  if (provider.status === 'suspended') {
    return `
      <div class="banner banner-danger">
        <strong>الحساب موقوف من الإدارة.</strong>
        <span>${escapeHtml(provider.rejectionReason || 'تواصل مع الإدارة لمراجعة حالة الحساب.')}</span>
      </div>`;
  }
  return '';
}

export function layout({ user, provider, unread = 0, active = '', content = '', demo = true }) {
  const home = homeForRole(user.role);
  const items = navItems(user.role);
  const nav = items.map((item) => {
    const activeClass = isActiveItem(item, active) ? ' is-active' : '';
    return `<a class="nav-link${activeClass}" href="#${escapeHtml(item.path)}">${escapeHtml(item.label)}</a>`;
  }).join('');

  return `
    <div class="app-shell">
      <header class="topbar">
        <a class="brand" href="#${home}" aria-label="عافيتي">
          <span class="brand-mark">ع</span>
          <span class="brand-text"><strong>عافيتي</strong><small>منصة الرعاية الصحية</small></span>
        </a>
        <div class="topbar-actions">
          <a class="icon-link" href="#/notifications" aria-label="الإشعارات">
            <span aria-hidden="true">🔔</span>
            ${unread > 0 ? `<span class="notification-dot">${unread > 9 ? '9+' : unread}</span>` : ''}
          </a>
          <a class="user-chip" href="#/account" title="الحساب">
            <span class="avatar">${initials(user.name)}</span>
            <span class="user-meta"><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(roleLabel(user.role))}</small></span>
          </a>
          <button class="btn btn-ghost btn-sm" type="button" data-action="logout">خروج</button>
        </div>
      </header>
      ${demo ? '<div class="demo-strip">بيانات وعرض تجريبي فقط — لا تستخدم لتشخيص أو علاج حقيقي.</div>' : ''}
      <nav class="main-nav" aria-label="التنقل الرئيسي">${nav}</nav>
      <main class="container">
        ${providerBanner(provider)}
        ${content}
      </main>
      <footer class="footer">
        <span>عافيتي — تجربة تقنية للعرض</span>
        <a href="#/account">الحساب</a>
      </footer>
    </div>`;
}

export function pageHead(eyebrow, title, subtitle = '', actions = '') {
  return `
    <div class="page-head">
      <div>
        ${eyebrow ? `<p class="eyebrow">${escapeHtml(eyebrow)}</p>` : ''}
        <h1>${escapeHtml(title)}</h1>
        ${subtitle ? `<p class="muted">${escapeHtml(subtitle)}</p>` : ''}
      </div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ''}
    </div>`;
}

export function emptyState(title, text = '', action = '') {
  return `
    <div class="empty-state">
      <span class="empty-icon" aria-hidden="true">◎</span>
      <h3>${escapeHtml(title)}</h3>
      ${text ? `<p>${escapeHtml(text)}</p>` : ''}
      ${action}
    </div>`;
}

export function statCard(label, value, note = '', tone = '') {
  return `
    <div class="stat-card ${escapeHtml(tone)}">
      <span class="stat-label">${escapeHtml(label)}</span>
      <strong>${escapeHtml(String(value))}</strong>
      ${note ? `<span class="stat-note">${escapeHtml(note)}</span>` : ''}
    </div>`;
}

export function loadingView(text = 'جارٍ تحميل البيانات…') {
  return `
    <div class="loading-state">
      <span class="spinner" aria-hidden="true"></span>
      <p>${escapeHtml(text)}</p>
    </div>`;
}

export function errorView(message) {
  return `
    <div class="error-state">
      <strong>تعذر تحميل الصفحة</strong>
      <p>${escapeHtml(message || 'حدث خطأ غير متوقع.')}</p>
      <button class="btn btn-primary" type="button" data-action="retry">إعادة المحاولة</button>
    </div>`;
}

export function notFoundView() {
  return `
    <div class="empty-state">
      <span class="empty-icon" aria-hidden="true">؟</span>
      <h3>الصفحة غير موجودة</h3>
      <p>تحقق من الرابط أو ارجع إلى الصفحة الرئيسية.</p>
      <a class="btn btn-primary" href="#/patient">الرئيسية</a>
    </div>`;
}

function demoButton(account) {
  return `
    <button class="demo-account" type="button" data-action="demo-login" data-phone="${escapeHtml(account.phone)}" data-password="${escapeHtml(account.password)}">
      <span class="demo-account-title"><strong>${escapeHtml(account.label)}</strong><small>${escapeHtml(account.name)}</small></span>
      <span class="demo-account-note">${escapeHtml(account.note)}</span>
    </button>`;
}

function authShell(content) {
  return `
    <div class="auth-shell">
      <section class="auth-hero">
        <a class="brand brand-light" href="#/login">
          <span class="brand-mark">ع</span>
          <span class="brand-text"><strong>عافيتي</strong><small>منصة صحية متكاملة</small></span>
        </a>
        <h1>رحلتان واضحتان: احجز طبيبك، وابحث عن دوائك.</h1>
        <p>عرض تقني كامل لمسار المريض، مع لوحات للعيادات والصيدليات والإدارة، وتحقق من المزودين وسجل تدقيق.</p>
        <ul class="hero-list">
          <li>حجز موعد طبيب مع تأكيد وإعادة جدولة وإلغاء.</li>
          <li>بحث عن دواء وحجز كمية من صيدلية موثقة.</li>
          <li>تحقق إداري، حدود صلاحيات، وتنبيهات.</li>
        </ul>
        <div class="hero-badge">بيانات تجريبية — لا تُستخدم سريرياً</div>
      </section>
      <section class="auth-panel">
        ${content}
      </section>
    </div>`;
}

function loginView() {
  return `
    <div class="auth-card">
      <div class="auth-head">
        <p class="eyebrow">دخول</p>
        <h2>مرحباً بعودتك</h2>
        <p class="muted">استخدم أحد حسابات العرض بالأسفل، أو سجّل حساب مريض جديد.</p>
      </div>
      <form class="form-grid" data-form="login">
        <label class="field">
          <span>رقم الهاتف</span>
          <input name="phone" type="tel" inputmode="numeric" autocomplete="username" placeholder="7XXXXXXXX" required />
        </label>
        <label class="field">
          <span>كلمة المرور</span>
          <input name="password" type="password" autocomplete="current-password" placeholder="••••••••" required />
        </label>
        <button class="btn btn-primary btn-block" type="submit">تسجيل الدخول</button>
      </form>
      <div class="auth-switch">ليس لديك حساب؟ <a href="#/register">إنشاء حساب</a></div>
      <div class="demo-box">
        <div class="demo-box-head"><strong>حسابات العرض</strong><small>اضغط للدخول مباشرة</small></div>
        <div class="demo-grid">${DEMO_ACCOUNTS.map(demoButton).join('')}</div>
      </div>
    </div>`;
}

function registerView() {
  return `
    <div class="auth-card auth-card-wide">
      <div class="auth-head">
        <p class="eyebrow">حساب جديد</p>
        <h2>انضم إلى عافيتي</h2>
        <p class="muted">حساب المريض يعمل فوراً. حساب العيادة أو الصيدلية يبدأ بانتظار تحقق الإدارة.</p>
      </div>
      <div class="register-grid">
        <form class="panel-form" data-form="register-patient">
          <div class="panel-form-head">
            <span class="panel-icon">🩺</span>
            <div><h3>حساب مريض</h3><p>احجز الأطباء واطلب الدواء.</p></div>
          </div>
          <label class="field"><span>الاسم</span><input name="name" autocomplete="name" placeholder="الاسم الكامل" required /></label>
          <label class="field"><span>رقم الهاتف</span><input name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="7XXXXXXXX" required /></label>
          <label class="field"><span>كلمة المرور</span><input name="password" type="password" autocomplete="new-password" placeholder="8 أحرف على الأقل" minlength="8" required /></label>
          <button class="btn btn-primary" type="submit">إنشاء حساب مريض</button>
        </form>
        <form class="panel-form" data-form="register-provider">
          <div class="panel-form-head">
            <span class="panel-icon">🏥</span>
            <div><h3>عيادة أو صيدلية</h3><p>يُطلب التحقق قبل نشر الخدمات.</p></div>
          </div>
          <label class="field"><span>نوع المنشأة</span>
            <select name="role" required>
              <option value="clinic">عيادة</option>
              <option value="pharmacy">صيدلية</option>
            </select>
          </label>
          <label class="field"><span>اسم المنشأة</span><input name="providerName" placeholder="مثال: عيادة النور" required /></label>
          <label class="field"><span>اسم المسؤول</span><input name="managerName" placeholder="الاسم الكامل" required /></label>
          <label class="field"><span>رقم الهاتف</span><input name="phone" type="tel" inputmode="numeric" placeholder="7XXXXXXXX" required /></label>
          <label class="field"><span>كلمة المرور</span><input name="password" type="password" autocomplete="new-password" placeholder="8 أحرف على الأقل" minlength="8" required /></label>
          <div class="form-two">
            <label class="field"><span>المدينة</span><input name="city" placeholder="عدن" required /></label>
            <label class="field"><span>المنطقة</span><input name="area" placeholder="المنصورة" required /></label>
          </div>
          <label class="field"><span>العنوان</span><input name="address" placeholder="الشارع والتفاصيل" required /></label>
          <label class="field"><span>رقم الترخيص</span><input name="licenseNumber" placeholder="CL-0000 / PH-0000" required /></label>
          <label class="field"><span>نبذة</span><textarea name="description" rows="2" placeholder="خدمات المنشأة وساعات العمل"></textarea></label>
          <button class="btn btn-primary" type="submit">إرسال طلب التحقق</button>
        </form>
      </div>
      <div class="auth-switch">لديك حساب؟ <a href="#/login">تسجيل الدخول</a></div>
    </div>`;
}

export function authPage(mode = 'login') {
  return authShell(mode === 'register' ? registerView() : loginView());
}

export function patientHome({ user }) {
  return `
    ${pageHead('رحلة المريض', `أهلاً ${user.name}`, 'اختر ما تحتاجه اليوم: موعد طبيب أو دواء من صيدلية موثقة.')}
    <div class="journey-grid">
      <a class="journey-card journey-doctor" href="#/patient/doctors">
        <span class="journey-icon" aria-hidden="true">🩺</span>
        <span class="journey-kicker">الرحلة الأولى</span>
        <h2>ابحث عن طبيب واحجز موعداً</h2>
        <p>تصفّح الأطباء حسب التخصص والمدينة، واختر موعداً متاحاً، ثم تابع التأكيد والإلغاء.</p>
        <span class="journey-cta">ابدأ البحث عن طبيب ←</span>
      </a>
      <a class="journey-card journey-medicine" href="#/patient/medicines">
        <span class="journey-icon" aria-hidden="true">💊</span>
        <span class="journey-kicker">الرحلة الثانية</span>
        <h2>ابحث عن دواء أو علاج</h2>
        <p>ابحث بالاسم أو المادة الفعالة، قارن الصيدليات الموثقة، واحجز الكمية قبل الاستلام.</p>
        <span class="journey-cta">ابدأ البحث عن دواء ←</span>
      </a>
    </div>
    <div class="quick-grid">
      <a class="quick-card" href="#/patient/bookings"><strong>حجوزاتي</strong><span>متابعة حالة المواعيد</span></a>
      <a class="quick-card" href="#/patient/reservations"><strong>طلبات الدواء</strong><span>متابعة الحجز والاستلام</span></a>
      <a class="quick-card" href="#/notifications"><strong>الإشعارات</strong><span>تحديثات وتنبيهات</span></a>
    </div>
    <div class="info-panel">
      <strong>ملاحظة مهمة</strong>
      <p>هذه منصة عرض تقنية. كل الأطباء والصيدليات والأسعار والمواعيد بيانات تجريبية، وليست نصيحة طبية أو وصفة.</p>
    </div>`;
}

function doctorCard(doctor) {
  const nextSlot = doctor.nextSlot
    ? `<span class="slot-chip">${escapeHtml(formatDate(doctor.nextSlot.slotDate))} · ${escapeHtml(formatTime(doctor.nextSlot.slotTime))}</span>`
    : '<span class="slot-chip muted-chip">لا توجد مواعيد قريبة</span>';
  return `
    <article class="doctor-card">
      <div class="doctor-card-head">
        ${doctor.image
          ? `<img class="doctor-avatar doctor-avatar-img" src="${escapeHtml(doctor.image)}" alt="${escapeHtml(doctor.name)}" />`
          : `<span class="doctor-avatar">${initials(doctor.name)}</span>`}
        <div class="doctor-title">
          <h3>${escapeHtml(doctor.name)}</h3>
          <p>${escapeHtml(doctor.specialty)} · ${escapeHtml(doctor.clinicName)}</p>
          <span class="muted">${escapeHtml(doctor.city)} — ${escapeHtml(doctor.area)}</span>
        </div>
        <span class="rating">★ ${escapeHtml(String(doctor.rating || '—'))}</span>
      </div>
      <p class="doctor-bio">${escapeHtml(truncate(doctor.bio, 110))}</p>
      <div class="doctor-facts">
        <span>${escapeHtml(money(doctor.fee))}</span>
        <span>${escapeHtml(String(doctor.experience))} سنوات خبرة</span>
        <span>${escapeHtml(String(doctor.openSlotCount || 0))} موعد متاح</span>
      </div>
      <div class="doctor-card-foot">
        ${nextSlot}
        <a class="btn btn-primary btn-sm" href="#/patient/doctors/${doctor.id}">عرض المواعيد</a>
      </div>
    </article>`;
}

export function doctorSearchView({ meta, doctors, filters, total }) {
  const specialties = ['الكل', ...(meta?.specialties || [])];
  const cities = ['الكل', ...(meta?.cities || [])];
  return `
    ${pageHead('الرحلة الأولى', 'ابحث عن طبيب', 'اختر التخصص والمدينة، ثم اعرض المواعيد المتاحة.', '<a class="btn btn-ghost" href="#/patient">الرئيسية</a>')}
    <form class="filter-bar" data-form="doctor-search">
      <label class="field field-grow"><span>بحث</span><input name="q" value="${escapeHtml(filters.q || '')}" placeholder="اسم الطبيب، التخصص، العيادة…" /></label>
      <label class="field"><span>التخصص</span><select name="specialty">${specialties.map((value) => `<option${selected(filters.specialty || 'الكل', value)}>${escapeHtml(value)}</option>`).join('')}</select></label>
      <label class="field"><span>المدينة</span><select name="city">${cities.map((value) => `<option${selected(filters.city || 'الكل', value)}>${escapeHtml(value)}</option>`).join('')}</select></label>
      <button class="btn btn-primary" type="submit">بحث</button>
    </form>
    <div class="result-meta">${escapeHtml(String(total || 0))} طبيب مطابق</div>
    <div class="card-grid">
      ${doctors.length ? doctors.map(doctorCard).join('') : emptyState('لا يوجد أطباء مطابقون', 'جرّب تغيير كلمة البحث أو المدينة.')}
    </div>`;
}

export function doctorDetailView({ doctor }) {
  const groups = new Map();
  for (const slot of doctor.slots || []) {
    if (!groups.has(slot.slotDate)) groups.set(slot.slotDate, []);
    groups.get(slot.slotDate).push(slot);
  }
  const slotSections = [...groups.entries()].map(([date, slots]) => `
    <section class="slot-day">
      <h3>${escapeHtml(formatDate(date, { weekday: true }))}</h3>
      <div class="slot-grid">
        ${slots.map((slot) => `<button class="slot-button" type="button" data-action="book-slot" data-doctor-id="${doctor.id}" data-slot-id="${slot.id}">${escapeHtml(formatTime(slot.slotTime))}</button>`).join('')}
      </div>
    </section>`).join('');

  return `
    ${pageHead('مواعيد الطبيب', doctor.name, `${doctor.specialty} · ${doctor.clinicName}`, '<a class="btn btn-ghost" href="#/patient/doctors">رجوع للبحث</a>')}
    <div class="doctor-profile">
      <div class="profile-card">
        ${doctor.image
          ? `<img class="doctor-avatar doctor-avatar-lg doctor-avatar-img" src="${escapeHtml(doctor.image)}" alt="${escapeHtml(doctor.name)}" />`
          : `<span class="doctor-avatar doctor-avatar-lg">${initials(doctor.name)}</span>`}
        <div>
          <h2>${escapeHtml(doctor.name)}</h2>
          <p class="muted">${escapeHtml(doctor.specialty)} · خبرة ${escapeHtml(String(doctor.experience))} سنوات</p>
          <p>${escapeHtml(doctor.bio || '')}</p>
          <div class="doctor-facts">
            <span>${escapeHtml(money(doctor.fee))}</span>
            <span>★ ${escapeHtml(String(doctor.rating || '—'))}</span>
            <span>${escapeHtml(doctor.days || '')}</span>
          </div>
        </div>
      </div>
      <aside class="clinic-card">
        <span class="eyebrow">العيادة</span>
        <h3>${escapeHtml(doctor.clinicName)}</h3>
        <p>${escapeHtml(doctor.city)} — ${escapeHtml(doctor.area)}</p>
        <p class="muted">${escapeHtml(doctor.clinicAddress || '')}</p>
        <p class="muted">${escapeHtml(doctor.clinicPhone || '')}</p>
      </aside>
    </div>
    <div class="section-head"><h2>اختر موعداً</h2><span class="muted">المواعيد المعروضة متاحة الآن</span></div>
    ${slotSections || emptyState('لا توجد مواعيد متاحة', 'جرّب طبيباً آخر أو راجع لاحقاً.')}`;
}

export function bookingFormView({ doctor, slot, user }) {
  return `
    ${pageHead('تأكيد الحجز', 'احجز موعدك', 'راجع التفاصيل ثم أدخل اسم المريض ورقم الهاتف.', '<a class="btn btn-ghost" href="#/patient/doctors/' + doctor.id + '">رجوع</a>')}
    <div class="two-column">
      <div class="card">
        <form class="form-grid" data-form="booking-create" data-slot-id="${slot.id}">
          <input type="hidden" name="slotId" value="${slot.id}" />
          <label class="field"><span>اسم المريض</span><input name="patientName" value="${escapeHtml(user.name)}" required /></label>
          <label class="field"><span>رقم الهاتف</span><input name="phone" type="tel" inputmode="numeric" value="${escapeHtml(user.phone)}" required /></label>
          <div class="form-note">الدفع يتم في العيادة. هذا حجز تجريبي ولا يمثل موعداً طبياً حقيقياً.</div>
          <button class="btn btn-primary btn-block" type="submit">تأكيد طلب الحجز</button>
        </form>
      </div>
      <aside class="summary-card">
        <span class="eyebrow">ملخص الموعد</span>
        <h3>${escapeHtml(doctor.name)}</h3>
        <p>${escapeHtml(doctor.specialty)}</p>
        <dl class="summary-list">
          <div><dt>العيادة</dt><dd>${escapeHtml(doctor.clinicName)}</dd></div>
          <div><dt>المدينة</dt><dd>${escapeHtml(doctor.city)} — ${escapeHtml(doctor.area)}</dd></div>
          <div><dt>التاريخ</dt><dd>${escapeHtml(formatDate(slot.slotDate, { weekday: true }))}</dd></div>
          <div><dt>الوقت</dt><dd>${escapeHtml(formatTime(slot.slotTime))}</dd></div>
          <div><dt>الرسوم</dt><dd>${escapeHtml(money(doctor.fee))}</dd></div>
        </dl>
      </aside>
    </div>`;
}

function bookingCard(booking, { patient = false } = {}) {
  const canCancel = patient && ['pending', 'confirmed'].includes(booking.status);
  return `
    <article class="record-card">
      <div class="record-head">
        <div>
          <span class="record-kicker">${escapeHtml(booking.publicId)}</span>
          <h3>${escapeHtml(booking.doctorName)}</h3>
          <p>${escapeHtml(booking.specialty)} · ${escapeHtml(booking.clinicName)}</p>
        </div>
        ${statusBadge(booking.status, 'booking')}
      </div>
      <div class="record-facts">
        <span>${escapeHtml(formatDate(booking.slotDate, { weekday: true }))}</span>
        <span>${escapeHtml(formatTime(booking.slotTime))}</span>
        <span>${escapeHtml(money(booking.fee))}</span>
      </div>
      ${booking.reason ? `<p class="record-reason">${escapeHtml(booking.reason)}</p>` : ''}
      <div class="record-foot">
        <span class="muted">أُنشئ ${escapeHtml(formatDateTime(booking.createdAt))}</span>
        ${canCancel ? `<button class="btn btn-danger btn-sm" type="button" data-action="cancel-booking" data-id="${booking.id}">إلغاء الحجز</button>` : ''}
      </div>
    </article>`;
}

export function patientBookingsView({ bookings }) {
  return `
    ${pageHead('حجوزاتي', 'مواعيد الأطباء', 'تابع حالة الحجز، وألغِ ما يمكن إلغاؤه.', '<a class="btn btn-primary" href="#/patient/doctors">حجز جديد</a>')}
    <div class="record-list">
      ${bookings.length ? bookings.map((booking) => bookingCard(booking, { patient: true })).join('') : emptyState('لا توجد حجوزات بعد', 'ابدأ بالبحث عن طبيب واختيار موعد.', '<a class="btn btn-primary" href="#/patient/doctors">ابحث عن طبيب</a>')}
    </div>`;
}

function medicineCard(medicine) {
  return `
    <article class="medicine-card">
      <div class="medicine-head">
        ${medicine.image
          ? `<img class="medicine-icon medicine-icon-img" src="${escapeHtml(medicine.image)}" alt="${escapeHtml(medicine.name)}" />`
          : `<span class="medicine-icon" aria-hidden="true">💊</span>`}
        <div>
          <h3>${escapeHtml(medicine.name)}</h3>
          <p>${escapeHtml(medicine.generic)}</p>
        </div>
        ${medicine.inStock ? badge('متوفر', 'success') : badge('غير متوفر', 'danger')}
      </div>
      <p class="muted">${escapeHtml([medicine.form, medicine.strength, medicine.company].filter(Boolean).join(' · '))}</p>
      <div class="medicine-foot">
        <span>${medicine.inStock ? escapeHtml(money(medicine.minPrice)) + ' وأعلى' : 'لا توجد عروض'}</span>
        <a class="btn btn-ghost btn-sm" href="#/patient/medicines/${medicine.id}">التفاصيل</a>
      </div>
    </article>`;
}

export function medicineSearchView({ medicines, query, total, cities = [], city = 'الكل' }) {
  return `
    ${pageHead('الرحلة الثانية', 'ابحث عن دواء أو علاج', 'ابحث بالاسم التجاري أو المادة الفعالة، ثم قارن الصيدليات الموثقة.', '<a class="btn btn-ghost" href="#/patient">الرئيسية</a>')}
    <form class="filter-bar" data-form="medicine-search">
      <label class="field field-grow"><span>بحث</span><input name="q" value="${escapeHtml(query || '')}" placeholder="مثال: باراسيتامول، أموكسيسيلين…" /></label>
      <label class="field"><span>المدينة</span>
        <select name="city">
          <option value="الكل"${selected(city, 'الكل')}>كل المدن</option>
          ${cities.map((item) => `<option value="${escapeHtml(item)}"${selected(city, item)}>${escapeHtml(item)}</option>`).join('')}
        </select>
      </label>
      <button class="btn btn-primary" type="submit">بحث</button>
    </form>
    <div class="result-meta">${escapeHtml(String(total || 0))} دواء مطابق</div>
    <div class="card-grid">
      ${medicines.length ? medicines.map(medicineCard).join('') : emptyState('لا توجد نتائج', 'جرّب اسماً آخر أو ابحث بالمادة الفعالة.')}
    </div>
    <div class="info-panel"><strong>تنبيه</strong><p>الأسعار والكميات تجريبية. لا تبدأ أو توقف دواءً دون استشارة مختص.</p></div>`;
}

export function medicineDetailView({ medicine }) {
  return `
    ${pageHead('تفاصيل الدواء', medicine.name, `${medicine.generic} · ${medicine.form || ''} ${medicine.strength || ''}`, '<a class="btn btn-ghost" href="#/patient/medicines">رجوع للبحث</a>')}
    <div class="medicine-detail-head">
      ${medicine.image
        ? `<img class="medicine-icon medicine-icon-lg medicine-icon-img" src="${escapeHtml(medicine.image)}" alt="${escapeHtml(medicine.name)}" />`
        : `<span class="medicine-icon medicine-icon-lg" aria-hidden="true">💊</span>`}
      <div>
        <h2>${escapeHtml(medicine.name)}</h2>
        <p class="muted">${escapeHtml([medicine.form, medicine.strength, medicine.company].filter(Boolean).join(' · '))}</p>
        <p>${medicine.inStock ? `يبدأ من ${escapeHtml(money(medicine.minPrice))}` : 'لا توجد صيدلية موثقة تعرض هذا الدواء حالياً.'}</p>
      </div>
    </div>
    <div class="section-head"><h2>الصيدليات المتاحة</h2><span class="muted">${escapeHtml(String((medicine.offers || []).length))} عرض</span></div>
    <div class="offer-list">
      ${(medicine.offers || []).length ? medicine.offers.map((offer) => `
        <article class="offer-card">
          <div class="offer-main">
            <h3>${escapeHtml(offer.pharmacyName)}</h3>
            <p>${escapeHtml(offer.city)} — ${escapeHtml(offer.area)}</p>
            <p class="muted">${escapeHtml(offer.pharmacyAddress || '')}</p>
          </div>
          <div class="offer-side">
            <strong>${escapeHtml(money(offer.price))}</strong>
            ${offer.quantity <= 3 ? badge('كمية محدودة', 'warning') : badge('متوفر', 'success')}
            <button class="btn btn-primary btn-sm" type="button" data-action="reserve-offer" data-medicine-id="${medicine.id}" data-offer-id="${offer.id}">احجز الكمية</button>
          </div>
        </article>`).join('') : emptyState('لا توجد عروض متاحة', 'عد لاحقاً أو ابحث عن دواء بديل.')}
    </div>`;
}

export function reservationFormView({ medicine, offer, user }) {
  const max = Math.max(1, Math.min(5, Number(offer.quantity) || 1));
  const quantities = Array.from({ length: max }, (_, index) => index + 1);
  return `
    ${pageHead('حجز دواء', 'تأكيد طلب الدواء', 'احجز الكمية من الصيدلية ثم تابع حالة الطلب.', `<a class="btn btn-ghost" href="#/patient/medicines/${medicine.id}">رجوع</a>`)}
    <div class="two-column">
      <div class="card">
        <form class="form-grid" data-form="reservation-create" data-offer-id="${offer.id}">
          <input type="hidden" name="offerId" value="${offer.id}" />
          <label class="field"><span>الكمية</span>
            <select name="quantity">${quantities.map((value) => `<option value="${value}">${value}</option>`).join('')}</select>
          </label>
          <label class="field"><span>اسم المريض</span><input name="patientName" value="${escapeHtml(user.name)}" required /></label>
          <label class="field"><span>رقم الهاتف</span><input name="phone" type="tel" inputmode="numeric" value="${escapeHtml(user.phone)}" required /></label>
          <label class="field"><span>ملاحظة اختيارية</span><textarea name="note" rows="2" placeholder="مثال: سأستلم بعد العصر"></textarea></label>
          <div class="form-note">الطلب تجريبي. تؤكد الصيدلية التوفر قبل الاستلام.</div>
          <button class="btn btn-primary btn-block" type="submit">إرسال طلب الحجز</button>
        </form>
      </div>
      <aside class="summary-card">
        <span class="eyebrow">ملخص الطلب</span>
        <h3>${escapeHtml(medicine.name)}</h3>
        <p>${escapeHtml(medicine.generic)}</p>
        <dl class="summary-list">
          <div><dt>الصيدلية</dt><dd>${escapeHtml(offer.pharmacyName)}</dd></div>
          <div><dt>الموقع</dt><dd>${escapeHtml(offer.city)} — ${escapeHtml(offer.area)}</dd></div>
          <div><dt>السعر</dt><dd>${escapeHtml(money(offer.price))} للوحدة</dd></div>
          <div><dt>العنوان</dt><dd>${escapeHtml(offer.pharmacyAddress || '')}</dd></div>
        </dl>
      </aside>
    </div>`;
}

function reservationCard(reservation) {
  const canCancel = ['pending', 'confirmed'].includes(reservation.status);
  return `
    <article class="record-card">
      <div class="record-head">
        <div>
          <span class="record-kicker">${escapeHtml(reservation.publicId)}</span>
          <h3>${escapeHtml(reservation.medicineName)}</h3>
          <p>${escapeHtml(reservation.pharmacyName)} · ${escapeHtml(reservation.city)}</p>
        </div>
        ${statusBadge(reservation.status, 'reservation')}
      </div>
      <div class="record-facts">
        <span>الكمية: ${escapeHtml(String(reservation.quantity))}</span>
        <span>${escapeHtml(money(Number(reservation.price) * Number(reservation.quantity)))}</span>
        <span>ينتهي ${escapeHtml(formatDateTime(reservation.expiresAt))}</span>
      </div>
      ${reservation.reason ? `<p class="record-reason">${escapeHtml(reservation.reason)}</p>` : ''}
      <div class="record-foot">
        <span class="muted">أُنشئ ${escapeHtml(formatDateTime(reservation.createdAt))}</span>
        ${canCancel ? `<button class="btn btn-danger btn-sm" type="button" data-action="cancel-reservation" data-id="${reservation.id}">إلغاء الطلب</button>` : ''}
      </div>
    </article>`;
}

export function patientReservationsView({ reservations }) {
  return `
    ${pageHead('طلباتي', 'طلبات الدواء', 'تابع التأكيد والتجهيز والاستلام.', '<a class="btn btn-primary" href="#/patient/medicines">بحث عن دواء</a>')}
    <div class="record-list">
      ${reservations.length ? reservations.map(reservationCard).join('') : emptyState('لا توجد طلبات دواء', 'ابحث عن دواء واحجز من صيدلية موثقة.', '<a class="btn btn-primary" href="#/patient/medicines">ابحث عن دواء</a>')}
    </div>`;
}

export function notificationsView({ notifications, unread }) {
  return `
    ${pageHead('التنبيهات', 'الإشعارات', unread ? `${unread} إشعار غير مقروء` : 'كل الإشعارات مقروءة', unread ? '<button class="btn btn-ghost" type="button" data-action="mark-all-read">تعليم الكل كمقروء</button>' : '')}
    <div class="notification-list">
      ${notifications.length ? notifications.map((item) => `
        <article class="notification-item ${item.readAt ? '' : 'is-unread'}">
          <div class="notification-main">
            <div class="notification-title"><strong>${escapeHtml(item.title)}</strong>${item.readAt ? '' : '<span class="unread-dot"></span>'}</div>
            <p>${escapeHtml(item.body)}</p>
            <span class="muted">${escapeHtml(formatDateTime(item.createdAt))}</span>
          </div>
          ${item.readAt ? '' : `<button class="btn btn-ghost btn-sm" type="button" data-action="mark-read" data-id="${item.id}">تعليم كمقروء</button>`}
        </article>`).join('') : emptyState('لا توجد إشعارات', 'ستظهر هنا تحديثات الحجوزات وطلبات الدواء.')}
    </div>`;
}

export function accountView({ user, provider }) {
  return `
    ${pageHead('الحساب', 'بيانات الحساب', 'معلومات الحساب وتغيير كلمة المرور.')}
    <div class="two-column">
      <aside class="summary-card">
        <span class="avatar avatar-lg">${initials(user.name)}</span>
        <h3>${escapeHtml(user.name)}</h3>
        <p>${escapeHtml(user.phone)}</p>
        <div class="summary-list">
          <div><dt>الدور</dt><dd>${escapeHtml(roleLabel(user.role))}</dd></div>
          <div><dt>الحالة</dt><dd>${statusBadge(user.status, 'user')}</dd></div>
          ${provider ? `<div><dt>المنشأة</dt><dd>${escapeHtml(provider.name)}</dd></div><div><dt>التحقق</dt><dd>${statusBadge(provider.status, 'provider')}</dd></div>` : ''}
          <div><dt>آخر دخول</dt><dd>${escapeHtml(formatDateTime(user.lastLoginAt))}</dd></div>
        </div>
      </aside>
      <div class="card">
        <h3>تغيير كلمة المرور</h3>
        <form class="form-grid" data-form="change-password">
          <label class="field"><span>كلمة المرور الحالية</span><input name="currentPassword" type="password" autocomplete="current-password" required /></label>
          <label class="field"><span>كلمة المرور الجديدة</span><input name="newPassword" type="password" autocomplete="new-password" minlength="8" required /></label>
          <button class="btn btn-primary" type="submit">تحديث كلمة المرور</button>
        </form>
        <hr class="divider" />
        <button class="btn btn-danger btn-ghost" type="button" data-action="logout">تسجيل الخروج</button>
      </div>
    </div>`;
}
