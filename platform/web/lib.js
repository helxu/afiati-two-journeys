export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => {
    const entities = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

export function money(value) {
  const number = Number(value || 0);
  return `${number.toLocaleString('en-US')} ريال`;
}

export function formatDate(value, options = {}) {
  if (!value) return '—';
  const date = String(value).includes('T') ? new Date(value) : new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return new Intl.DateTimeFormat('ar-YE', {
      weekday: options.weekday ? 'long' : undefined,
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString('ar');
  }
}

export function formatTime(value) {
  if (!value) return '—';
  const [hoursRaw, minutesRaw] = String(value).split(':');
  const hours = Number(hoursRaw);
  const minutes = Number(minutesRaw || 0);
  if (!Number.isFinite(hours)) return String(value);
  const period = hours >= 12 ? 'م' : 'ص';
  const displayHour = hours % 12 || 12;
  return `${String(displayHour).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return new Intl.DateTimeFormat('ar-YE', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return date.toLocaleString('ar');
  }
}

export function relativeTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const formatter = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });
  if (abs < hour) return formatter.format(Math.round(diff / minute), 'minute');
  if (abs < day) return formatter.format(Math.round(diff / hour), 'hour');
  return formatter.format(Math.round(diff / day), 'day');
}

const BOOKING_LABELS = {
  pending: 'بانتظار التأكيد',
  confirmed: 'مؤكد',
  rejected: 'مرفوض',
  cancelled: 'ملغى',
  completed: 'مكتمل',
  no_show: 'لم يحضر',
};

const RESERVATION_LABELS = {
  pending: 'بانتظار التأكيد',
  confirmed: 'مؤكد',
  ready: 'جاهز للاستلام',
  completed: 'تم الاستلام',
  rejected: 'مرفوض',
  cancelled: 'ملغى',
  expired: 'منتهي',
};

const PROVIDER_LABELS = {
  pending: 'بانتظار التحقق',
  verified: 'موثّق',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

const USER_LABELS = {
  active: 'نشط',
  suspended: 'موقوف',
};

const ROLE_LABELS = {
  patient: 'مريض',
  clinic: 'عيادة',
  pharmacy: 'صيدلية',
  admin: 'إدارة',
};

const OFFER_LABELS = {
  in_stock: 'متوفر',
  low_stock: 'كمية محدودة',
  out_of_stock: 'غير متوفر',
};

export function bookingStatusLabel(status) {
  return BOOKING_LABELS[status] || status || '—';
}

export function reservationStatusLabel(status) {
  return RESERVATION_LABELS[status] || status || '—';
}

export function providerStatusLabel(status) {
  return PROVIDER_LABELS[status] || status || '—';
}

export function userStatusLabel(status) {
  return USER_LABELS[status] || status || '—';
}

export function roleLabel(role) {
  return ROLE_LABELS[role] || role || '—';
}

export function offerStatusLabel(status) {
  return OFFER_LABELS[status] || status || '—';
}

export function badge(label, tone = 'neutral') {
  return `<span class="badge badge-${escapeHtml(tone)}">${escapeHtml(label)}</span>`;
}

export function statusBadge(status, type = 'booking') {
  const label = type === 'reservation'
    ? reservationStatusLabel(status)
    : type === 'provider'
      ? providerStatusLabel(status)
      : type === 'user'
        ? userStatusLabel(status)
        : type === 'offer'
          ? offerStatusLabel(status)
          : type === 'role'
            ? roleLabel(status)
            : bookingStatusLabel(status);
  const tone = status === 'completed' || status === 'verified' || status === 'active' || status === 'in_stock'
    ? 'success'
    : status === 'pending' || status === 'low_stock' || status === 'ready'
      ? 'warning'
      : status === 'confirmed'
        ? 'info'
        : status === 'rejected' || status === 'cancelled' || status === 'suspended' || status === 'out_of_stock' || status === 'no_show' || status === 'expired'
          ? 'danger'
          : 'neutral';
  return badge(label, tone);
}

export function initials(name) {
  const cleaned = String(name || '؟').replace(/^د\.\s*/, '').trim();
  return escapeHtml(cleaned.charAt(0) || '؟');
}

export function selected(value, expected) {
  return String(value ?? '') === String(expected ?? '') ? ' selected' : '';
}

export function checked(value) {
  return value ? ' checked' : '';
}

export function disabled(value) {
  return value ? ' disabled' : '';
}

export function queryString(values) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params.set(key, String(value));
    }
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export function truncate(value, max = 120) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items || []) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

export function minMaxPrice(offers) {
  const prices = (offers || []).map((offer) => Number(offer.price)).filter(Number.isFinite);
  if (!prices.length) return null;
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

export function isPatient(user) {
  return user?.role === 'patient';
}

export function isClinic(user) {
  return user?.role === 'clinic';
}

export function isPharmacy(user) {
  return user?.role === 'pharmacy';
}

export function isAdmin(user) {
  return user?.role === 'admin';
}

export function todayInputValue() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}
