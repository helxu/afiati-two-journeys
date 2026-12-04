import {
  badge,
  escapeHtml,
  formatDate,
  formatDateTime,
  formatTime,
  money,
  providerStatusLabel,
  roleLabel,
  selected,
  statusBadge,
  truncate,
  userStatusLabel,
} from './lib.js';
import { emptyState, pageHead, statCard } from './views.js';

function providerTypeLabel(type) {
  return type === 'clinic' ? 'عيادة' : 'صيدلية';
}

export function adminDashboardView({ stats }) {
  const pendingProviders = stats.providers.clinics.pending + stats.providers.pharmacies.pending;
  return `
    ${pageHead('الإدارة', 'لوحة المنصة', 'نظرة على المستخدمين والمنشآت والعمليات وسجل التدقيق.', '<a class="btn btn-primary" href="#/admin/providers?status=pending">مراجعة طلبات التحقق</a>')}
    <div class="stats-grid">
      ${statCard('المستخدمون', stats.users.total, `${stats.users.patients} مريض`, '')}
      ${statCard('منشآت بانتظار التحقق', pendingProviders, 'عيادات وصيدليات', pendingProviders ? 'warning' : 'success')}
      ${statCard('الحجوزات', stats.bookings.total, `${stats.bookings.pending} بانتظار التأكيد`)}
      ${statCard('طلبات الدواء', stats.reservations.total, `${stats.reservations.pending} بانتظار التأكيد`)}
      ${statCard('إيراد الحجوزات المكتملة', money(stats.bookings.revenue), 'تجريبي', 'success')}
      ${statCard('إيراد طلبات الدواء', money(stats.reservations.revenue), 'تجريبي', 'success')}
      ${statCard('أحداث التدقيق', stats.auditEvents, 'سجل غير قابل للتعديل من الواجهة')}
      ${statCard('الأدوية النشطة', stats.medicines, 'في كتالوج المنصة')}
    </div>
    <div class="overview-grid">
      <section class="card">
        <div class="section-head"><h3>العيادات</h3><a class="link" href="#/admin/providers?type=clinic">عرض الكل</a></div>
        <div class="mini-stats">
          <div><span>الإجمالي</span><strong>${stats.providers.clinics.total}</strong></div>
          <div><span>موثقة</span><strong>${stats.providers.clinics.verified}</strong></div>
          <div><span>بانتظار</span><strong>${stats.providers.clinics.pending}</strong></div>
          <div><span>موقوفة</span><strong>${stats.providers.clinics.suspended}</strong></div>
        </div>
      </section>
      <section class="card">
        <div class="section-head"><h3>الصيدليات</h3><a class="link" href="#/admin/providers?type=pharmacy">عرض الكل</a></div>
        <div class="mini-stats">
          <div><span>الإجمالي</span><strong>${stats.providers.pharmacies.total}</strong></div>
          <div><span>موثقة</span><strong>${stats.providers.pharmacies.verified}</strong></div>
          <div><span>بانتظار</span><strong>${stats.providers.pharmacies.pending}</strong></div>
          <div><span>موقوفة</span><strong>${stats.providers.pharmacies.suspended}</strong></div>
        </div>
      </section>
    </div>
    <div class="quick-grid">
      <a class="quick-card" href="#/admin/providers"><strong>التحقق من المنشآت</strong><span>موافقة، رفض، إيقاف، استعادة</span></a>
      <a class="quick-card" href="#/admin/users"><strong>المستخدمون</strong><span>إيقاف وإعادة تفعيل الحسابات</span></a>
      <a class="quick-card" href="#/admin/audit"><strong>سجل التدقيق</strong><span>كل العمليات الحساسة</span></a>
      <a class="quick-card" href="#/admin/medicines"><strong>كتالوج الأدوية</strong><span>إضافة وتعديل الأدوية</span></a>
    </div>`;
}

export function adminProvidersView({ providers, filters }) {
  const typeOptions = [
    ['', 'الكل'],
    ['clinic', 'عيادات'],
    ['pharmacy', 'صيدليات'],
  ];
  const statusOptions = [
    ['', 'كل الحالات'],
    ['pending', 'بانتظار التحقق'],
    ['verified', 'موثقة'],
    ['rejected', 'مرفوضة'],
    ['suspended', 'موقوفة'],
  ];
  return `
    ${pageHead('الإدارة', 'المنشآت', 'راجع طلبات التحقق وأدر حالة العيادات والصيدليات.')}
    <form class="filter-bar" data-form="admin-providers-filter">
      <label class="field"><span>النوع</span><select name="type">${typeOptions.map(([value, label]) => `<option value="${value}"${selected(filters.type || '', value)}>${escapeHtml(label)}</option>`).join('')}</select></label>
      <label class="field"><span>الحالة</span><select name="status">${statusOptions.map(([value, label]) => `<option value="${value}"${selected(filters.status || '', value)}>${escapeHtml(label)}</option>`).join('')}</select></label>
      <label class="field field-grow"><span>بحث</span><input name="q" value="${escapeHtml(filters.q || '')}" placeholder="الاسم، المدينة، الترخيص، الهاتف" /></label>
      <button class="btn btn-primary" type="submit">تصفية</button>
    </form>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>المنشأة</th><th>المسؤول</th><th>الموقع</th><th>الترخيص</th><th>الحالة</th><th>التسجيل</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${providers.length ? providers.map((provider) => `
            <tr>
              <td>${badge(providerTypeLabel(provider.providerType), 'neutral')}<strong>${escapeHtml(provider.name)}</strong><small>${escapeHtml(provider.phone)}</small></td>
              <td>${escapeHtml(provider.managerName)}<small>${escapeHtml(provider.userPhone)}</small></td>
              <td>${escapeHtml(provider.city)} — ${escapeHtml(provider.area)}<small>${escapeHtml(truncate(provider.address, 40))}</small></td>
              <td><span class="mono">${escapeHtml(provider.licenseNumber || '—')}</span></td>
              <td>${statusBadge(provider.status, 'provider')}${provider.rejectionReason ? `<small class="danger-text">${escapeHtml(truncate(provider.rejectionReason, 45))}</small>` : ''}</td>
              <td>${escapeHtml(formatDate(provider.createdAt))}</td>
              <td class="actions-cell">
                ${provider.status !== 'verified' && provider.status !== 'suspended' ? `<button class="btn btn-primary btn-xs" type="button" data-action="admin-verify-provider" data-type="${provider.providerType}" data-id="${provider.id}">تحقق</button>` : ''}
                ${provider.status === 'pending' || provider.status === 'rejected' ? `<button class="btn btn-danger btn-xs" type="button" data-action="admin-reject-provider" data-type="${provider.providerType}" data-id="${provider.id}">رفض</button>` : ''}
                ${provider.status !== 'suspended' ? `<button class="btn btn-danger btn-ghost btn-xs" type="button" data-action="admin-suspend-provider" data-type="${provider.providerType}" data-id="${provider.id}">إيقاف</button>` : ''}
                ${provider.status === 'suspended' ? `<button class="btn btn-primary btn-xs" type="button" data-action="admin-restore-provider" data-type="${provider.providerType}" data-id="${provider.id}">استعادة</button>` : ''}
              </td>
            </tr>`).join('') : `<tr><td colspan="7">${emptyState('لا توجد منشآت مطابقة', 'جرّب تغيير التصفية.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function adminUsersView({ users, filters, currentUserId }) {
  const roleOptions = [
    ['', 'كل الأدوار'],
    ['patient', 'مرضى'],
    ['clinic', 'عيادات'],
    ['pharmacy', 'صيدليات'],
    ['admin', 'إدارة'],
  ];
  const statusOptions = [
    ['', 'كل الحالات'],
    ['active', 'نشط'],
    ['suspended', 'موقوف'],
  ];
  return `
    ${pageHead('الإدارة', 'المستخدمون', 'ابحث عن الحسابات وأوقف أو أعد تفعيل الحسابات غير الإدارية.')}
    <form class="filter-bar" data-form="admin-users-filter">
      <label class="field"><span>الدور</span><select name="role">${roleOptions.map(([value, label]) => `<option value="${value}"${selected(filters.role || '', value)}>${escapeHtml(label)}</option>`).join('')}</select></label>
      <label class="field"><span>الحالة</span><select name="status">${statusOptions.map(([value, label]) => `<option value="${value}"${selected(filters.status || '', value)}>${escapeHtml(label)}</option>`).join('')}</select></label>
      <label class="field field-grow"><span>بحث</span><input name="q" value="${escapeHtml(filters.q || '')}" placeholder="الاسم أو الهاتف" /></label>
      <button class="btn btn-primary" type="submit">تصفية</button>
    </form>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>المستخدم</th><th>الدور</th><th>المنشأة</th><th>الحالة</th><th>آخر دخول</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${users.map((user) => {
            const self = Number(user.id) === Number(currentUserId);
            const provider = user.clinicName
              ? { type: 'clinic', name: user.clinicName, status: user.clinicStatus }
              : user.pharmacyName
                ? { type: 'pharmacy', name: user.pharmacyName, status: user.pharmacyStatus }
                : null;
            return `
              <tr>
                <td><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(user.phone)}</small></td>
                <td>${statusBadge(user.role, 'role')}</td>
                <td>${provider ? `${escapeHtml(provider.name)}<small>${statusBadge(provider.status, 'provider')}</small>` : '—'}</td>
                <td>${statusBadge(user.status, 'user')}</td>
                <td>${escapeHtml(formatDateTime(user.lastLoginAt))}</td>
                <td class="actions-cell">
                  ${user.role !== 'admin' && !self && user.status === 'active' ? `<button class="btn btn-danger btn-xs" type="button" data-action="admin-suspend-user" data-id="${user.id}">إيقاف</button>` : ''}
                  ${user.role !== 'admin' && !self && user.status === 'suspended' ? `<button class="btn btn-primary btn-xs" type="button" data-action="admin-reactivate-user" data-id="${user.id}">إعادة تفعيل</button>` : ''}
                  ${self ? '<span class="muted">حسابك</span>' : ''}
                </td>
              </tr>`;
          }).join('') || `<tr><td colspan="6">${emptyState('لا يوجد مستخدمون مطابقون', 'جرّب تغيير التصفية.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function adminBookingsView({ bookings, filters }) {
  return `
    ${pageHead('الإدارة', 'كل الحجوزات', 'متابعة الحجوزات عبر العيادات.')}
    <form class="filter-bar" data-form="admin-bookings-filter">
      <label class="field"><span>الحالة</span>
        <select name="status">
          <option value=""${selected(filters.status || '', '')}>كل الحالات</option>
          ${['pending', 'confirmed', 'completed', 'rejected', 'cancelled', 'no_show'].map((status) => `<option value="${status}"${selected(filters.status || '', status)}>${escapeHtml(status)}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>التاريخ</span><input name="date" type="date" value="${escapeHtml(filters.date || '')}" /></label>
      <label class="field field-grow"><span>بحث</span><input name="q" value="${escapeHtml(filters.q || '')}" placeholder="رقم الحجز، المريض، الهاتف" /></label>
      <button class="btn btn-primary" type="submit">تصفية</button>
    </form>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>الرقم</th><th>المريض</th><th>العيادة / الطبيب</th><th>الموعد</th><th>الرسوم</th><th>الحالة</th></tr></thead>
        <tbody>
          ${bookings.length ? bookings.map((booking) => `
            <tr>
              <td><span class="mono">${escapeHtml(booking.publicId)}</span><small>${escapeHtml(formatDateTime(booking.createdAt))}</small></td>
              <td><strong>${escapeHtml(booking.patientName)}</strong><small>${escapeHtml(booking.phone)}</small></td>
              <td>${escapeHtml(booking.clinicName)}<small>${escapeHtml(booking.doctorName)}</small></td>
              <td>${escapeHtml(formatDate(booking.slotDate))}<small>${escapeHtml(formatTime(booking.slotTime))}</small></td>
              <td>${escapeHtml(money(booking.fee))}</td>
              <td>${statusBadge(booking.status, 'booking')}</td>
            </tr>`).join('') : `<tr><td colspan="6">${emptyState('لا توجد حجوزات مطابقة', 'جرّب تغيير التصفية.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function adminReservationsView({ reservations, filters }) {
  return `
    ${pageHead('الإدارة', 'كل طلبات الدواء', 'متابعة طلبات الصيدليات والمخزون.')}
    <form class="filter-bar" data-form="admin-reservations-filter">
      <label class="field"><span>الحالة</span>
        <select name="status">
          <option value=""${selected(filters.status || '', '')}>كل الحالات</option>
          ${['pending', 'confirmed', 'ready', 'completed', 'rejected', 'cancelled', 'expired'].map((status) => `<option value="${status}"${selected(filters.status || '', status)}>${escapeHtml(status)}</option>`).join('')}
        </select>
      </label>
      <label class="field field-grow"><span>بحث</span><input name="q" value="${escapeHtml(filters.q || '')}" placeholder="رقم الطلب، المريض، الهاتف" /></label>
      <button class="btn btn-primary" type="submit">تصفية</button>
    </form>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>الرقم</th><th>المريض</th><th>الصيدلية / الدواء</th><th>الكمية</th><th>القيمة</th><th>الحالة</th></tr></thead>
        <tbody>
          ${reservations.length ? reservations.map((reservation) => `
            <tr>
              <td><span class="mono">${escapeHtml(reservation.publicId)}</span><small>${escapeHtml(formatDateTime(reservation.createdAt))}</small></td>
              <td><strong>${escapeHtml(reservation.patientName)}</strong><small>${escapeHtml(reservation.phone)}</small></td>
              <td>${escapeHtml(reservation.pharmacyName)}<small>${escapeHtml(reservation.medicineName)}</small></td>
              <td>${escapeHtml(String(reservation.quantity))}</td>
              <td>${escapeHtml(money(Number(reservation.price) * Number(reservation.quantity)))}</td>
              <td>${statusBadge(reservation.status, 'reservation')}</td>
            </tr>`).join('') : `<tr><td colspan="6">${emptyState('لا توجد طلبات مطابقة', 'جرّب تغيير التصفية.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function adminAuditView({ events, filters }) {
  return `
    ${pageHead('الإدارة', 'سجل التدقيق', 'كل العمليات الحساسة مع الفاعل والطلب والتفاصيل.')}
    <form class="filter-bar" data-form="admin-audit-filter">
      <label class="field field-grow"><span>الإجراء</span><input name="action" value="${escapeHtml(filters.action || '')}" placeholder="مثال: provider_verify_clinic" /></label>
      <label class="field"><span>دور الفاعل</span>
        <select name="actorRole">
          <option value=""${selected(filters.actorRole || '', '')}>الكل</option>
          ${['patient', 'clinic', 'pharmacy', 'admin', 'anonymous'].map((role) => `<option value="${role}"${selected(filters.actorRole || '', role)}>${escapeHtml(roleLabel(role))}</option>`).join('')}
        </select>
      </label>
      <button class="btn btn-primary" type="submit">تصفية</button>
    </form>
    <div class="timeline">
      ${events.length ? events.map((event) => `
        <article class="timeline-item">
          <div class="timeline-dot"></div>
          <div class="timeline-body">
            <div class="timeline-head"><strong>${escapeHtml(event.action)}</strong><span class="muted">${escapeHtml(formatDateTime(event.createdAt))}</span></div>
            <p>${escapeHtml(event.actorName || 'نظام / زائر')} · ${escapeHtml(roleLabel(event.actorRole))} · ${escapeHtml(event.actorPhone || '')}</p>
            <p class="muted">${escapeHtml(event.entityType || '')} #${escapeHtml(String(event.entityId || ''))} · IP ${escapeHtml(event.ip || '—')}</p>
            <code class="code-block">${escapeHtml(JSON.stringify(event.detail || {}, null, 2))}</code>
          </div>
        </article>`).join('') : emptyState('لا توجد أحداث مطابقة', 'جرّب تغيير الإجراء أو الدور.')}
    </div>`;
}

export function adminMedicinesView({ medicines, filters }) {
  return `
    ${pageHead('الإدارة', 'كتالوج الأدوية', 'أضف الأدوية وعدّل بياناتها أو أوقف ظهورها.', '<a class="btn btn-primary" href="#/admin/medicines/new">إضافة دواء</a>')}
    <form class="filter-bar" data-form="admin-medicines-search">
      <label class="field field-grow"><span>بحث</span><input name="q" value="${escapeHtml(filters.q || '')}" placeholder="الاسم، المادة الفعالة، الباركود" /></label>
      <button class="btn btn-primary" type="submit">بحث</button>
    </form>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>الدواء</th><th>المادة الفعالة</th><th>الشكل / التركيز</th><th>الشركة</th><th>الباركود</th><th>الحالة</th><th></th></tr></thead>
        <tbody>
          ${medicines.length ? medicines.map((medicine) => `
            <tr>
              <td><strong>${escapeHtml(medicine.name)}</strong></td>
              <td>${escapeHtml(medicine.generic)}</td>
              <td>${escapeHtml([medicine.form, medicine.strength].filter(Boolean).join(' · '))}</td>
              <td>${escapeHtml(medicine.company || '—')}</td>
              <td><span class="mono">${escapeHtml(medicine.barcode || '—')}</span></td>
              <td>${medicine.active ? badge('نشط', 'success') : badge('موقوف', 'danger')}</td>
              <td class="actions-cell"><a class="btn btn-ghost btn-xs" href="#/admin/medicines/${medicine.id}">تعديل</a></td>
            </tr>`).join('') : `<tr><td colspan="7">${emptyState('لا توجد أدوية مطابقة', 'جرّب بحثاً آخر.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function adminMedicineFormView({ medicine, mode }) {
  const editing = mode === 'edit';
  return `
    ${pageHead(editing ? 'تعديل دواء' : 'دواء جديد', editing ? medicine.name : 'إضافة دواء', 'بيانات الكتالوج تظهر للمرضى والصيدليات.', '<a class="btn btn-ghost" href="#/admin/medicines">رجوع</a>')}
    <div class="card form-card">
      <form class="form-grid" data-form="admin-medicine" ${editing ? `data-id="${medicine.id}"` : ''}>
        <label class="field"><span>الاسم التجاري</span><input name="name" value="${escapeHtml(medicine?.name || '')}" required /></label>
        <label class="field"><span>المادة الفعالة</span><input name="generic" value="${escapeHtml(medicine?.generic || '')}" required /></label>
        <div class="form-two">
          <label class="field"><span>الشكل</span><input name="form" value="${escapeHtml(medicine?.form || '')}" placeholder="أقراص، شراب…" /></label>
          <label class="field"><span>التركيز</span><input name="strength" value="${escapeHtml(medicine?.strength || '')}" placeholder="500 مج" /></label>
        </div>
        <label class="field"><span>الشركة</span><input name="company" value="${escapeHtml(medicine?.company || '')}" /></label>
        <label class="field"><span>الباركود</span><input name="barcode" value="${escapeHtml(medicine?.barcode || '')}" /></label>
        <label class="field"><span>صورة الدواء (رابط URL)</span><input name="image" type="url" value="${escapeHtml(medicine?.image || '')}" placeholder="https://…" /></label>
        <label class="check-row"><input type="checkbox" name="active" ${medicine ? (medicine.active ? 'checked' : '') : 'checked'} /><span>الدواء نشط ويظهر في الكتالوج</span></label>
        <button class="btn btn-primary" type="submit">${editing ? 'حفظ التعديلات' : 'إضافة الدواء'}</button>
      </form>
    </div>`;
}
