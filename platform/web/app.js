import { ApiError, api, clearToken, getToken, setToken } from './api.js';
import { queryString } from './lib.js';
import {
  accountView,
  authPage,
  bookingFormView,
  doctorDetailView,
  doctorSearchView,
  emptyState,
  errorView,
  homeForRole,
  layout,
  loadingView,
  medicineDetailView,
  medicineSearchView,
  notFoundView,
  notificationsView,
  patientBookingsView,
  patientHome,
  patientReservationsView,
  reservationFormView,
} from './views.js';
import {
  clinicBookingDetailView,
  clinicBookingsView,
  clinicDashboardView,
  clinicDoctorFormView,
  clinicDoctorsView,
  clinicProfileView,
  clinicSlotsView,
  pharmacyDashboardView,
  pharmacyOfferFormView,
  pharmacyOffersView,
  pharmacyProfileView,
  pharmacyReservationsView,
} from './views-provider.js';
import {
  adminAuditView,
  adminBookingsView,
  adminDashboardView,
  adminMedicineFormView,
  adminMedicinesView,
  adminProvidersView,
  adminReservationsView,
  adminUsersView,
} from './views-admin.js';

const state = {
  user: null,
  provider: null,
  unread: 0,
  loading: false,
  error: '',
  content: '',
  active: '',
  authMode: 'login',
  loadSeq: 0,
};

function appRoot() {
  return document.querySelector('#app');
}

function parseRoute() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const queryIndex = raw.indexOf('?');
  const pathPart = queryIndex >= 0 ? raw.slice(0, queryIndex) : raw;
  const queryPart = queryIndex >= 0 ? raw.slice(queryIndex + 1) : '';
  let path = pathPart || '/';
  try {
    path = decodeURIComponent(path);
  } catch {
    path = pathPart || '/';
  }
  return {
    path,
    segments: path.split('/').filter(Boolean),
    query: new URLSearchParams(queryPart),
  };
}

function navigate(path) {
  const target = `#${path}`;
  if (location.hash === target) loadRoute();
  else location.hash = target;
}

function clientRequestId() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return `client-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function toast(message, type = 'info') {
  const element = document.querySelector('#toast');
  if (!element) return;
  element.textContent = message;
  element.className = `toast is-visible toast-${type}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    element.className = 'toast';
  }, 3600);
}

async function refreshWithToast(message, type = 'success') {
  toast(message, type);
  await loadRoute();
}

function setBusy(element, busy, label = 'جارٍ التنفيذ…') {
  if (!element || !(element instanceof HTMLElement)) return;
  if (busy) {
    if (element.dataset.busy === 'true') return;
    element.dataset.busy = 'true';
    element._originalContent = element.innerHTML;
    element.disabled = true;
    element.classList.add('is-busy');
    element.setAttribute('aria-busy', 'true');
    const compact = element.classList.contains('btn-xs') || element.classList.contains('slot-button');
    element.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${compact ? 'جارٍ…' : label}</span>`;
    return;
  }
  if (element.dataset.busy !== 'true') return;
  element.disabled = false;
  element.classList.remove('is-busy');
  element.removeAttribute('aria-busy');
  if (typeof element._originalContent === 'string') {
    element.innerHTML = element._originalContent;
    delete element._originalContent;
  }
  delete element.dataset.busy;
}

function renderAuth() {
  const route = parseRoute();
  state.authMode = route.path === '/register' ? 'register' : 'login';
  state.loading = false;
  state.error = '';
  appRoot().innerHTML = authPage(state.authMode);
}

function render() {
  if (!state.user) {
    renderAuth();
    return;
  }
  const content = state.loading
    ? loadingView()
    : state.error
      ? errorView(state.error)
      : state.content || '';
  appRoot().innerHTML = layout({
    user: state.user,
    provider: state.provider,
    unread: state.unread,
    active: state.active,
    content,
    demo: true,
  });
}

function bootLoading() {
  appRoot().innerHTML = `
    <div class="boot-screen">
      <div class="brand brand-light">
        <span class="brand-mark">ع</span>
        <span class="brand-text"><strong>عافيتي</strong><small>منصة الرعاية الصحية</small></span>
      </div>
      <span class="spinner" aria-hidden="true"></span>
      <p>صحتك تبدأ من هنا</p>
      <small class="boot-note">جارٍ فتح الجلسة…</small>
    </div>`;
}

function applySession(payload) {
  setToken(payload.token);
  state.user = payload.user;
  state.provider = payload.provider || null;
  state.unread = Number(payload.unreadNotifications || 0);
}

function applyMe(payload) {
  state.user = payload.user;
  state.provider = payload.provider || null;
  state.unread = Number(payload.unreadNotifications || 0);
}

function applyProfile(profile) {
  const type = state.user?.role === 'pharmacy' ? 'pharmacy' : 'clinic';
  state.provider = {
    ...(state.provider || {}),
    type,
    id: profile.id,
    name: profile.name,
    city: profile.city,
    area: profile.area,
    status: profile.status,
    rejectionReason: profile.rejectionReason,
    licenseNumber: profile.licenseNumber,
  };
}

async function handleError(error, { forLoad = false } = {}) {
  if (error instanceof ApiError && error.status === 401) {
    clearToken();
    state.user = null;
    state.provider = null;
    state.unread = 0;
    state.loading = false;
    state.error = '';
    if (location.hash !== '#/login') location.hash = '#/login';
    else renderAuth();
    toast('انتهت الجلسة. سجّل الدخول من جديد.', 'error');
    return;
  }
  const message = error instanceof ApiError ? error.message : (error?.message || 'تعذر إكمال الطلب');
  if (forLoad) {
    state.loading = false;
    state.error = message;
    render();
  } else {
    toast(message, 'error');
  }
}

async function doLogin(phone, password) {
  try {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: { phone, password },
    });
    applySession(result);
    toast(`مرحباً ${result.user.name}`, 'success');
    navigate(homeForRole(result.user.role));
  } catch (error) {
    await handleError(error);
  }
}

async function doLogout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch {
    /* ignore expired sessions */
  }
  clearToken();
  state.user = null;
  state.provider = null;
  state.unread = 0;
  state.loading = false;
  state.error = '';
  state.content = '';
  if (location.hash !== '#/login') location.hash = '#/login';
  else renderAuth();
  toast('تم تسجيل الخروج', 'info');
}

async function loadRoute() {
  if (!state.user) {
    renderAuth();
    return;
  }

  const route = parseRoute();
  const path = route.path;
  const home = homeForRole(state.user.role);
  const roleRoot = `/${state.user.role === 'admin' ? 'admin' : state.user.role}`;

  if (path === '/' || path === '/login' || path === '/register') {
    navigate(home);
    return;
  }

  const common = path === '/account' || path === '/notifications';
  if (!common && !path.startsWith(roleRoot)) {
    navigate(home);
    return;
  }

  if (['clinic', 'pharmacy'].includes(state.user.role) && state.provider?.status !== 'verified') {
    const allowed = path === roleRoot
      || path === `${roleRoot}/profile`
      || path === '/account'
      || path === '/notifications';
    if (!allowed) {
      navigate(roleRoot);
      return;
    }
  }

  const seq = ++state.loadSeq;
  state.loading = true;
  state.error = '';
  state.content = '';
  state.active = path;
  render();

  try {
    const content = await routeContent(route);
    if (seq !== state.loadSeq) return;
    state.content = content;
    state.loading = false;
    render();
  } catch (error) {
    if (seq !== state.loadSeq) return;
    await handleError(error, { forLoad: true });
  }
}

async function routeContent(route) {
  const { path, segments, query } = route;

  if (path === '/account') {
    return accountView({ user: state.user, provider: state.provider });
  }

  if (path === '/notifications') {
    const result = await api('/api/notifications');
    state.unread = Number(result.unread || 0);
    return notificationsView({
      notifications: result.data || [],
      unread: state.unread,
    });
  }

  if (path === '/patient') {
    return patientHome({ user: state.user });
  }

  if (path === '/patient/doctors') {
    const filters = {
      q: query.get('q') || '',
      specialty: query.get('specialty') || 'الكل',
      city: query.get('city') || 'الكل',
    };
    const [meta, doctors] = await Promise.all([
      api('/api/public/meta'),
      api(`/api/public/doctors${queryString(filters)}`),
    ]);
    return doctorSearchView({
      meta,
      doctors: doctors.data || [],
      filters,
      total: doctors.total || 0,
    });
  }

  if (segments[0] === 'patient' && segments[1] === 'doctors' && segments[2]) {
    const result = await api(`/api/public/doctors/${Number(segments[2])}`);
    return doctorDetailView({ doctor: result.data });
  }

  if (segments[0] === 'patient' && segments[1] === 'book' && segments[2] && segments[3]) {
    const doctorResult = await api(`/api/public/doctors/${Number(segments[2])}`);
    const doctor = doctorResult.data;
    const slot = (doctor.slots || []).find((item) => String(item.id) === String(segments[3]));
    if (!slot) {
      return emptyState(
        'الموعد لم يعد متاحاً',
        'ربما حجزه مريض آخر. اختر موعداً آخر من صفحة الطبيب.',
        `<a class="btn btn-primary" href="#/patient/doctors/${doctor.id}">عرض المواعيد المتاحة</a>`,
      );
    }
    return bookingFormView({ doctor, slot, user: state.user });
  }

  if (path === '/patient/bookings') {
    const result = await api('/api/patient/bookings');
    return patientBookingsView({ bookings: result.data || [] });
  }

  if (path === '/patient/medicines') {
    const q = query.get('q') || '';
    const city = query.get('city') || 'الكل';
    const [meta, result] = await Promise.all([
      api('/api/public/meta'),
      api(`/api/public/medicines${queryString({ q, city })}`),
    ]);
    return medicineSearchView({
      medicines: result.data || [],
      query: q,
      city,
      cities: meta.pharmacyCities || [],
      total: result.total || 0,
    });
  }

  if (segments[0] === 'patient' && segments[1] === 'medicines' && segments[2]) {
    const result = await api(`/api/public/medicines/${Number(segments[2])}`);
    return medicineDetailView({ medicine: result.data });
  }

  if (segments[0] === 'patient' && segments[1] === 'reserve' && segments[2] && segments[3]) {
    const medicineResult = await api(`/api/public/medicines/${Number(segments[2])}`);
    const medicine = medicineResult.data;
    const offer = (medicine.offers || []).find((item) => String(item.id) === String(segments[3]));
    if (!offer) {
      return emptyState(
        'العرض لم يعد متاحاً',
        'ربما تغيّر المخزون. اختر صيدلية أخرى.',
        `<a class="btn btn-primary" href="#/patient/medicines/${medicine.id}">عرض الصيدليات</a>`,
      );
    }
    return reservationFormView({ medicine, offer, user: state.user });
  }

  if (path === '/patient/reservations') {
    const result = await api('/api/patient/reservations');
    return patientReservationsView({ reservations: result.data || [] });
  }

  if (path === '/clinic') {
    const profileResult = await api('/api/clinic/profile');
    const profile = profileResult.data;
    applyProfile(profile);
    let stats = null;
    if (profile.status === 'verified') {
      const statsResult = await api('/api/clinic/stats');
      stats = statsResult.data;
    }
    return clinicDashboardView({ profile, stats });
  }

  if (path === '/clinic/bookings') {
    const filters = {
      status: query.get('status') || '',
      doctorId: query.get('doctorId') || '',
      date: query.get('date') || '',
    };
    const [bookingsResult, doctorsResult] = await Promise.all([
      api(`/api/clinic/bookings${queryString(filters)}`),
      api('/api/clinic/doctors'),
    ]);
    return clinicBookingsView({
      bookings: bookingsResult.data || [],
      doctors: doctorsResult.data || [],
      filters,
    });
  }

  if (segments[0] === 'clinic' && segments[1] === 'bookings' && segments[2]) {
    const result = await api(`/api/clinic/bookings/${Number(segments[2])}`);
    return clinicBookingDetailView({
      booking: result.data,
      slots: result.slots || [],
    });
  }

  if (path === '/clinic/doctors') {
    const result = await api('/api/clinic/doctors');
    return clinicDoctorsView({ doctors: result.data || [] });
  }

  if (path === '/clinic/doctors/new') {
    return clinicDoctorFormView({ doctor: null, mode: 'new' });
  }

  if (segments[0] === 'clinic' && segments[1] === 'doctors' && segments[2]) {
    const result = await api('/api/clinic/doctors');
    const doctor = (result.data || []).find((item) => String(item.id) === String(segments[2]));
    if (!doctor) return notFoundView();
    return clinicDoctorFormView({ doctor, mode: 'edit' });
  }

  if (path === '/clinic/slots') {
    const doctorsResult = await api('/api/clinic/doctors');
    const doctors = doctorsResult.data || [];
    const requested = Number(query.get('doctorId') || 0);
    const selectedDoctorId = requested || doctors[0]?.id || null;
    let slots = [];
    if (selectedDoctorId) {
      const slotsResult = await api(`/api/clinic/slots?doctorId=${selectedDoctorId}`);
      slots = slotsResult.data || [];
    }
    return clinicSlotsView({
      doctors,
      selectedDoctorId,
      slots,
      date: query.get('date') || '',
    });
  }

  if (path === '/clinic/profile') {
    const result = await api('/api/clinic/profile');
    applyProfile(result.data);
    return clinicProfileView({ profile: result.data });
  }

  if (path === '/pharmacy') {
    const profileResult = await api('/api/pharmacy/profile');
    const profile = profileResult.data;
    applyProfile(profile);
    let stats = null;
    if (profile.status === 'verified') {
      const statsResult = await api('/api/pharmacy/stats');
      stats = statsResult.data;
    }
    return pharmacyDashboardView({ profile, stats });
  }

  if (path === '/pharmacy/offers') {
    const filters = {
      q: query.get('q') || '',
      status: query.get('status') || '',
    };
    const result = await api(`/api/pharmacy/offers${queryString(filters)}`);
    return pharmacyOffersView({ offers: result.data || [], filters });
  }

  if (path === '/pharmacy/offers/new') {
    const medicinesResult = await api('/api/public/medicines?limit=100');
    return pharmacyOfferFormView({
      offer: null,
      medicines: medicinesResult.data || [],
      mode: 'new',
    });
  }

  if (segments[0] === 'pharmacy' && segments[1] === 'offers' && segments[2]) {
    const result = await api('/api/pharmacy/offers');
    const offer = (result.data || []).find((item) => String(item.id) === String(segments[2]));
    if (!offer) return notFoundView();
    return pharmacyOfferFormView({
      offer,
      medicines: [],
      mode: 'edit',
    });
  }

  if (path === '/pharmacy/reservations') {
    const filters = { status: query.get('status') || '' };
    const result = await api(`/api/pharmacy/reservations${queryString(filters)}`);
    return pharmacyReservationsView({
      reservations: result.data || [],
      filters,
    });
  }

  if (path === '/pharmacy/profile') {
    const result = await api('/api/pharmacy/profile');
    applyProfile(result.data);
    return pharmacyProfileView({ profile: result.data });
  }

  if (path === '/admin') {
    const result = await api('/api/admin/stats');
    return adminDashboardView({ stats: result.data });
  }

  if (path === '/admin/providers') {
    const filters = {
      type: query.get('type') || '',
      status: query.get('status') || '',
      q: query.get('q') || '',
    };
    const result = await api(`/api/admin/providers${queryString(filters)}`);
    return adminProvidersView({ providers: result.data || [], filters });
  }

  if (path === '/admin/users') {
    const filters = {
      role: query.get('role') || '',
      status: query.get('status') || '',
      q: query.get('q') || '',
    };
    const result = await api(`/api/admin/users${queryString(filters)}`);
    return adminUsersView({
      users: result.data || [],
      filters,
      currentUserId: state.user.id,
    });
  }

  if (path === '/admin/bookings') {
    const filters = {
      status: query.get('status') || '',
      date: query.get('date') || '',
      q: query.get('q') || '',
    };
    const result = await api(`/api/admin/bookings${queryString(filters)}`);
    return adminBookingsView({ bookings: result.data || [], filters });
  }

  if (path === '/admin/reservations') {
    const filters = {
      status: query.get('status') || '',
      q: query.get('q') || '',
    };
    const result = await api(`/api/admin/reservations${queryString(filters)}`);
    return adminReservationsView({ reservations: result.data || [], filters });
  }

  if (path === '/admin/audit') {
    const filters = {
      action: query.get('action') || '',
      actorRole: query.get('actorRole') || '',
    };
    const result = await api(`/api/admin/audit${queryString(filters)}`);
    return adminAuditView({ events: result.data || [], filters });
  }

  if (path === '/admin/medicines') {
    const filters = { q: query.get('q') || '' };
    const result = await api(`/api/admin/medicines${queryString(filters)}`);
    return adminMedicinesView({ medicines: result.data || [], filters });
  }

  if (path === '/admin/medicines/new') {
    return adminMedicineFormView({ medicine: null, mode: 'new' });
  }

  if (segments[0] === 'admin' && segments[1] === 'medicines' && segments[2]) {
    const result = await api('/api/admin/medicines');
    const medicine = (result.data || []).find((item) => String(item.id) === String(segments[2]));
    if (!medicine) return notFoundView();
    return adminMedicineFormView({ medicine, mode: 'edit' });
  }

  return notFoundView();
}

async function handleAction(action, element) {
  const id = element.dataset.id;
  const type = element.dataset.type;
  const navigates = action === 'book-slot' || action === 'reserve-offer';
  if (!navigates) {
    setBusy(element, true, action === 'logout' ? 'جارٍ الخروج…' : 'جارٍ التنفيذ…');
  }
  try {
    if (action === 'book-slot') {
      navigate(`/patient/book/${Number(element.dataset.doctorId)}/${Number(element.dataset.slotId)}`);
      return;
    }
    if (action === 'reserve-offer') {
      navigate(`/patient/reserve/${Number(element.dataset.medicineId)}/${Number(element.dataset.offerId)}`);
      return;
    }
    if (action === 'logout') {
      await doLogout();
      return;
    }
    if (action === 'retry') {
      await loadRoute();
      return;
    }
    if (action === 'demo-login') {
      await doLogin(element.dataset.phone || '', element.dataset.password || '');
      return;
    }
    if (action === 'mark-read') {
      await api(`/api/notifications/${Number(id)}/read`, { method: 'POST' });
      await loadRoute();
      return;
    }
    if (action === 'mark-all-read') {
      await api('/api/notifications/read-all', { method: 'POST' });
      await loadRoute();
      return;
    }
    if (action === 'cancel-booking') {
      if (!window.confirm('هل تريد إلغاء هذا الحجز؟')) return;
      await api(`/api/patient/bookings/${Number(id)}/cancel`, { method: 'POST' });
      await refreshWithToast('تم إلغاء الحجز');
      return;
    }
    if (action === 'cancel-reservation') {
      if (!window.confirm('هل تريد إلغاء طلب الدواء؟')) return;
      await api(`/api/patient/reservations/${Number(id)}/cancel`, { method: 'POST' });
      await refreshWithToast('تم إلغاء الطلب');
      return;
    }
    if (action === 'clinic-confirm-booking') {
      if (!window.confirm('تأكيد هذا الحجز؟')) return;
      await api(`/api/clinic/bookings/${Number(id)}/confirm`, { method: 'POST' });
      await refreshWithToast('تم تأكيد الحجز');
      return;
    }
    if (action === 'clinic-reject-booking') {
      const reason = window.prompt('سبب رفض الحجز (اختياري):', '');
      if (reason === null) return;
      await api(`/api/clinic/bookings/${Number(id)}/reject`, {
        method: 'POST',
        body: { reason },
      });
      await refreshWithToast('تم رفض الحجز وإعادة الموعد');
      return;
    }
    if (action === 'clinic-complete-booking') {
      if (!window.confirm('تسجيل إكمال الزيارة؟')) return;
      await api(`/api/clinic/bookings/${Number(id)}/complete`, { method: 'POST' });
      await refreshWithToast('تم تسجيل الزيارة');
      return;
    }
    if (action === 'clinic-no-show-booking') {
      if (!window.confirm('تسجيل عدم حضور المريض؟')) return;
      await api(`/api/clinic/bookings/${Number(id)}/no-show`, { method: 'POST' });
      await refreshWithToast('تم تسجيل عدم الحضور', 'info');
      return;
    }
    if (action === 'clinic-reschedule') {
      const slotId = Number(element.dataset.slotId);
      if (!window.confirm('نقل الحجز إلى هذا الموعد؟')) return;
      await api(`/api/clinic/bookings/${Number(id)}/reschedule`, {
        method: 'POST',
        body: { slotId },
      });
      await refreshWithToast('تم تغيير الموعد');
      return;
    }
    if (action === 'clinic-delete-slot') {
      if (!window.confirm('حذف هذا الموعد المتاح؟')) return;
      await api(`/api/clinic/slots/${Number(id)}`, { method: 'DELETE' });
      await refreshWithToast('تم حذف الموعد');
      return;
    }
    if (action === 'clinic-deactivate-doctor') {
      if (!window.confirm('إيقاف الطبيب وإغلاق مواعيده المتاحة؟')) return;
      await api(`/api/clinic/doctors/${Number(id)}`, { method: 'DELETE' });
      await refreshWithToast('تم إيقاف الطبيب');
      return;
    }
    if (action === 'clinic-resubmit') {
      await api('/api/clinic/profile/resubmit', { method: 'POST' });
      await refreshWithToast('تمت إعادة إرسال الطلب');
      return;
    }
    if (action === 'pharmacy-resubmit') {
      await api('/api/pharmacy/profile/resubmit', { method: 'POST' });
      await refreshWithToast('تمت إعادة إرسال الطلب');
      return;
    }
    if (action === 'pharmacy-disable-offer') {
      if (!window.confirm('إيقاف هذا العرض وإخفاؤه من البحث؟')) return;
      await api(`/api/pharmacy/offers/${Number(id)}`, { method: 'DELETE' });
      await refreshWithToast('تم إيقاف العرض');
      return;
    }
    if (action === 'pharmacy-confirm-reservation') {
      if (!window.confirm('تأكيد طلب الدواء؟')) return;
      await api(`/api/pharmacy/reservations/${Number(id)}/confirm`, { method: 'POST' });
      await refreshWithToast('تم تأكيد الطلب');
      return;
    }
    if (action === 'pharmacy-ready-reservation') {
      await api(`/api/pharmacy/reservations/${Number(id)}/ready`, { method: 'POST' });
      await refreshWithToast('تم تجهيز الطلب');
      return;
    }
    if (action === 'pharmacy-complete-reservation') {
      if (!window.confirm('تسجيل استلام الطلب؟')) return;
      await api(`/api/pharmacy/reservations/${Number(id)}/complete`, { method: 'POST' });
      await refreshWithToast('تم تسجيل الاستلام');
      return;
    }
    if (action === 'pharmacy-reject-reservation') {
      const reason = window.prompt('سبب رفض الطلب:', '');
      if (reason === null) return;
      await api(`/api/pharmacy/reservations/${Number(id)}/reject`, {
        method: 'POST',
        body: { reason },
      });
      await refreshWithToast('تم رفض الطلب وإعادة الكمية');
      return;
    }
    if (action === 'admin-verify-provider') {
      if (!window.confirm('التحقق من هذه المنشأة وفتح خدماتها؟')) return;
      await api(`/api/admin/providers/${type}/${Number(id)}/verify`, { method: 'POST' });
      await refreshWithToast('تم التحقق من المنشأة');
      return;
    }
    if (action === 'admin-reject-provider') {
      const reason = window.prompt('سبب رفض المنشأة:', '');
      if (reason === null) return;
      await api(`/api/admin/providers/${type}/${Number(id)}/reject`, {
        method: 'POST',
        body: { reason },
      });
      await refreshWithToast('تم رفض المنشأة');
      return;
    }
    if (action === 'admin-suspend-provider') {
      const reason = window.prompt('سبب إيقاف المنشأة:', '');
      if (reason === null) return;
      await api(`/api/admin/providers/${type}/${Number(id)}/suspend`, {
        method: 'POST',
        body: { reason },
      });
      await refreshWithToast('تم إيقاف المنشأة');
      return;
    }
    if (action === 'admin-restore-provider') {
      if (!window.confirm('إعادة تفعيل المنشأة؟')) return;
      await api(`/api/admin/providers/${type}/${Number(id)}/restore`, { method: 'POST' });
      await refreshWithToast('تمت استعادة المنشأة');
      return;
    }
    if (action === 'admin-suspend-user') {
      const reason = window.prompt('سبب إيقاف المستخدم:', '');
      if (reason === null) return;
      await api(`/api/admin/users/${Number(id)}/suspend`, {
        method: 'POST',
        body: { reason },
      });
      await refreshWithToast('تم إيقاف المستخدم');
      return;
    }
    if (action === 'admin-reactivate-user') {
      if (!window.confirm('إعادة تفعيل المستخدم؟')) return;
      await api(`/api/admin/users/${Number(id)}/reactivate`, { method: 'POST' });
      await refreshWithToast('تمت إعادة التفعيل');
      return;
    }
    toast('إجراء غير معروف', 'error');
  } catch (error) {
    await handleError(error);
  } finally {
    if (!navigates) setBusy(element, false);
  }
}

function fieldValue(formData, name) {
  return String(formData.get(name) || '').trim();
}

async function handleSubmit(form, submitter) {
  const formName = form.dataset.form;
  const formData = new FormData(form);
  const submitButton = submitter || form.querySelector('button[type="submit"]');
  setBusy(submitButton, true, 'جارٍ التنفيذ…');

  try {
    if (formName === 'login') {
      await doLogin(fieldValue(formData, 'phone'), String(formData.get('password') || ''));
      return;
    }

    if (formName === 'register-patient') {
      const result = await api('/api/auth/register/patient', {
        method: 'POST',
        body: {
          name: fieldValue(formData, 'name'),
          phone: fieldValue(formData, 'phone'),
          password: String(formData.get('password') || ''),
        },
      });
      applySession(result);
      toast('تم إنشاء حساب المريض', 'success');
      navigate('/patient');
      return;
    }

    if (formName === 'register-provider') {
      const result = await api('/api/auth/register/provider', {
        method: 'POST',
        body: {
          role: fieldValue(formData, 'role'),
          name: fieldValue(formData, 'managerName'),
          providerName: fieldValue(formData, 'providerName'),
          phone: fieldValue(formData, 'phone'),
          password: String(formData.get('password') || ''),
          city: fieldValue(formData, 'city'),
          area: fieldValue(formData, 'area'),
          address: fieldValue(formData, 'address'),
          licenseNumber: fieldValue(formData, 'licenseNumber'),
          description: fieldValue(formData, 'description'),
        },
      });
      applySession(result);
      toast('تم إرسال طلب التحقق', 'success');
      navigate(homeForRole(result.user.role));
      return;
    }

    if (formName === 'change-password') {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: {
          currentPassword: String(formData.get('currentPassword') || ''),
          newPassword: String(formData.get('newPassword') || ''),
        },
      });
      form.reset();
      toast('تم تحديث كلمة المرور', 'success');
      return;
    }

    if (formName === 'doctor-search') {
      navigate(`/patient/doctors${queryString({
        q: fieldValue(formData, 'q'),
        specialty: fieldValue(formData, 'specialty'),
        city: fieldValue(formData, 'city'),
      })}`);
      return;
    }

    if (formName === 'medicine-search') {
      navigate(`/patient/medicines${queryString({
        q: fieldValue(formData, 'q'),
        city: fieldValue(formData, 'city'),
      })}`);
      return;
    }

    if (formName === 'booking-create') {
      if (!window.confirm('تأكيد إنشاء طلب الحجز؟')) return;
      await api('/api/patient/bookings', {
        method: 'POST',
        body: {
          slotId: Number(fieldValue(formData, 'slotId')),
          patientName: fieldValue(formData, 'patientName'),
          phone: fieldValue(formData, 'phone'),
          clientRequestId: clientRequestId(),
        },
      });
      toast('تم إرسال طلب الحجز', 'success');
      navigate('/patient/bookings');
      return;
    }

    if (formName === 'reservation-create') {
      if (!window.confirm('إرسال طلب حجز الدواء؟')) return;
      await api('/api/patient/reservations', {
        method: 'POST',
        body: {
          offerId: Number(fieldValue(formData, 'offerId')),
          quantity: Number(fieldValue(formData, 'quantity')),
          patientName: fieldValue(formData, 'patientName'),
          phone: fieldValue(formData, 'phone'),
          note: fieldValue(formData, 'note'),
          clientRequestId: clientRequestId(),
        },
      });
      toast('تم إرسال طلب الدواء', 'success');
      navigate('/patient/reservations');
      return;
    }

    if (formName === 'clinic-bookings-filter') {
      navigate(`/clinic/bookings${queryString({
        status: fieldValue(formData, 'status'),
        doctorId: fieldValue(formData, 'doctorId'),
        date: fieldValue(formData, 'date'),
      })}`);
      return;
    }

    if (formName === 'clinic-slots-filter') {
      navigate(`/clinic/slots${queryString({ doctorId: fieldValue(formData, 'doctorId') })}`);
      return;
    }

    if (formName === 'clinic-booking-note') {
      const id = Number(form.dataset.id);
      await api(`/api/clinic/bookings/${id}/note`, {
        method: 'PATCH',
        body: { note: fieldValue(formData, 'note') },
      });
      await refreshWithToast('تم حفظ الملاحظة');
      return;
    }

    if (formName === 'clinic-profile') {
      const result = await api('/api/clinic/profile', {
        method: 'PATCH',
        body: {
          name: fieldValue(formData, 'name'),
          city: fieldValue(formData, 'city'),
          area: fieldValue(formData, 'area'),
          address: fieldValue(formData, 'address'),
          phone: fieldValue(formData, 'phone'),
          description: fieldValue(formData, 'description'),
        },
      });
      applyProfile(result.data);
      await refreshWithToast('تم حفظ بيانات العيادة');
      return;
    }

    if (formName === 'clinic-doctor') {
      const editing = Boolean(form.dataset.id);
      const body = {
        name: fieldValue(formData, 'name'),
        specialty: fieldValue(formData, 'specialty'),
        fee: Number(fieldValue(formData, 'fee')),
        experience: Number(fieldValue(formData, 'experience')),
        days: fieldValue(formData, 'days'),
        bio: fieldValue(formData, 'bio'),
        image: fieldValue(formData, 'image'),
        active: formData.get('active') === 'on',
      };
      if (editing) {
        await api(`/api/clinic/doctors/${Number(form.dataset.id)}`, {
          method: 'PATCH',
          body,
        });
        toast('تم حفظ بيانات الطبيب', 'success');
      } else {
        await api('/api/clinic/doctors', { method: 'POST', body });
        toast('تمت إضافة الطبيب', 'success');
      }
      navigate('/clinic/doctors');
      return;
    }

    if (formName === 'clinic-slots') {
      const result = await api('/api/clinic/slots', {
        method: 'POST',
        body: {
          doctorId: Number(fieldValue(formData, 'doctorId')),
          date: fieldValue(formData, 'date'),
          times: formData.getAll('times').map(String),
        },
      });
      const created = result.data?.created?.length || 0;
      const skipped = result.data?.skipped?.length || 0;
      toast(`تمت إضافة ${created} موعد${skipped ? ` وتجاهل ${skipped} مكرر` : ''}`, 'success');
      await loadRoute();
      return;
    }

    if (formName === 'pharmacy-offers-search') {
      navigate(`/pharmacy/offers${queryString({
        q: fieldValue(formData, 'q'),
        status: fieldValue(formData, 'status'),
      })}`);
      return;
    }

    if (formName === 'pharmacy-reservations-filter') {
      navigate(`/pharmacy/reservations${queryString({ status: fieldValue(formData, 'status') })}`);
      return;
    }

    if (formName === 'pharmacy-profile') {
      const result = await api('/api/pharmacy/profile', {
        method: 'PATCH',
        body: {
          name: fieldValue(formData, 'name'),
          city: fieldValue(formData, 'city'),
          area: fieldValue(formData, 'area'),
          address: fieldValue(formData, 'address'),
          phone: fieldValue(formData, 'phone'),
          description: fieldValue(formData, 'description'),
        },
      });
      applyProfile(result.data);
      await refreshWithToast('تم حفظ بيانات الصيدلية');
      return;
    }

    if (formName === 'pharmacy-offer') {
      const editing = Boolean(form.dataset.id);
      const body = {
        price: Number(fieldValue(formData, 'price')),
        quantity: Number(fieldValue(formData, 'quantity')),
      };
      if (editing) {
        await api(`/api/pharmacy/offers/${Number(form.dataset.id)}`, {
          method: 'PATCH',
          body,
        });
        toast('تم حفظ العرض', 'success');
      } else {
        await api('/api/pharmacy/offers', {
          method: 'POST',
          body: {
            ...body,
            medicineId: Number(fieldValue(formData, 'medicineId')),
          },
        });
        toast('تمت إضافة العرض', 'success');
      }
      navigate('/pharmacy/offers');
      return;
    }

    if (formName === 'admin-providers-filter') {
      navigate(`/admin/providers${queryString({
        type: fieldValue(formData, 'type'),
        status: fieldValue(formData, 'status'),
        q: fieldValue(formData, 'q'),
      })}`);
      return;
    }

    if (formName === 'admin-users-filter') {
      navigate(`/admin/users${queryString({
        role: fieldValue(formData, 'role'),
        status: fieldValue(formData, 'status'),
        q: fieldValue(formData, 'q'),
      })}`);
      return;
    }

    if (formName === 'admin-bookings-filter') {
      navigate(`/admin/bookings${queryString({
        status: fieldValue(formData, 'status'),
        date: fieldValue(formData, 'date'),
        q: fieldValue(formData, 'q'),
      })}`);
      return;
    }

    if (formName === 'admin-reservations-filter') {
      navigate(`/admin/reservations${queryString({
        status: fieldValue(formData, 'status'),
        q: fieldValue(formData, 'q'),
      })}`);
      return;
    }

    if (formName === 'admin-audit-filter') {
      navigate(`/admin/audit${queryString({
        action: fieldValue(formData, 'action'),
        actorRole: fieldValue(formData, 'actorRole'),
      })}`);
      return;
    }

    if (formName === 'admin-medicines-search') {
      navigate(`/admin/medicines${queryString({ q: fieldValue(formData, 'q') })}`);
      return;
    }

    if (formName === 'admin-medicine') {
      const editing = Boolean(form.dataset.id);
      const body = {
        name: fieldValue(formData, 'name'),
        generic: fieldValue(formData, 'generic'),
        form: fieldValue(formData, 'form'),
        strength: fieldValue(formData, 'strength'),
        company: fieldValue(formData, 'company'),
        barcode: fieldValue(formData, 'barcode'),
        image: fieldValue(formData, 'image'),
        active: formData.get('active') === 'on',
      };
      if (editing) {
        await api(`/api/admin/medicines/${Number(form.dataset.id)}`, {
          method: 'PATCH',
          body,
        });
        toast('تم حفظ الدواء', 'success');
      } else {
        await api('/api/admin/medicines', { method: 'POST', body });
        toast('تمت إضافة الدواء', 'success');
      }
      navigate('/admin/medicines');
      return;
    }

    toast('نموذج غير معروف', 'error');
  } catch (error) {
    await handleError(error);
  } finally {
    setBusy(submitButton, false);
  }
}

function bindEvents() {
  document.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    if (target.tagName === 'A' && !target.dataset.action) return;
    event.preventDefault();
    await handleAction(target.dataset.action, target);
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-form]');
    if (!form) return;
    event.preventDefault();
    await handleSubmit(form, event.submitter);
  });

  window.addEventListener('hashchange', () => {
    if (state.user) loadRoute();
    else renderAuth();
  });
}

async function init() {
  bindEvents();
  const token = getToken();
  if (!token) {
    renderAuth();
    return;
  }
  bootLoading();
  try {
    const me = await api('/api/auth/me');
    applyMe(me);
    if (!location.hash || location.hash === '#/') {
      location.hash = `#${homeForRole(me.user.role)}`;
    } else {
      await loadRoute();
    }
  } catch (error) {
    clearToken();
    state.user = null;
    state.provider = null;
    renderAuth();
    if (error instanceof ApiError && error.status !== 401) {
      toast(error.message, 'error');
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

void state.loadSeq;
