import { readFile } from 'node:fs/promises';
import { applyPostgresMigrations, createPostgresPool, testDatabaseOptions } from '../server/src/postgres.js';

let pool;
try {
  pool = await createPostgresPool(testDatabaseOptions());
  const applied = await applyPostgresMigrations(pool);
  await pool.query(await readFile(new URL('./verify-postgres.sql', import.meta.url), 'utf8'));
  console.log('PostgreSQL schema and role checks passed. Applied versions:', applied.join(', ') || 'none (already applied)');
} catch (error) {
  console.error('PostgreSQL test migration failed:', error.code || error.name);
  process.exitCode = 1;
} finally {
  if (pool) await pool.end();
}
