// PostgreSQL foundation. This does not replace the existing SQLite API yet.
import { readFile } from 'node:fs/promises';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function parseDatabaseUrl(connectionString) {
  let url;
  try { url = new URL(connectionString); } catch {
    throw new Error('A valid PostgreSQL connection URL is required');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname || !url.username || !url.pathname.slice(1) ||
      url.search || url.hash) {
    throw new Error('Use a PostgreSQL URI with a database, username and no query parameters or fragment');
  }
  return url;
}

export function postgresOptions({ connectionString, ca, localPlaintext = false, max = 5 } = {}) {
  const url = parseDatabaseUrl(connectionString);
  if (localPlaintext && !loopback.has(url.hostname)) {
    throw new Error('Unencrypted PostgreSQL is allowed only for explicitly selected loopback tests');
  }
  if (!Number.isInteger(max) || max < 1 || max > 20) throw new Error('Invalid PostgreSQL pool size');
  const certificate = typeof ca === 'string' ? ca.replace(/\\n/g, '\n').trim() : '';
  return {
    connectionString,
    ssl: localPlaintext ? false : { rejectUnauthorized: true, ...(certificate ? { ca: certificate } : {}) },
    max,
    connectionTimeoutMillis: 8000,
    idleTimeoutMillis: 30000,
    application_name: 'afiati',
  };
}

// The test entry points deliberately reject remote hosts and database names
// that do not identify a disposable test database.
export function testDatabaseOptions(env = process.env) {
  const connectionString = env.AFIATI_TEST_DATABASE_URL;
  const url = parseDatabaseUrl(connectionString);
  if (!loopback.has(url.hostname) || !/^afiati_test(?:_[a-z0-9_]+)?$/.test(url.pathname.slice(1))) {
    throw new Error('AFIATI_TEST_DATABASE_URL must target a loopback afiati_test database');
  }
  return { connectionString, localPlaintext: true, max: 5 };
}

export async function createPostgresPool(options) {
  const config = postgresOptions(options);
  const { Pool } = (await import('pg')).default;
  const pool = new Pool(config);
  // Do not log connection strings, parameters, or raw database errors.
  pool.on('error', () => console.error('[afiati] PostgreSQL idle connection failed'));
  return pool;
}

export function postgresDatabase(pool) {
  const configure = client => client.query('SET search_path TO pg_catalog, afiati, pg_temp');
  const query = async (text, values = []) => {
    const client = await pool.connect();
    let usable = true;
    try {
      try { await configure(client); } catch (error) { usable = false; throw error; }
      return await client.query(text, values);
    } finally {
      client.release(usable ? undefined : true);
    }
  };
  const transaction = async callback => {
    const client = await pool.connect();
    let active = false;
    let discard = false;
    try {
      try { await configure(client); } catch (error) { discard = true; throw error; }
      await client.query('BEGIN');
      active = true;
      const tx = Object.freeze({
        query: (text, values = []) => {
          if (!active) throw new Error('PostgreSQL transaction is closed');
          return client.query(text, values);
        },
      });
      let result;
      try { result = await callback(tx); } finally { active = false; }
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      throw error;
    } finally {
      active = false;
      client.release(discard ? true : undefined);
    }
  };
  return Object.freeze({
    query,
    transaction,
    async ready() {
      const result = await query('SELECT version, name FROM afiati.schema_migrations ORDER BY version');
      return result.rows.length === 2 && result.rows[0].version === 1 &&
        result.rows[0].name === 'initial_schema' && result.rows[1].version === 2 &&
        result.rows[1].name === 'runtime_permissions';
    },
    close: () => pool.end(),
  });
}

export async function openPostgres(options) {
  return postgresDatabase(await createPostgresPool(options));
}

const manifest = Object.freeze([
  { version: 1, name: 'initial_schema', file: '001_initial_schema.sql' },
  { version: 2, name: 'runtime_permissions', file: '002_runtime_permissions.sql' },
]);

async function migrationStatus(client) {
  const result = await client.query("SELECT to_regclass('afiati.schema_migrations') IS NOT NULL AS exists");
  if (!result.rows[0].exists) return [];
  const applied = (await client.query('SELECT version, name FROM afiati.schema_migrations ORDER BY version')).rows;
  if (applied.length > manifest.length || applied.some((item, index) =>
    item.version !== manifest[index]?.version || item.name !== manifest[index]?.name)) {
    throw new Error('Unexpected PostgreSQL migration history; stop and inspect');
  }
  return applied;
}

// A dedicated migration connection, not the runtime login. Each SQL file
// includes its own transaction and writes its version in the same transaction.
export async function applyPostgresMigrations(pool) {
  const client = await pool.connect();
  let locked = false;
  let discard = false;
  const appliedNow = [];
  try {
    const result = await client.query('SELECT pg_try_advisory_lock(617243, 1) AS locked');
    locked = result.rows[0].locked;
    if (!locked) throw new Error('Another PostgreSQL migration process is active');
    let applied = await migrationStatus(client);
    for (const migration of manifest.slice(applied.length)) {
      const sql = await readFile(new URL('../../migrations/' + migration.file, import.meta.url), 'utf8');
      await client.query(sql);
      applied = await migrationStatus(client);
      if (applied.length !== migration.version) throw new Error('Migration ledger was not updated');
      appliedNow.push(migration.version);
    }
    return appliedNow;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally {
    if (locked && !discard) {
      try { await client.query('SELECT pg_advisory_unlock(617243, 1)'); } catch { discard = true; }
    }
    client.release(discard ? true : undefined);
  }
}
