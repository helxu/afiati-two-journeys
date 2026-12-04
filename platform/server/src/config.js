import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from './env.js';

loadEnvFile();

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '..', '..');
const serverDir = path.resolve(here, '..');

function envBoolean(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return !['0', 'false', 'no', 'off'].includes(String(value).toLowerCase());
}

function envNumber(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

function envList(name, fallback) {
  const value = process.env[name];
  if (!value) return fallback;
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

const rootFromEnv = process.env.AFIATI_ROOT || rootDir;
const configuredDb = process.env.DB_PATH || path.join(serverDir, 'data', 'afiati.sqlite');

export const config = {
  rootDir: rootFromEnv,
  serverDir,
  webDir: path.join(rootFromEnv, 'web'),
  schemaPath: path.join(serverDir, 'schema.sql'),
  dbPath: path.isAbsolute(configuredDb) ? configuredDb : path.resolve(rootFromEnv, configuredDb),
  env: process.env.NODE_ENV || 'development',
  host: process.env.HOST || '127.0.0.1',
  port: envNumber('PORT', 9000),
  timezone: process.env.APP_TIMEZONE || 'Asia/Aden',
  demoMode: envBoolean('DEMO_MODE', true),
  seedDemo: envBoolean('SEED_DEMO', true),
  autoSlotsDays: Math.max(0, Math.min(30, envNumber('AUTO_SLOTS_DAYS', 3))),
  sessionTtlMs: Math.max(1, envNumber('SESSION_TTL_HOURS', 168)) * 60 * 60 * 1000,
  bodyLimitBytes: Math.max(1024, envNumber('BODY_LIMIT_BYTES', 1_000_000)),
  rateLimitEnabled: envBoolean('RATE_LIMIT_ENABLED', true),
  trustProxy: envBoolean('TRUST_PROXY', false),
  corsOrigins: envList('CORS_ORIGINS', [
    'http://127.0.0.1:9000',
    'http://localhost:9000',
  ]),
  isTest: process.env.NODE_ENV === 'test' || envBoolean('AFIATI_TEST', false),
  logRequests: envBoolean('LOG_REQUESTS', true),
  maxPageSize: 200,
  defaultPageSize: 50,
};

export default config;
