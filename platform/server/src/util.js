import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function fail(status, code, message, details) {
  throw new HttpError(status, code, message, details);
}

export function assert(condition, status, code, message, details) {
  if (!condition) fail(status, code, message, details);
}

export function nowIso() {
  return new Date().toISOString();
}

export function todayIso(timeZone = 'UTC') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function addDaysIso(dateIso, days) {
  const date = new Date(`${dateIso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isDateIso(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

export function isTime24(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
}

export function formatMoney(amount) {
  const value = Number(amount || 0);
  return `${value.toLocaleString('en-US')} ريال`;
}

export function normalizeArabic(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanText(value, maxLength = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function normalizePhone(value) {
  return String(value ?? '').replace(/\D/g, '').slice(0, 20);
}

export function normalizeDigits(value) {
  return String(value ?? '')
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
}

export function intValue(value, field, { min = -Infinity, max = Infinity, fallback } = {}) {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) {
    return fallback;
  }
  const number = Number(normalizeDigits(value));
  assert(Number.isInteger(number), 400, 'VALIDATION', `${field} يجب أن يكون رقماً صحيحاً`);
  assert(number >= min && number <= max, 400, 'VALIDATION', `${field} خارج النطاق المسموح`);
  return number;
}

export function parsePagination(url, { defaultLimit = 50, maxLimit = 200 } = {}) {
  const limitRaw = Number(url.searchParams.get('limit') || defaultLimit);
  const offsetRaw = Number(url.searchParams.get('offset') || 0);
  const limit = Number.isFinite(limitRaw) ? Math.min(maxLimit, Math.max(1, Math.floor(limitRaw))) : defaultLimit;
  const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw)) : 0;
  return { limit, offset };
}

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

export function getClientIp(req, trustProxy = false) {
  if (trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function getOrigin(req) {
  return String(req.headers.origin || '');
}

export function requestId() {
  return crypto.randomUUID();
}

export function sendJson(res, status, payload, id = requestId(), extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Request-Id': id,
    ...extraHeaders,
  });
  res.end(body);
}

export function sendNoContent(res, id = requestId(), extraHeaders = {}) {
  res.writeHead(204, {
    'Cache-Control': 'no-store',
    'X-Request-Id': id,
    ...extraHeaders,
  });
  res.end();
}

export function readJson(req, limitBytes = 1_000_000) {
  return new Promise((resolve, reject) => {
    const contentType = String(req.headers['content-type'] || '');
    if (!contentType.toLowerCase().includes('application/json')) {
      return reject(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'يجب إرسال JSON'));
    }

    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', 'حجم الطلب كبير جداً'));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(new HttpError(400, 'INVALID_JSON', 'يجب أن يكون الطلب كائناً JSON'));
        }
        resolve(parsed);
      } catch {
        reject(new HttpError(400, 'INVALID_JSON', 'صيغة JSON غير صحيحة'));
      }
    });
    req.on('error', reject);
  });
}

export function parseJson(value, fallback = null) {
  if (value === null || value === undefined || value === '') return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function makePublicId(prefix, dateIso, sequence) {
  return `${prefix}-${dateIso.replaceAll('-', '').slice(2)}-${String(sequence).padStart(4, '0')}`;
}

export function randomPublicId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function passwordProblem(password) {
  const value = String(password ?? '');
  if (value.length < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل';
  if (value.length > 128) return 'كلمة المرور طويلة جداً';
  if (!/[A-Za-z\u0600-\u06FF]/.test(value)) return 'كلمة المرور يجب أن تحتوي حرفاً واحداً على الأقل';
  if (!/\d/.test(value)) return 'كلمة المرور يجب أن تحتوي رقماً واحداً على الأقل';
  return null;
}

export function pick(source, keys) {
  const result = {};
  for (const key of keys) {
    if (source[key] !== undefined) result[key] = source[key];
  }
  return result;
}

export function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
