// Requires an isolated loopback database named afiati_test (or afiati_test_*).
// The API still uses SQLite; these are real PostgreSQL foundation tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { applyPostgresMigrations, createPostgresPool, postgresDatabase, testDatabaseOptions } from '../src/postgres.js';

test('PostgreSQL: real migrations, roles, rollback and concurrent inventory', async t => {
  const pool = await createPostgresPool(testDatabaseOptions());
  const db = postgresDatabase(pool);
  let medicineId;
  let userId;
  let pharmacyId;
  let offerId;
  const suffix = randomUUID();
  const now = new Date().toISOString();
  try {
    await t.test('all migrations apply and rerun without duplicating versions', async () => {
      await applyPostgresMigrations(pool);
      assert.deepEqual(await applyPostgresMigrations(pool), []);
      assert.equal(await db.ready(), true);
      const verify = await readFile(new URL('../../scripts/verify-postgres.sql', import.meta.url), 'utf8');
      await pool.query(verify);
      const tables = await db.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='afiati' AND table_type='BASE TABLE'");
      assert.equal(tables.rows[0].n, 13);
    });
    await t.test('runtime role can read but cannot change the migration ledger or audit history', async () => {
      await db.transaction(async tx => {
        await tx.query('SET LOCAL ROLE afiati_app');
        const r = await tx.query('SELECT count(*)::int AS n FROM afiati.schema_migrations');
        assert.equal(r.rows[0].n, 2);
      });
      await assert.rejects(db.transaction(async tx => {
        await tx.query('SET LOCAL ROLE afiati_app');
        await tx.query('UPDATE afiati.schema_migrations SET name=name WHERE version=1');
      }), e => e.code === '42501');
      await assert.rejects(db.transaction(async tx => {
        await tx.query('SET LOCAL ROLE afiati_app');
        await tx.query('DELETE FROM afiati.audit_logs');
      }), e => e.code === '42501');
    });
    await t.test('transaction rollback removes a synthetic inserted row', async () => {
      await assert.rejects(db.transaction(async tx => {
        await tx.query('INSERT INTO afiati.medicines(name, created_at, updated_at) VALUES($1,$2,$2)', ['rollback-' + suffix, now]);
        throw new Error('rollback probe');
      }), /rollback probe/);
      const r = await db.query('SELECT id FROM afiati.medicines WHERE name=$1', ['rollback-' + suffix]);
      assert.equal(r.rowCount, 0);
    });
    await t.test('two simultaneous requests cannot both deduct the last item', async () => {
      const inserted = await db.transaction(async tx => {
        const user = (await tx.query("INSERT INTO afiati.users(phone,name,password_hash,password_salt,role,created_at,updated_at) VALUES($1,$2,'synthetic-not-a-credential','synthetic','pharmacy',$3,$3) RETURNING id", ['test-' + suffix, 'Test pharmacy', now])).rows[0].id;
        const pharmacy = (await tx.query("INSERT INTO afiati.pharmacies(user_id,name,city,area,address,phone,license_number,status,created_at,updated_at) VALUES($1,'Test pharmacy','Test','Test','Test',$2,$2,'verified',$3,$3) RETURNING id", [user, suffix, now])).rows[0].id;
        const medicine = (await tx.query('INSERT INTO afiati.medicines(name,created_at,updated_at) VALUES($1,$2,$2) RETURNING id', ['Test medicine ' + suffix, now])).rows[0].id;
        const offer = (await tx.query("INSERT INTO afiati.pharmacy_offers(pharmacy_id,medicine_id,price,quantity,status,created_at,updated_at) VALUES($1,$2,100,1,'low_stock',$3,$3) RETURNING id", [pharmacy, medicine, now])).rows[0].id;
        return { user, pharmacy, medicine, offer };
      });
      ({ user: userId, pharmacy: pharmacyId, medicine: medicineId, offer: offerId } = inserted);
      const buy = () => db.transaction(async tx => {
        await tx.query('SET LOCAL ROLE afiati_app');
        return (await tx.query("UPDATE afiati.pharmacy_offers SET quantity=quantity-1,status='out_of_stock',updated_at=$2 WHERE id=$1 AND quantity>=1 RETURNING id", [offerId, now])).rowCount;
      });
      assert.deepEqual((await Promise.all([buy(), buy()])).sort(), [0, 1]);
      const r = await db.query('SELECT quantity FROM afiati.pharmacy_offers WHERE id=$1', [offerId]);
      assert.equal(r.rows[0].quantity, 0);
      await assert.rejects(db.query('UPDATE afiati.pharmacy_offers SET quantity=-1 WHERE id=$1', [offerId]), e => e.code === '23514');
    });
  } finally {
    // Only clean the synthetic fixture created by this test, as the test owner.
    try {
      if (offerId) await db.query('DELETE FROM afiati.pharmacy_offers WHERE id=$1', [offerId]);
      if (pharmacyId) await db.query('DELETE FROM afiati.pharmacies WHERE id=$1', [pharmacyId]);
      if (medicineId) await db.query('DELETE FROM afiati.medicines WHERE id=$1', [medicineId]);
      if (userId) await db.query('DELETE FROM afiati.users WHERE id=$1', [userId]);
    } finally { await db.close(); }
  }
});
