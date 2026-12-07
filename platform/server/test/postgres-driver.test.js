import test from 'node:test';
import assert from 'node:assert/strict';
import { postgresOptions, postgresDatabase, testDatabaseOptions, applyPostgresMigrations } from '../src/postgres.js';

const remote = 'postgresql://test_user:test_only@example.invalid:5432/postgres';
const local = 'postgresql://test_user:test_only@127.0.0.1:5432/afiati_test';

test('PostgreSQL options enforce verified TLS and reject URI SSL overrides', () => {
  const options = postgresOptions({ connectionString: remote, ca: 'line1\\nline2' });
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(options.ssl.ca, 'line1\nline2');
  assert.throws(() => postgresOptions({ connectionString: remote + '?sslmode=disable' }));
  assert.throws(() => postgresOptions({ connectionString: remote, localPlaintext: true }));
  assert.throws(() => postgresOptions({ connectionString: remote, max: 0 }));
  assert.equal(postgresOptions(testDatabaseOptions({ AFIATI_TEST_DATABASE_URL: local })).ssl, false);
  assert.throws(() => testDatabaseOptions({ AFIATI_TEST_DATABASE_URL: remote }));
  assert.throws(() => testDatabaseOptions({ AFIATI_TEST_DATABASE_URL: local.replace('afiati_test', 'postgres') }));
});

function fakePool(behavior = async () => ({ rows: [] })) {
  const calls = [];
  const client = {
    async query(sql, params) { calls.push({ sql, params }); return behavior(sql, params); },
    release(discard) { calls.push({ release: discard ?? false }); },
  };
  return { calls, async connect() { return client; }, async end() { calls.push({ end: true }); } };
}

test('PostgreSQL transaction uses a single client and commits on success', async () => {
  const pool = fakePool();
  const db = postgresDatabase(pool);
  const result = await db.transaction(async tx => {
    await tx.query('SELECT $1', [123]);
    return 7;
  });
  assert.equal(result, 7);
  assert.deepEqual(pool.calls.map(x => x.sql ?? x.release), [
    'SET search_path TO pg_catalog, afiati, pg_temp', 'BEGIN', 'SELECT $1', 'COMMIT', false,
  ]);
  assert.deepEqual(pool.calls[2].params, [123]);
});

test('PostgreSQL transaction rolls back on failure and preserves original error', async () => {
  const pool = fakePool();
  const db = postgresDatabase(pool);
  const failure = new Error('synthetic');
  await assert.rejects(db.transaction(async tx => {
    await tx.query('SELECT $1', [123]);
    throw failure;
  }), error => error === failure);
  assert.deepEqual(pool.calls.map(x => x.sql ?? x.release), [
    'SET search_path TO pg_catalog, afiati, pg_temp', 'BEGIN', 'SELECT $1', 'ROLLBACK', false,
  ]);
});

test('PostgreSQL discards a connection when rollback fails', async () => {
  const pool = fakePool(async sql => { if (sql === 'ROLLBACK') throw new Error('disconnected'); return { rows: [] }; });
  const db = postgresDatabase(pool);
  const failure = new Error('synthetic');
  await assert.rejects(db.transaction(async () => { throw failure; }), error => error === failure);
  assert.equal(pool.calls.at(-1).release, true);
});

test('PostgreSQL migration refuses a concurrent migration owner', async () => {
  const pool = fakePool(async sql => sql.includes('pg_try_advisory_lock') ? { rows: [{ locked: false }] } : { rows: [] });
  await assert.rejects(applyPostgresMigrations(pool), /Another PostgreSQL migration/);
  assert.equal(pool.calls.at(-1).release, false);
  assert.ok(!pool.calls.some(x => x.sql?.includes('CREATE SCHEMA')));
});
