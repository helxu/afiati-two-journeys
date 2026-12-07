import { authRoutes } from '../src/routes/auth.js';
import { notificationRoutes } from '../src/routes/notifications.js';
import { authenticate, hashToken, notify, requestContext } from '../src/security.js';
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

test('PostgreSQL auth: registration, sessions, provider approval gate and notification isolation', async () => {
  const pool = await createPostgresPool(testDatabaseOptions());
  const db = postgresDatabase(pool);
  const suffix = String(randomUUID().replace(/[^0-9]/g, '') + '000000000000').slice(0, 10);
  const patientPhone = '990' + suffix;
  const otherPhone = '991' + suffix;
  const providerPhone = '992' + suffix;
  const pharmacyPhone = '993' + suffix;
  const failedPhone = '994' + suffix;
  const phones = [patientPhone, otherPhone, providerPhone, pharmacyPhone, failedPhone];
  const password = 'TestOnly#2026';
  const newPassword = 'TestChanged#2026';
  const config = { trustProxy: false, rateLimitEnabled: false, sessionTtlMs: 60_000, demoMode: false };
  // Every call uses the restricted group role, never the migration owner.
  const runtime = {
    transaction: callback => db.transaction(async tx => {
      await tx.query('SET LOCAL ROLE afiati_app');
      return callback(tx);
    }),
    query(text, params) { return this.transaction(tx => tx.query(text, params)); },
  };
  function request(token) { return { headers: token ? { authorization: 'Bearer ' + token } : {}, socket: { remoteAddress: '127.0.0.1' } }; }
  async function route(method, path, body = {}, token = null, params = {}) {
    const item = [...authRoutes, ...notificationRoutes].find(r => r.method === method && r.path === path);
    assert.ok(item, path);
    const req = request(token);
    const auth = item.auth ? await authenticate(runtime, req) : null;
    if (item.auth && !auth) return { status: 401 };
    let result;
    try {
      await item.handler({ db: runtime, body, req, config, context: requestContext(req, auth?.user || null, config),
        user: auth?.user, session: auth?.session, params, url: new URL('http://localhost' + path),
        send: (status, body) => { result = {status, body}; } });
      return result;
    } catch (error) {
      if (error.status) return { status: error.status, body: { error: {code: error.code} } };
      throw error;
    }
  }
  try {
    await applyPostgresMigrations(pool);
    const register = phone => route('POST','/api/auth/register/patient',{phone,name:'Synthetic patient',password});
    const [first, duplicate] = await Promise.all([register(patientPhone),register(patientPhone)]);
    assert.deepEqual([first.status,duplicate.status].sort(),[201,409]);
    const patient = first.status === 201 ? first.body : duplicate.body;
    const other = await register(otherPhone);
    assert.equal(other.status,201);
    assert.equal(patient.user.role,'patient');
    assert.equal(typeof patient.user.id,'number');
    assert.equal(typeof patient.token,'string');
    assert.equal(patient.user.password_hash,undefined);
    const stored = await db.query('SELECT token_hash FROM afiati.sessions WHERE user_id=$1',[patient.user.id]);
    assert.equal(stored.rows[0].token_hash,hashToken(patient.token));
    assert.notEqual(stored.rows[0].token_hash,patient.token);
    const login = (phone,pass=password) => route('POST','/api/auth/login',{phone,password:pass});
    assert.equal((await login(patientPhone,'invalid')).status,401);
    const second = await login(patientPhone);
    assert.equal(second.status,200);
    const me = await route('GET','/api/auth/me',{},patient.token);
    assert.equal(me.body.user.id,patient.user.id);
    const licenseNumber = 'TEST-' + suffix;
    const provider = (phone,role,license) => route('POST','/api/auth/register/provider',
      {phone,name:'Synthetic manager',password,role,providerName:'Synthetic provider',city:'Test City',area:'Test area',address:'Test address',licenseNumber:license});
    const clinic = await provider(providerPhone,'clinic',licenseNumber);
    assert.equal(clinic.status,201);
    assert.equal(clinic.body.provider.status,'pending');
    assert.equal(clinic.body.provider.type,'clinic');
    const pharmacy = await provider(pharmacyPhone,'pharmacy',licenseNumber + '-P');
    assert.equal(pharmacy.status,201);
    assert.equal(pharmacy.body.provider.status,'pending');
    const bad = await provider(failedPhone,'clinic',licenseNumber);
    assert.equal(bad.status,409);
    assert.equal((await db.query('SELECT id FROM afiati.users WHERE phone=$1',[failedPhone])).rowCount,0);
    const n = await notify(runtime, patient.user.id,'test','Test','Test',{synthetic:true});
    const otherRead = await route('POST','/api/notifications/:id/read',{},other.body.token,{id:n});
    assert.equal(otherRead.body.changed,false);
    const unread = await route('GET','/api/notifications/unread-count',{},patient.token);
    assert.equal(unread.body.unread,1);
    const ownRead = await route('POST','/api/notifications/:id/read',{},patient.token,{id:n});
    assert.equal(ownRead.body.changed,true);
    assert.equal(ownRead.body.unread,0);
    const changed = await route('POST','/api/auth/change-password',{currentPassword:password,newPassword},patient.token);
    assert.equal(changed.status,200);
    assert.equal(await authenticate(runtime,request(second.body.token)),null);
    assert.ok(await authenticate(runtime,request(patient.token)));
    assert.equal((await login(patientPhone,password)).status,401);
    const fresh = await login(patientPhone,newPassword);
    assert.equal(fresh.status,200);
    assert.equal((await route('POST','/api/auth/logout',{},fresh.body.token)).status,200);
    assert.equal(await authenticate(runtime,request(fresh.body.token)),null);
    await db.query("UPDATE afiati.users SET status='suspended' WHERE id=$1",[patient.user.id]);
    assert.equal(await authenticate(runtime,request(patient.token)),null);
    assert.equal((await login(patientPhone,newPassword)).status,403);
  } finally {
    // Delete synthetic accounts and associated audit records as the test owner.
    try {
      await db.transaction(async tx => {
        await tx.query('DELETE FROM afiati.audit_logs WHERE actor_user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[phones]);
        await tx.query('DELETE FROM afiati.users WHERE phone=ANY($1::text[])',[phones]);
      });
    } finally { await db.close(); }
  }
});
