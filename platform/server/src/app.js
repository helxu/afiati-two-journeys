import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { config as defaultConfig } from './config.js';
import { openDatabase, closeDatabase } from './db.js';
import { openPostgres, testDatabaseOptions } from './postgres.js';
import { openRuntimeDatabase } from './runtime.js';
import { seedDemo, ensureUpcomingSlots } from './seed.js';
import { expireReservations } from './domain.js';
import {
  HttpError,
  getClientIp,
  getOrigin,
  readJson,
  requestId as makeRequestId,
  sendJson,
} from './util.js';
import {
  authenticate,
  rateLimit,
  requestContext,
} from './security.js';
import { authRoutes } from './routes/auth.js';
import { publicRoutes } from './routes/public.js';
import { patientRoutes } from './routes/patient.js';
import { clinicRoutes } from './routes/clinic.js';
import { pharmacyRoutes } from './routes/pharmacy.js';
import { adminRoutes } from './routes/admin.js';
import { notificationRoutes } from './routes/notifications.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileRoute(route) {
  const keys = [];
  const segments = String(route.path).split('/').map((segment) => {
    if (segment.startsWith(':')) {
      keys.push(segment.slice(1));
      return '([^/]+)';
    }
    return escapeRegex(segment);
  });
  return {
    ...route,
    keys,
    regex: new RegExp(`^${segments.join('/')}/?$`),
  };
}

function buildRoutes() {
  const all = [
    ...authRoutes,
    ...publicRoutes,
    ...patientRoutes,
    ...clinicRoutes,
    ...pharmacyRoutes,
    ...adminRoutes,
    ...notificationRoutes,
  ];
  return all.map(compileRoute);
}

function routeMatches(route, method, pathname) {
  if (route.method !== method) return null;
  const match = route.regex.exec(pathname);
  if (!match) return null;
  const params = {};
  route.keys.forEach((key, index) => {
    params[key] = decodeURIComponent(match[index + 1] || '');
  });
  return params;
}

function applyCors(req, res, config) {
  const origin = getOrigin(req);
  res.setHeader('Vary', 'Origin');
  if (origin && config.corsOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key, X-Request-Id');
    res.setHeader('Access-Control-Expose-Headers', 'X-Request-Id');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

function applySecurityHeaders(res, config) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);
  if (config.env === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

async function readRequestBody(req, config) {
  const contentLength = Number(req.headers['content-length'] || 0);
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentLength <= 0 && !contentType.includes('application/json')) return {};
  return readJson(req, config.bodyLimitBytes);
}

function safeStaticPath(webDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolved = path.resolve(webDir, relative);
  const base = path.resolve(webDir);
  if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) return null;
  return resolved;
}

async function serveStatic(req, res, config, pathname, requestId) {
  if (!['GET', 'HEAD'].includes(req.method)) return false;
  let filePath = safeStaticPath(config.webDir, pathname);
  if (!filePath) {
    sendJson(res, 400, { error: { code: 'BAD_PATH', message: 'مسار غير صالح' } }, requestId);
    return true;
  }

  let stat = null;
  try {
    stat = await fs.promises.stat(filePath);
  } catch {
    stat = null;
  }
  if (!stat || !stat.isFile()) {
    if (!path.extname(pathname)) {
      filePath = path.join(config.webDir, 'index.html');
      try {
        stat = await fs.promises.stat(filePath);
      } catch {
        stat = null;
      }
    }
  }
  if (!stat || !stat.isFile()) return false;

  const content = await fs.promises.readFile(filePath);
  const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': content.length,
    'Cache-Control': 'no-cache',
    'X-Request-Id': requestId,
    ...SECURITY_HEADERS,
  });
  if (req.method === 'HEAD') res.end();
  else res.end(content);
  return true;
}

export function createApp(options = {}) {
  const config = { ...defaultConfig, ...(options.config || {}) };
  const dbPath = options.dbPath || config.dbPath;
  const db = openDatabase({ dbPath, schemaPath: config.schemaPath });

  if (config.seedDemo) {
    seedDemo(db, config);
  } else if (config.demoMode && config.autoSlotsDays) {
    ensureUpcomingSlots(db, config);
  }
  try {
    expireReservations(db, config);
  } catch (error) {
    console.error('[afiati] expire reservations failed', error.message);
  }

  return buildHttpApp(config, db, { closeDb: () => closeDatabase(db) });
}

// This entry point is deliberately limited to disposable loopback test
// databases. The deployment entry point remains blocked until release review.
export async function createPostgresTestApp() {
  const options = testDatabaseOptions();
  const owner = await openPostgres(options);
  try {
    if (!await owner.ready()) throw new Error('PostgreSQL schema is not ready');
    // Exercise the actual runtime permissions, even though the CI pool
    // authenticates as the disposable migration owner.
    const transaction = callback => owner.transaction(async tx => {
      await tx.query('SET LOCAL ROLE afiati_app');
      return callback(tx);
    });
    const db = Object.freeze({
      transaction,
      query: (sql, params = []) => transaction(tx => tx.query(sql, params)),
    });
    const role = await db.query('SELECT current_user AS role');
    if (role.rows[0]?.role !== 'afiati_app') throw new Error('Unexpected runtime role');
    const config = {
      ...defaultConfig, env: 'test', host: '127.0.0.1', port: 0,
      demoMode: false, seedDemo: false, autoSlotsDays: 0,
      isTest: true, trustProxy: false, logRequests: false,
      rateLimitEnabled: false, timezone: 'Asia/Aden',
      sessionTtlMs: 60 * 60 * 1000,
    };
    await expireReservations(db, config);
    return buildHttpApp(config, db, {
      closeDb: () => owner.close(),
      readiness: async () => {
        const result = await db.query('SELECT 1 AS ok');
        return result.rows[0]?.ok === 1;
      },
    });
  } catch (error) {
    await owner.close();
    throw error;
  }
}

// Shared staging server. The server entry point is the only remote opt-in;
// CI calls this factory with a separate restricted test login.
export async function createPostgresRuntimeApp(config, options) {
  if (config.demoMode !== false || config.seedDemo !== false || config.autoSlotsDays !== 0) {
    throw new Error('PostgreSQL runtime cannot seed demo data');
  }
  const db = await openRuntimeDatabase(options);
  try {
    const admins = await db.query("SELECT id FROM users WHERE role='admin' AND status='active' LIMIT 1");
    if (!admins.rowCount) throw new Error('Create the first administrator before starting the staging server');
    await expireReservations(db, config);
    return buildHttpApp(config, db, {
      closeDb: () => db.close(),
      readiness: async () => (await db.query('SELECT 1 AS ok')).rows[0]?.ok === 1,
    });
  } catch (error) {
    await db.close();
    throw error;
  }
}

function buildHttpApp(config, db, { closeDb, readiness = null }) {
  const routes = buildRoutes();
  let expiryTask = null;
  const expiryTimer = setInterval(() => {
    if (expiryTask) return;
    expiryTask = Promise.resolve().then(() => expireReservations(db, config))
      .catch(() => console.error('[afiati] expire reservations failed'))
      .finally(() => { expiryTask = null; });
  }, 60_000);
  expiryTimer.unref?.();

  const server = http.createServer(async (req, res) => {
    const requestId = makeRequestId();
    const startedAt = process.hrtime.bigint();
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    applySecurityHeaders(res, config);
    applyCors(req, res, config);
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      if (!config.logRequests) return;
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      console.log(JSON.stringify({
        at: new Date().toISOString(),
        requestId,
        method: req.method,
        path: pathname,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        ip: getClientIp(req, config.trustProxy),
      }));
    });

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    try {
      if (!pathname.startsWith('/api/')) {
        const served = await serveStatic(req, res, config, pathname, requestId);
        if (served) return;
        return sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'الصفحة غير موجودة' } }, requestId);
      }

      const globalLimit = rateLimit(req, config, 'api', 600, 60_000);
      if (!globalLimit.allowed) {
        return sendJson(res, 429, {
          error: { code: 'RATE_LIMITED', message: 'طلبات كثيرة، حاول بعد قليل' },
          requestId,
        }, requestId, { 'Retry-After': String(globalLimit.retryAfter) });
      }

      if (pathname === '/api/health') {
        if (readiness) {
          let ready = false;
          try { ready = await readiness(); } catch { /* no database details */ }
          if (!ready) return sendJson(res, 503, { ok: false, service: 'afiati-platform' }, requestId);
        }
        return sendJson(res, 200, {
          ok: true,
          service: 'afiati-platform',
          time: new Date().toISOString(),
          demoMode: config.demoMode,
        }, requestId);
      }

      let matched = null;
      let params = null;
      for (const route of routes) {
        const result = routeMatches(route, req.method, pathname);
        if (result) {
          matched = route;
          params = result;
          break;
        }
      }
      if (!matched) {
        return sendJson(res, 404, {
          error: { code: 'NOT_FOUND', message: 'المسار غير موجود' },
          requestId,
        }, requestId);
      }

      let auth = null;
      if (matched.auth) {
        auth = await authenticate(db, req);
        if (!auth) {
          return sendJson(res, 401, {
            error: { code: 'UNAUTHORIZED', message: 'سجّل الدخول أولاً' },
            requestId,
          }, requestId);
        }
        if (matched.roles && !matched.roles.includes(auth.user.role)) {
          return sendJson(res, 403, {
            error: { code: 'FORBIDDEN', message: 'ليس لديك صلاحية لهذا الإجراء' },
            requestId,
          }, requestId);
        }
      }

      const body = ['POST', 'PATCH', 'PUT'].includes(req.method)
        ? await readRequestBody(req, config)
        : {};
      const context = requestContext(req, auth?.user || null, config);

      const send = (status, payload, extraHeaders = {}) => {
        sendJson(res, status, { ...payload, requestId }, requestId, extraHeaders);
      };

      await matched.handler({
        req,
        res,
        url,
        params,
        body,
        user: auth?.user || null,
        session: auth?.session || null,
        context,
        db,
        config,
        requestId,
        send,
      });
    } catch (error) {
      if (res.headersSent) {
        try { res.end(); } catch { /* ignore */ }
        return;
      }

      if (error instanceof HttpError) {
        return sendJson(res, error.status, {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          },
          requestId,
        }, requestId);
      }

      if (String(error.code || '').startsWith('SQLITE_CONSTRAINT') ||
          ['23503', '23505', '23514', '40001', '40P01'].includes(error.code)) {
        return sendJson(res, 409, {
          error: { code: 'CONFLICT', message: 'تعارض في البيانات، حدّث الصفحة وحاول مجدداً' },
          requestId,
        }, requestId);
      }

      if (readiness) console.error(`[afiati] ${requestId} database/request failure`);
      else console.error(`[afiati] ${requestId}`, error);
      return sendJson(res, 500, {
        error: { code: 'INTERNAL_ERROR', message: 'حدث خطأ غير متوقع' },
        requestId,
      }, requestId);
    }
  });

  let closing = null;
  function close() {
    if (closing) return closing;
    closing = (async () => {
      clearInterval(expiryTimer);
      await new Promise((resolve) => server.close(() => resolve()));
      if (expiryTask) await expiryTask;
      await closeDb();
    })();
    return closing;
  }

  return { server, db, config, close };
}
