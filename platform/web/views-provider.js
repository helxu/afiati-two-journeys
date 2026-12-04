import {
  badge,
  escapeHtml,
  formatDate,
  formatDateTime,
  formatTime,
  money,
  offerStatusLabel,
  providerStatusLabel,
  selected,
  statusBadge,
  todayInputValue,
  truncate,
} from './lib.js';
import { emptyState, pageHead, statCard } from './views.js';

function pendingProviderCard(profile, type) {
  const title = type === 'clinic' ? 'عيادتك' : 'صيدليتك';
  return `
    <div class="pending-card">
      <span class="pending-icon">⏳</span>
      <div>
        <span class="eyebrow">حالة التحقق</span>
        <h2>${escapeHtml(title)} بانتظار مراجعة الإدارة</h2>
        <p>${profile.status === 'rejected'
          ? `سبب الرفض: ${escapeHtml(profile.rejectionReason || 'غير محدد')}`
          : 'أكملت التسجيل، وستظهر خدماتك للعامة بعد تحقق الإدارة من الترخيص والبيانات.'}</p>
        <div class="pending-actions">
          <a class="btn btn-primary" href="#/${type}/profile">تعديل ملف المنشأة</a>
          ${profile.status === 'rejected' ? `<button class="btn btn-ghost" type="button" data-action="${type}-resubmit">إعادة إرسال الطلب</button>` : ''}
        </div>
      </div>
    </div>
    <div class="steps-grid">
      <div class="step-card"><span>1</span><strong>إكمال البيانات</strong><p>الاسم والعنوان والترخيص.</p></div>
      <div class="step-card"><span>2</span><strong>مراجعة الإدارة</strong><p>تحقق يدوي من الطلب.</p></div>
      <div class="step-card"><span>3</span><strong>فتح الخدمات</strong><p>ظهور المنشأة للعامة.</p></div>
    </div>`;
}

export function clinicDashboardView({ profile, stats }) {
  if (profile.status !== 'verified') {
    return `
      ${pageHead('لوحة العيادة', profile.name, 'إدارة الحجوزات والأطباء والمواعيد بعد التحقق.')}
      ${pendingProviderCard(profile, 'clinic')}`;
  }
  return `
    ${pageHead('لوحة العيادة', profile.name, 'نظرة سريعة على الحجوزات والمواعيد.', '<a class="btn btn-primary" href="#/clinic/bookings">إدارة الحجوزات</a>')}
    <div class="stats-grid">
      ${statCard('حجوزات بانتظار التأكيد', stats.bookings.pending, 'تحتاج إجراءً', 'warning')}
      ${statCard('حجوزات اليوم', stats.bookings.today, 'مؤكدة أو معلقة')}
      ${statCard('الأطباء النشطون', stats.doctors, 'داخل العيادة')}
      ${statCard('مواعيد مفتوحة', stats.openSlots, 'متاحة للحجز')}
      ${statCard('زيارات مكتملة', stats.bookings.completed, 'كل الفترات')}
      ${statCard('إجمالي الرسوم المكتملة', money(stats.revenue), 'تجريبي', 'success')}
    </div>
    <div class="quick-grid">
      <a class="quick-card" href="#/clinic/bookings"><strong>الحجوزات</strong><span>تأكيد، رفض، إكمال، إعادة جدولة</span></a>
      <a class="quick-card" href="#/clinic/doctors"><strong>الأطباء</strong><span>إضافة وتعديل أطباء العيادة</span></a>
      <a class="quick-card" href="#/clinic/slots"><strong>المواعيد</strong><span>إنشاء مواعيد وحذف المتاح</span></a>
      <a class="quick-card" href="#/clinic/profile"><strong>ملف العيادة</strong><span>البيانات والترخيص</span></a>
    </div>`;
}

export function clinicBookingsView({ bookings, doctors, filters }) {
  const statusOptions = [
    ['', 'كل الحالات'],
    ['pending', 'بانتظار التأكيد'],
    ['confirmed', 'مؤكد'],
    ['completed', 'مكتمل'],
    ['rejected', 'مرفوض'],
    ['cancelled', 'ملغى'],
    ['no_show', 'لم يحضر'],
  ];
  return `
    ${pageHead('عيادة', 'الحجوزات', 'أكّد الحجوزات الجديدة أو أعد جدولتها أو أكمل الزيارات.')}
    <form class="filter-bar" data-form="clinic-bookings-filter">
      <label class="field"><span>الحالة</span><select name="status">${statusOptions.map(([value, label]) => `<option value="${value}"${selected(filters.status || '', value)}>${escapeHtml(label)}</option>`).join('')}</select></label>
      <label class="field"><span>الطبيب</span><select name="doctorId"><option value="">كل الأطباء</option>${doctors.map((doctor) => `<option value="${doctor.id}"${selected(filters.doctorId || '', doctor.id)}>${escapeHtml(doctor.name)}</option>`).join('')}</select></label>
      <label class="field"><span>التاريخ</span><input name="date" type="date" value="${escapeHtml(filters.date || '')}" /></label>
      <button class="btn btn-primary" type="submit">تصفية</button>
    </form>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>الرقم</th><th>المريض</th><th>الطبيب</th><th>الموعد</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${bookings.length ? bookings.map((booking) => `
            <tr>
              <td><span class="mono">${escapeHtml(booking.publicId)}</span></td>
              <td><strong>${escapeHtml(booking.patientName)}</strong><small>${escapeHtml(booking.phone)}</small></td>
              <td>${escapeHtml(booking.doctorName)}<small>${escapeHtml(booking.specialty)}</small></td>
              <td>${escapeHtml(formatDate(booking.slotDate))}<small>${escapeHtml(formatTime(booking.slotTime))}</small></td>
              <td>${statusBadge(booking.status, 'booking')}${booking.reason ? `<small class="danger-text">${escapeHtml(truncate(booking.reason, 50))}</small>` : ''}</td>
              <td class="actions-cell">
                <a class="btn btn-ghost btn-xs" href="#/clinic/bookings/${booking.id}">تفاصيل</a>
                ${booking.status === 'pending' ? `<button class="btn btn-primary btn-xs" type="button" data-action="clinic-confirm-booking" data-id="${booking.id}">تأكيد</button>` : ''}
                ${booking.status === 'pending' ? `<button class="btn btn-danger btn-xs" type="button" data-action="clinic-reject-booking" data-id="${booking.id}">رفض</button>` : ''}
                ${booking.status === 'confirmed' ? `<button class="btn btn-primary btn-xs" type="button" data-action="clinic-complete-booking" data-id="${booking.id}">إكمال</button>` : ''}
                ${booking.status === 'confirmed' ? `<button class="btn btn-ghost btn-xs" type="button" data-action="clinic-no-show-booking" data-id="${booking.id}">لم يحضر</button>` : ''}
                ${['pending', 'confirmed'].includes(booking.status) ? `<a class="btn btn-ghost btn-xs" href="#/clinic/bookings/${booking.id}">إعادة جدولة</a>` : ''}
              </td>
            </tr>`).join('') : `<tr><td colspan="6">${emptyState('لا توجد حجوزات', 'ستظهر الحجوزات الجديدة هنا.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function clinicBookingDetailView({ booking, slots }) {
  const groups = new Map();
  for (const slot of slots || []) {
    if (!groups.has(slot.slotDate)) groups.set(slot.slotDate, []);
    groups.get(slot.slotDate).push(slot);
  }
  const canReschedule = ['pending', 'confirmed'].includes(booking.status);
  return `
    ${pageHead('حجز', booking.publicId, 'تفاصيل الحجز وإعادة الجدولة والملاحظات الداخلية.', '<a class="btn btn-ghost" href="#/clinic/bookings">رجوع للحجوزات</a>')}
    <div class="two-column">
      <div class="card">
        <div class="record-head">
          <div><span class="record-kicker">${escapeHtml(booking.publicId)}</span><h2>${escapeHtml(booking.patientName)}</h2><p>${escapeHtml(booking.phone)}</p></div>
          ${statusBadge(booking.status, 'booking')}
        </div>
        <dl class="summary-list">
          <div><dt>الطبيب</dt><dd>${escapeHtml(booking.doctorName)} · ${escapeHtml(booking.specialty)}</dd></div>
          <div><dt>الموعد</dt><dd>${escapeHtml(formatDate(booking.slotDate, { weekday: true }))} — ${escapeHtml(formatTime(booking.slotTime))}</dd></div>
          <div><dt>الرسوم</dt><dd>${escapeHtml(money(booking.fee))}</dd></div>
          <div><dt>أُنشئ</dt><dd>${escapeHtml(formatDateTime(booking.createdAt))}</dd></div>
          ${booking.reason ? `<div><dt>السبب</dt><dd>${escapeHtml(booking.reason)}</dd></div>` : ''}
        </dl>
        <form class="form-grid" data-form="clinic-booking-note" data-id="${booking.id}">
          <label class="field"><span>ملاحظة داخلية (لا تظهر للمريض)</span><textarea name="note" rows="3">${escapeHtml(booking.internalNote || '')}</textarea></label>
          <button class="btn btn-ghost" type="submit">حفظ الملاحظة</button>
        </form>
      </div>
      <aside class="card">
        <h3>إعادة الجدولة</h3>
        ${canReschedule
          ? (groups.size
            ? [...groups.entries()].map(([date, daySlots]) => `
              <section class="slot-day compact">
                <h4>${escapeHtml(formatDate(date, { weekday: true }))}</h4>
                <div class="slot-grid">
                  ${daySlots.map((slot) => `<button class="slot-button" type="button" data-action="clinic-reschedule" data-id="${booking.id}" data-slot-id="${slot.id}">${escapeHtml(formatTime(slot.slotTime))}</button>`).join('')}
                </div>
              </section>`).join('')
            : emptyState('لا توجد مواعيد مفتوحة', 'أضف مواعيد من صفحة المواعيد أولاً.'))
          : '<p class="muted">لا يمكن إعادة جدولة حجز في هذه الحالة.</p>'}
      </aside>
    </div>`;
}

export function clinicDoctorsView({ doctors }) {
  return `
    ${pageHead('عيادة', 'الأطباء', 'أضف أطباء العيادة وحدّث بياناتهم.', '<a class="btn btn-primary" href="#/clinic/doctors/new">إضافة طبيب</a>')}
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>الطبيب</th><th>التخصص</th><th>الرسوم</th><th>الخبرة</th><th>مواعيد مفتوحة</th><th>الحالة</th><th></th></tr></thead>
        <tbody>
          ${doctors.length ? doctors.map((doctor) => `
            <tr>
              <td><strong>${escapeHtml(doctor.name)}</strong><small>★ ${escapeHtml(String(doctor.rating || '—'))}</small></td>
              <td>${escapeHtml(doctor.specialty)}</td>
              <td>${escapeHtml(money(doctor.fee))}</td>
              <td>${escapeHtml(String(doctor.experience))} سنوات</td>
              <td>${escapeHtml(String(doctor.openSlots || 0))}</td>
              <td>${doctor.active ? badge('نشط', 'success') : badge('موقوف', 'danger')}</td>
              <td class="actions-cell">
                <a class="btn btn-ghost btn-xs" href="#/clinic/doctors/${doctor.id}">تعديل</a>
                ${doctor.active ? `<button class="btn btn-danger btn-xs" type="button" data-action="clinic-deactivate-doctor" data-id="${doctor.id}">إيقاف</button>` : ''}
              </td>
            </tr>`).join('') : `<tr><td colspan="7">${emptyState('لا يوجد أطباء', 'أضف أول طبيب للعيادة.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function clinicDoctorFormView({ doctor, mode }) {
  const editing = mode === 'edit';
  return `
    ${pageHead(editing ? 'تعديل طبيب' : 'طبيب جديد', editing ? doctor.name : 'إضافة طبيب', 'بيانات الطبيب تظهر للمرضى بعد إضافتها.', '<a class="btn btn-ghost" href="#/clinic/doctors">رجوع</a>')}
    <div class="card form-card">
      <form class="form-grid" data-form="clinic-doctor" ${editing ? `data-id="${doctor.id}"` : ''}>
        <label class="field"><span>اسم الطبيب</span><input name="name" value="${escapeHtml(doctor?.name || '')}" placeholder="د. الاسم" required /></label>
        <label class="field"><span>التخصص</span><input name="specialty" value="${escapeHtml(doctor?.specialty || '')}" placeholder="باطنة، قلب، أطفال…" required /></label>
        <div class="form-two">
          <label class="field"><span>الرسوم (ريال)</span><input name="fee" type="number" min="1" value="${escapeHtml(String(doctor?.fee || 5000))}" required /></label>
          <label class="field"><span>سنوات الخبرة</span><input name="experience" type="number" min="0" value="${escapeHtml(String(doctor?.experience || 5))}" required /></label>
        </div>
        <label class="field"><span>أيام العمل</span><input name="days" value="${escapeHtml(doctor?.days || 'السبت – الخميس')}" /></label>
        <label class="field"><span>نبذة</span><textarea name="bio" rows="3" placeholder="مجالات الخبرة والمتابعة">${escapeHtml(doctor?.bio || '')}</textarea></label>
        <label class="field"><span>صورة الطبيب (رابط URL)</span><input name="image" type="url" value="${escapeHtml(doctor?.image || '')}" placeholder="https://…" /></label>
        <label class="check-row"><input type="checkbox" name="active" ${doctor ? (doctor.active ? 'checked' : '') : 'checked'} /><span>الطبيب نشط ويظهر للمرضى</span></label>
        <button class="btn btn-primary" type="submit">${editing ? 'حفظ التعديلات' : 'إضافة الطبيب'}</button>
      </form>
    </div>`;
}

export function clinicSlotsView({ doctors, selectedDoctorId, slots, date }) {
  const times = ['09:00', '10:30', '12:00', '16:00', '17:30'];
  return `
    ${pageHead('عيادة', 'المواعيد', 'أنشئ مواعيد متاحة واحذف ما لم يُحجز بعد.', '<a class="btn btn-ghost" href="#/clinic/doctors">إدارة الأطباء</a>')}
    <form class="filter-bar" data-form="clinic-slots-filter">
      <label class="field field-grow"><span>الطبيب</span>
        <select name="doctorId">${doctors.map((doctor) => `<option value="${doctor.id}"${selected(selectedDoctorId, doctor.id)}>${escapeHtml(doctor.name)} — ${escapeHtml(doctor.specialty)}</option>`).join('')}</select>
      </label>
      <button class="btn btn-primary" type="submit">عرض المواعيد</button>
    </form>
    ${selectedDoctorId ? `
      <div class="two-column">
        <div class="card">
          <h3>إضافة مواعيد</h3>
          <form class="form-grid" data-form="clinic-slots">
            <input type="hidden" name="doctorId" value="${selectedDoctorId}" />
            <label class="field"><span>التاريخ</span><input name="date" type="date" min="${todayInputValue()}" value="${escapeHtml(date || todayInputValue())}" required /></label>
            <div class="field"><span>الأوقات</span>
              <div class="time-checks">${times.map((time) => `<label class="check-chip"><input type="checkbox" name="times" value="${time}" /><span>${escapeHtml(formatTime(time))}</span></label>`).join('')}</div>
            </div>
            <button class="btn btn-primary" type="submit">إضافة المواعيد المحددة</button>
          </form>
        </div>
        <div class="card">
          <h3>المواعيد القادمة</h3>
          <div class="table-wrap compact-table">
            <table class="data-table">
              <thead><tr><th>التاريخ</th><th>الوقت</th><th>الحالة</th><th></th></tr></thead>
              <tbody>
                ${slots.length ? slots.map((slot) => `
                  <tr>
                    <td>${escapeHtml(formatDate(slot.slotDate))}</td>
                    <td>${escapeHtml(formatTime(slot.slotTime))}</td>
                    <td>${slot.status === 'open' ? badge('مفتوح', 'success') : slot.status === 'booked' ? badge('محجوز', 'info') : badge('مغلق', 'neutral')}</td>
                    <td>${slot.status === 'open' ? `<button class="btn btn-danger btn-xs" type="button" data-action="clinic-delete-slot" data-id="${slot.id}">حذف</button>` : ''}</td>
                  </tr>`).join('') : `<tr><td colspan="4">${emptyState('لا توجد مواعيد', 'أضف مواعيد للطبيب.')}</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>` : emptyState('أضف طبيباً أولاً', 'تحتاج إلى طبيب نشط قبل إنشاء المواعيد.', '<a class="btn btn-primary" href="#/clinic/doctors/new">إضافة طبيب</a>')}`;
}

export function clinicProfileView({ profile }) {
  const disabled = profile.status === 'suspended' ? 'disabled' : '';
  return `
    ${pageHead('عيادة', 'ملف العيادة', 'بيانات المنشأة والترخيص وحالة التحقق.', '<a class="btn btn-ghost" href="#/clinic">رجوع</a>')}
    <div class="two-column">
      <div class="card">
        <form class="form-grid" data-form="clinic-profile">
          <label class="field"><span>اسم العيادة</span><input name="name" value="${escapeHtml(profile.name)}" ${disabled} required /></label>
          <div class="form-two">
            <label class="field"><span>المدينة</span><input name="city" value="${escapeHtml(profile.city)}" ${disabled} required /></label>
            <label class="field"><span>المنطقة</span><input name="area" value="${escapeHtml(profile.area)}" ${disabled} required /></label>
          </div>
          <label class="field"><span>العنوان</span><input name="address" value="${escapeHtml(profile.address)}" ${disabled} required /></label>
          <label class="field"><span>هاتف العيادة</span><input name="phone" type="tel" value="${escapeHtml(profile.phone)}" ${disabled} required /></label>
          <label class="field"><span>نبذة</span><textarea name="description" rows="4" ${disabled}>${escapeHtml(profile.description || '')}</textarea></label>
          <button class="btn btn-primary" type="submit" ${disabled}>حفظ بيانات العيادة</button>
        </form>
      </div>
      <aside class="summary-card">
        <span class="eyebrow">حالة المنشأة</span>
        <h3>${escapeHtml(profile.name)}</h3>
        <div class="summary-list">
          <div><dt>التحقق</dt><dd>${statusBadge(profile.status, 'provider')}</dd></div>
          <div><dt>رقم الترخيص</dt><dd>${escapeHtml(profile.licenseNumber || '—')}</dd></div>
          <div><dt>أُنشئ</dt><dd>${escapeHtml(formatDateTime(profile.createdAt))}</dd></div>
          ${profile.verifiedAt ? `<div><dt>تم التحقق</dt><dd>${escapeHtml(formatDateTime(profile.verifiedAt))}</dd></div>` : ''}
          ${profile.rejectionReason ? `<div><dt>سبب الرفض</dt><dd>${escapeHtml(profile.rejectionReason)}</dd></div>` : ''}
        </div>
        ${profile.status !== 'verified' ? `<button class="btn btn-ghost btn-block" type="button" data-action="clinic-resubmit">إعادة إرسال طلب التحقق</button>` : ''}
      </aside>
    </div>`;
}

export function pharmacyDashboardView({ profile, stats }) {
  if (profile.status !== 'verified') {
    return `
      ${pageHead('لوحة الصيدلية', profile.name, 'إدارة العروض والمخزون وطلبات الدواء بعد التحقق.')}
      ${pendingProviderCard(profile, 'pharmacy')}`;
  }
  return `
    ${pageHead('لوحة الصيدلية', profile.name, 'نظرة سريعة على المخزون والطلبات.', '<a class="btn btn-primary" href="#/pharmacy/reservations">إدارة الطلبات</a>')}
    <div class="stats-grid">
      ${statCard('طلبات بانتظار التأكيد', stats.reservations.pending, 'تحتاج إجراءً', 'warning')}
      ${statCard('جاهز للاستلام', stats.reservations.ready, 'بانتظار المريض')}
      ${statCard('طلبات اليوم', stats.reservations.today, 'كل الحالات')}
      ${statCard('أصناف منخفضة', stats.offers.lowStock, 'كمية محدودة', 'warning')}
      ${statCard('نفدت الكمية', stats.offers.outOfStock, 'تحتاج تحديثاً', 'danger')}
      ${statCard('إيراد الطلبات المكتملة', money(stats.revenue), 'تجريبي', 'success')}
    </div>
    <div class="quick-grid">
      <a class="quick-card" href="#/pharmacy/reservations"><strong>طلبات الدواء</strong><span>تأكيد، تجهيز، استلام، رفض</span></a>
      <a class="quick-card" href="#/pharmacy/offers"><strong>العروض والمخزون</strong><span>أسعار وكميات الأدوية</span></a>
      <a class="quick-card" href="#/pharmacy/profile"><strong>ملف الصيدلية</strong><span>البيانات والترخيص</span></a>
    </div>`;
}

export function pharmacyOffersView({ offers, filters }) {
  return `
    ${pageHead('صيدلية', 'العروض والمخزون', 'أضف أدوية من الكتالوج وحدّث السعر والكمية.', '<a class="btn btn-primary" href="#/pharmacy/offers/new">إضافة دواء</a>')}
    <form class="filter-bar" data-form="pharmacy-offers-search">
      <label class="field field-grow"><span>بحث</span><input name="q" value="${escapeHtml(filters.q || '')}" placeholder="اسم الدواء أو المادة الفعالة" /></label>
      <label class="field"><span>الحالة</span>
        <select name="status">
          <option value=""${selected(filters.status || '', '')}>كل الحالات</option>
          ${['in_stock', 'low_stock', 'out_of_stock'].map((status) => `<option value="${status}"${selected(filters.status || '', status)}>${escapeHtml(offerStatusLabel(status))}</option>`).join('')}
        </select>
      </label>
      <button class="btn btn-primary" type="submit">تصفية</button>
    </form>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>الدواء</th><th>السعر</th><th>الكمية</th><th>الحالة</th><th>آخر تحديث</th><th></th></tr></thead>
        <tbody>
          ${offers.length ? offers.map((offer) => `
            <tr>
              <td><strong>${escapeHtml(offer.medicineName)}</strong><small>${escapeHtml(offer.generic)} · ${escapeHtml(offer.form || '')} ${escapeHtml(offer.strength || '')}</small></td>
              <td>${escapeHtml(money(offer.price))}</td>
              <td>${escapeHtml(String(offer.quantity))}</td>
              <td>${statusBadge(offer.status, 'offer')}</td>
              <td>${escapeHtml(formatDateTime(offer.updatedAt))}</td>
              <td class="actions-cell">
                <a class="btn btn-ghost btn-xs" href="#/pharmacy/offers/${offer.id}">تعديل</a>
                ${offer.status !== 'out_of_stock' ? `<button class="btn btn-danger btn-xs" type="button" data-action="pharmacy-disable-offer" data-id="${offer.id}">إيقاف</button>` : ''}
              </td>
            </tr>`).join('') : `<tr><td colspan="6">${emptyState('لا توجد عروض', 'أضف أول دواء إلى مخزون الصيدلية.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function pharmacyOfferFormView({ offer, medicines, mode }) {
  const editing = mode === 'edit';
  if (!editing && !medicines.length) {
    return `
      ${pageHead('صيدلية', 'إضافة دواء', 'اختر دواءً من كتالوج المنصة.')}
      ${emptyState('الكتالوج فارغ', 'لا توجد أدوية نشطة في الكتالوج حالياً.', '<a class="btn btn-ghost" href="#/pharmacy/offers">رجوع</a>')}`;
  }
  return `
    ${pageHead(editing ? 'تعديل عرض' : 'دواء جديد', editing ? offer.medicineName : 'إضافة دواء', 'الكمية تحدد حالة التوفر تلقائياً.', '<a class="btn btn-ghost" href="#/pharmacy/offers">رجوع</a>')}
    <div class="card form-card">
      <form class="form-grid" data-form="pharmacy-offer" ${editing ? `data-id="${offer.id}"` : ''}>
        ${editing
          ? `<div class="selected-medicine"><span class="medicine-icon">💊</span><div><strong>${escapeHtml(offer.medicineName)}</strong><small>${escapeHtml(offer.generic)}</small></div></div><input type="hidden" name="medicineId" value="${offer.medicineId}" />`
          : `<label class="field"><span>الدواء</span><select name="medicineId" required><option value="">اختر دواءً…</option>${medicines.map((medicine) => `<option value="${medicine.id}">${escapeHtml(medicine.name)} — ${escapeHtml(medicine.generic)} ${escapeHtml(medicine.strength || '')}</option>`).join('')}</select></label>`}
        <div class="form-two">
          <label class="field"><span>السعر (ريال)</span><input name="price" type="number" min="1" value="${escapeHtml(String(offer?.price || 800))}" required /></label>
          <label class="field"><span>الكمية</span><input name="quantity" type="number" min="0" value="${escapeHtml(String(offer?.quantity ?? 10))}" required /></label>
        </div>
        <div class="form-note">عند وصول الكمية إلى صفر يصبح العرض غير متوفر ويُخفى من البحث العام.</div>
        <button class="btn btn-primary" type="submit">${editing ? 'حفظ التعديلات' : 'إضافة العرض'}</button>
      </form>
    </div>`;
}

export function pharmacyReservationsView({ reservations, filters }) {
  const statusOptions = [
    ['', 'كل الحالات'],
    ['pending', 'بانتظار التأكيد'],
    ['confirmed', 'مؤكد'],
    ['ready', 'جاهز للاستلام'],
    ['completed', 'تم الاستلام'],
    ['rejected', 'مرفوض'],
    ['cancelled', 'ملغى'],
    ['expired', 'منتهي'],
  ];
  return `
    ${pageHead('صيدلية', 'طلبات الدواء', 'أكّد الطلبات، جهّزها، وسجّل الاستلام أو الرفض.')}
    <form class="filter-bar" data-form="pharmacy-reservations-filter">
      <label class="field"><span>الحالة</span><select name="status">${statusOptions.map(([value, label]) => `<option value="${value}"${selected(filters.status || '', value)}>${escapeHtml(label)}</option>`).join('')}</select></label>
      <button class="btn btn-primary" type="submit">تصفية</button>
    </form>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>الرقم</th><th>المريض</th><th>الدواء</th><th>الكمية</th><th>القيمة</th><th>الحالة</th><th>إجراءات</th></tr></thead>
        <tbody>
          ${reservations.length ? reservations.map((reservation) => `
            <tr>
              <td><span class="mono">${escapeHtml(reservation.publicId)}</span><small>${escapeHtml(formatDateTime(reservation.createdAt))}</small></td>
              <td><strong>${escapeHtml(reservation.patientName)}</strong><small>${escapeHtml(reservation.phone)}</small></td>
              <td>${escapeHtml(reservation.medicineName)}<small>${escapeHtml(reservation.generic)}</small></td>
              <td>${escapeHtml(String(reservation.quantity))}</td>
              <td>${escapeHtml(money(Number(reservation.price) * Number(reservation.quantity)))}</td>
              <td>${statusBadge(reservation.status, 'reservation')}${reservation.reason ? `<small class="danger-text">${escapeHtml(truncate(reservation.reason, 50))}</small>` : ''}</td>
              <td class="actions-cell">
                ${reservation.status === 'pending' ? `<button class="btn btn-primary btn-xs" type="button" data-action="pharmacy-confirm-reservation" data-id="${reservation.id}">تأكيد</button>` : ''}
                ${['pending', 'confirmed'].includes(reservation.status) ? `<button class="btn btn-ghost btn-xs" type="button" data-action="pharmacy-ready-reservation" data-id="${reservation.id}">جاهز</button>` : ''}
                ${['confirmed', 'ready'].includes(reservation.status) ? `<button class="btn btn-primary btn-xs" type="button" data-action="pharmacy-complete-reservation" data-id="${reservation.id}">استلام</button>` : ''}
                ${['pending', 'confirmed'].includes(reservation.status) ? `<button class="btn btn-danger btn-xs" type="button" data-action="pharmacy-reject-reservation" data-id="${reservation.id}">رفض</button>` : ''}
              </td>
            </tr>`).join('') : `<tr><td colspan="7">${emptyState('لا توجد طلبات', 'ستظهر طلبات المرضى هنا.')}</td></tr>`}
        </tbody>
      </table>
    </div>`;
}

export function pharmacyProfileView({ profile }) {
  const disabled = profile.status === 'suspended' ? 'disabled' : '';
  return `
    ${pageHead('صيدلية', 'ملف الصيدلية', 'بيانات المنشأة والترخيص وحالة التحقق.', '<a class="btn btn-ghost" href="#/pharmacy">رجوع</a>')}
    <div class="two-column">
      <div class="card">
        <form class="form-grid" data-form="pharmacy-profile">
          <label class="field"><span>اسم الصيدلية</span><input name="name" value="${escapeHtml(profile.name)}" ${disabled} required /></label>
          <div class="form-two">
            <label class="field"><span>المدينة</span><input name="city" value="${escapeHtml(profile.city)}" ${disabled} required /></label>
            <label class="field"><span>المنطقة</span><input name="area" value="${escapeHtml(profile.area)}" ${disabled} required /></label>
          </div>
          <label class="field"><span>العنوان</span><input name="address" value="${escapeHtml(profile.address)}" ${disabled} required /></label>
          <label class="field"><span>هاتف الصيدلية</span><input name="phone" type="tel" value="${escapeHtml(profile.phone)}" ${disabled} required /></label>
          <label class="field"><span>نبذة</span><textarea name="description" rows="4" ${disabled}>${escapeHtml(profile.description || '')}</textarea></label>
          <button class="btn btn-primary" type="submit" ${disabled}>حفظ بيانات الصيدلية</button>
        </form>
      </div>
      <aside class="summary-card">
        <span class="eyebrow">حالة المنشأة</span>
        <h3>${escapeHtml(profile.name)}</h3>
        <div class="summary-list">
          <div><dt>التحقق</dt><dd>${statusBadge(profile.status, 'provider')}</dd></div>
          <div><dt>رقم الترخيص</dt><dd>${escapeHtml(profile.licenseNumber || '—')}</dd></div>
          <div><dt>أُنشئ</dt><dd>${escapeHtml(formatDateTime(profile.createdAt))}</dd></div>
          ${profile.verifiedAt ? `<div><dt>تم التحقق</dt><dd>${escapeHtml(formatDateTime(profile.verifiedAt))}</dd></div>` : ''}
          ${profile.rejectionReason ? `<div><dt>سبب الرفض</dt><dd>${escapeHtml(profile.rejectionReason)}</dd></div>` : ''}
        </div>
        ${profile.status !== 'verified' ? `<button class="btn btn-ghost btn-block" type="button" data-action="pharmacy-resubmit">إعادة إرسال طلب التحقق</button>` : ''}
      </aside>
    </div>`;
}
