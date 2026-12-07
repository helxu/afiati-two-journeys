import { publicRoutes } from '../src/routes/public.js';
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

test('PostgreSQL catalog: existing route handlers return the public REST contract', async () => {
  const pool = await createPostgresPool(testDatabaseOptions());
  const db = postgresDatabase(pool);
  const rollback = new Error('rollback synthetic catalog fixtures');
  const unique = randomUUID();
  const now = new Date().toISOString();
  const city = 'Catalog test ' + unique;
  try {
    await applyPostgresMigrations(pool);
    try {
      await db.transaction(async tx => {
        async function id(sql, params) { return (await tx.query(sql, params)).rows[0].id; }
        const providerUser = async (role, suffix) => id(
          "INSERT INTO afiati.users(phone,name,password_hash,password_salt,role,created_at,updated_at) VALUES($1,'Test','synthetic','synthetic',$2,$3,$3) RETURNING id",
          [unique + suffix, role, now]);
        const clinicUser = await providerUser('clinic', '-clinic');
        const pendingUser = await providerUser('clinic', '-pending');
        const pharmacyUser = await providerUser('pharmacy', '-pharmacy');
        const pendingPharmacyUser = await providerUser('pharmacy', '-pending-pharmacy');
        async function clinic(userId, suffix, status, name) { return id(
          "INSERT INTO afiati.clinics(user_id,name,city,area,address,phone,license_number,status,created_at,updated_at) VALUES($1,$2,$3,'Test','Test','000',$4,$5,$6,$6) RETURNING id",
          [userId, name, city, unique + suffix, status, now]); }
        const clinicId = await clinic(clinicUser, '-clinic', 'verified', 'Verified clinic');
        const pendingId = await clinic(pendingUser, '-pending', 'pending', 'Pending clinic');
        async function doctor(c, name, active) { return id(
          "INSERT INTO afiati.doctors(clinic_id,name,specialty,fee,rating,image,active,created_at,updated_at) VALUES($1,$2,'Catalog specialty',100,4.5,'test-image',$3,$4,$4) RETURNING id",
          [c, name, active, now]); }
        const doctorId = await doctor(clinicId, 'Visible doctor', 1);
        const hiddenDoctor = await doctor(pendingId, 'Pending doctor', 1);
        const inactiveDoctor = await doctor(clinicId, 'Inactive doctor', 0);
        const date = now.slice(0,10);
        const slotId = await id(
          "INSERT INTO afiati.doctor_slots(doctor_id,slot_date,slot_time,status,created_at,updated_at) VALUES($1,$2,'09:00','open',$3,$3) RETURNING id",
          [doctorId, date, now]);
        await id(
          "INSERT INTO afiati.doctor_slots(doctor_id,slot_date,slot_time,status,created_at,updated_at) VALUES($1,$2,'10:00','booked',$3,$3) RETURNING id",
          [doctorId, date, now]);
        async function pharmacy(userId, suffix, status) { return id(
          "INSERT INTO afiati.pharmacies(user_id,name,city,area,address,phone,license_number,status,created_at,updated_at) VALUES($1,'Catalog pharmacy',$2,'Test','Test','000',$3,$4,$5,$5) RETURNING id",
          [userId, city, unique + suffix, status, now]); }
        const pharmacyId = await pharmacy(pharmacyUser, '-pharmacy', 'verified');
        const pendingPharmacy = await pharmacy(pendingPharmacyUser, '-pending-pharmacy', 'pending');
        const medicineId = await id(
          "INSERT INTO afiati.medicines(name,image,created_at,updated_at) VALUES($1,'test-med-image',$2,$2) RETURNING id",
          ['Catalog medicine ' + unique, now]);
        async function offer(p, price) { return id(
          "INSERT INTO afiati.pharmacy_offers(pharmacy_id,medicine_id,price,quantity,status,created_at,updated_at) VALUES($1,$2,$3,2,'low_stock',$4,$4) RETURNING id",
          [p, medicineId, price, now]); }
        await offer(pharmacyId, 100);
        await offer(pendingPharmacy, 20);
        await tx.query('SET LOCAL ROLE afiati_app');
        async function route(path, { query = {}, params = {} } = {}) {
          const handler = publicRoutes.find(r => r.path === path && r.method === 'GET').handler;
          const url = new URL('http://localhost' + path);
          for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
          let response;
          await handler({ db: tx, url, params, config: { demoMode: false }, send: (status, body) => { response = { status, body }; } });
          assert.equal(response.status, 200);
          return response.body;
        }
        const meta = await route('/api/public/meta');
        assert.equal(meta.demo, false);
        assert.ok(meta.cities.includes(city));
        assert.ok(meta.pharmacyCities.includes(city));
        const doctors = await route('/api/public/doctors', { query: { city } });
        assert.equal(doctors.total, 1);
        assert.equal(doctors.data[0].id, doctorId);
        assert.equal(doctors.data[0].clinicId, clinicId);
        assert.equal(doctors.data[0].clinicName, 'Verified clinic');
        assert.equal(doctors.data[0].rating, 4.5);
        assert.equal(doctors.data[0].nextSlot.id, slotId);
        assert.equal(doctors.data[0].nextSlot.slotTime, '09:00');
        assert.equal(doctors.data[0].openSlotCount, 1);
        const detail = await route('/api/public/doctors/:id', { params: { id: doctorId } });
        assert.equal(detail.data.slots.length, 1);
        assert.equal(detail.data.image, 'test-image');
        for (const id of [hiddenDoctor, inactiveDoctor]) {
          await assert.rejects(route('/api/public/doctors/:id', { params: { id } }), e => e.status === 404);
        }
        const list = await route('/api/public/medicines', { query: { city, q: unique } });
        assert.equal(list.total, 1);
        assert.equal(list.data[0].id, medicineId);
        assert.equal(list.data[0].offers.length, 1);
        assert.equal(list.data[0].offers[0].pharmacyId, pharmacyId);
        assert.equal(list.data[0].offers[0].medicineId, medicineId);
        assert.equal(list.data[0].offers[0].medicineImage, 'test-med-image');
        assert.equal(list.data[0].minPrice, 100);
        const medDetail = await route('/api/public/medicines/:id', { params: { id: medicineId } });
        assert.equal(medDetail.data.maxPrice, 100);
        assert.equal(medDetail.data.inStock, true);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    const r = await db.query('SELECT count(*)::int AS n FROM afiati.clinics WHERE city=$1', [city]);
    assert.equal(r.rows[0].n, 0, 'Synthetic fixture transaction must roll back');
  } finally {
    await db.close();
  }
});
