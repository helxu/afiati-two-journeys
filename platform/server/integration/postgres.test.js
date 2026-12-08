import { createPostgresRuntimeApp } from '../src/app.js';
import { openRuntimeDatabase, assertRuntimePrivileges, bootstrapFirstAdmin } from '../src/runtime.js';
import { createPostgresTestApp } from '../src/app.js';
import { adminRoutes } from '../src/routes/admin.js';
import { pharmacyRoutes } from '../src/routes/pharmacy.js';
import { clinicRoutes } from '../src/routes/clinic.js';
import { patientRoutes } from '../src/routes/patient.js';
import { expireReservations } from '../src/domain.js';
import { authRoutes } from '../src/routes/auth.js';
import { notificationRoutes } from '../src/routes/notifications.js';
import { authenticate, hashToken, notify, requestContext, createSession, hashPassword } from '../src/security.js';
import { publicRoutes } from '../src/routes/public.js';
// Requires an isolated loopback database named afiati_test (or afiati_test_*).
// Real PostgreSQL schema, handlers, HTTP and restricted-runtime integration tests.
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

test('PostgreSQL patient routes: concurrent bookings, idempotency, inventory and cancellation', async () => {
  const pool = await createPostgresPool(testDatabaseOptions());
  const db = postgresDatabase(pool);
  const suffix = randomUUID();
  const now = new Date().toISOString();
  const date = new Date(Date.now()+86400000).toISOString().slice(0,10);
  const config = {timezone:'Asia/Aden'};
  const runtime = {
    transaction: callback => db.transaction(async tx => {
      await tx.query('SET LOCAL ROLE afiati_app');
      return callback(tx);
    }),
    query(text, values) { return this.transaction(tx => tx.query(text, values)); },
  };
  const ids = {};
  const phone = n => '99' + n + String(suffix.replace(/[^0-9]/g,'')+'0000000000').slice(0,9);
  const fixturePhones = [phone(1),phone(2),phone(3),phone(4),phone(5),phone(6),phone(7),phone(8)];
  async function route(user, method, path, body={}, params={}) {
    const item=[...patientRoutes,...clinicRoutes,...pharmacyRoutes,...adminRoutes,...publicRoutes].find(r=>r.method===method&&r.path===path);
    assert.ok(item,path);
    if(item.roles && !item.roles.includes(user.role))return {status:403};
    const url = new URL('http://localhost'+path);
    if (method === 'GET') for (const [k,v] of Object.entries(body)) url.searchParams.set(k,String(v));
    let result;
    try {
      await item.handler({db:runtime,user,body,params,config,context:{user,ip:'127.0.0.1'},
        url,send:(status,body)=>{result={status,body};}});
      return result;
    } catch(error) {
      if(error.status)return {status:error.status,body:{error:{code:error.code}}};
      throw error;
    }
  }
  try {
    await applyPostgresMigrations(pool);
    await db.transaction(async tx=>{
      const id=async(sql,args)=>(await tx.query(sql,args)).rows[0].id;
      const user=async(n,role)=>id("INSERT INTO afiati.users(phone,name,password_hash,password_salt,role,created_at,updated_at) VALUES($1,'Synthetic test','synthetic','synthetic',$2,$3,$3) RETURNING id",[phone(n),role,now]);
      ids.a=await user(1,'patient');ids.b=await user(2,'patient');
      ids.clinicUser=await user(3,'clinic');ids.pharmacyUser=await user(4,'pharmacy');ids.otherClinicUser=await user(5,'clinic');ids.otherPharmacyUser=await user(6,'pharmacy');ids.admin=await user(7,'admin');ids.otherAdmin=await user(8,'admin');
      ids.clinic=await id("INSERT INTO afiati.clinics(user_id,name,city,area,address,phone,license_number,status,created_at,updated_at) VALUES($1,'Test clinic','Test','Test','Test','000',$2,'verified',$3,$3) RETURNING id",[ids.clinicUser,suffix+'-C',now]);
      ids.otherClinic=await id("INSERT INTO afiati.clinics(user_id,name,city,area,address,phone,license_number,status,created_at,updated_at) VALUES($1,'Other clinic','Test','Test','Test','000',$2,'verified',$3,$3) RETURNING id",[ids.otherClinicUser,suffix+'-OC',now]);
      ids.pharmacy=await id("INSERT INTO afiati.pharmacies(user_id,name,city,area,address,phone,license_number,status,created_at,updated_at) VALUES($1,'Test pharmacy','Test','Test','Test','000',$2,'verified',$3,$3) RETURNING id",[ids.pharmacyUser,suffix+'-P',now]);
      ids.otherPharmacy=await id("INSERT INTO afiati.pharmacies(user_id,name,city,area,address,phone,license_number,status,created_at,updated_at) VALUES($1,'Other pharmacy','Test','Test','Test','000',$2,'verified',$3,$3) RETURNING id",[ids.otherPharmacyUser,suffix+'-OP',now]);
      ids.doctor=await id("INSERT INTO afiati.doctors(clinic_id,name,specialty,fee,created_at,updated_at) VALUES($1,'Test doctor','Test',100,$2,$2) RETURNING id",[ids.clinic,now]);
      ids.slot=await id("INSERT INTO afiati.doctor_slots(doctor_id,slot_date,slot_time,created_at,updated_at) VALUES($1,$2,'10:00',$3,$3) RETURNING id",[ids.doctor,date,now]);
      ids.slot2=await id("INSERT INTO afiati.doctor_slots(doctor_id,slot_date,slot_time,created_at,updated_at) VALUES($1,$2,'11:00',$3,$3) RETURNING id",[ids.doctor,date,now]);
      ids.medicine=await id("INSERT INTO afiati.medicines(name,created_at,updated_at) VALUES($1,$2,$2) RETURNING id",['Test medicine '+suffix,now]);
      ids.offer=await id("INSERT INTO afiati.pharmacy_offers(pharmacy_id,medicine_id,price,quantity,status,created_at,updated_at) VALUES($1,$2,100,1,'low_stock',$3,$3) RETURNING id",[ids.pharmacy,ids.medicine,now]);
    });
    const a={id:ids.a,role:'patient',phone:phone(1)};
    const b={id:ids.b,role:'patient',phone:phone(2)};
    const book=(u,slot,key)=>route(u,'POST','/api/patient/bookings',{slotId:slot,patientName:'Synthetic patient',clientRequestId:key});
    const [one,replay]=await Promise.all([book(a,ids.slot,'same-booking'),book(a,ids.slot,'same-booking')]);
    assert.deepEqual([one.status,replay.status].sort(),[200,201]);
    assert.equal(one.body.data.id,replay.body.data.id);
    const bookingId=one.body.data.id;
    assert.equal((await book(b,ids.slot,'blocked-slot')).status,409);
    await db.query("UPDATE afiati.bookings SET internal_note='private clinic note' WHERE id=$1",[bookingId]);
    const own=await route(a,'GET','/api/patient/bookings/:id',{}, {id:bookingId});
    assert.equal(own.body.data.id,bookingId);
    assert.equal(own.body.data.clinicId,ids.clinic);
    assert.equal(Object.hasOwn(own.body.data,'internalNote'),false);
    assert.equal((await route(b,'GET','/api/patient/bookings/:id',{}, {id:bookingId})).status,404);
    const [c1,c2]=await Promise.all([route(a,'POST','/api/patient/bookings/:id/cancel',{}, {id:bookingId}),route(a,'POST','/api/patient/bookings/:id/cancel',{}, {id:bookingId})]);
    assert.deepEqual([c1.status,c2.status].sort(),[200,409]);
    const [x,y]=await Promise.all([book(a,ids.slot2,'a-slot2'),book(b,ids.slot2,'b-slot2')]);
    assert.deepEqual([x.status,y.status].sort(),[201,409]);
    const again=await book(b,ids.slot,'reopened-slot');
    assert.equal(again.status,201);
    assert.notEqual(again.body.data.publicId,one.body.data.publicId);
    const list=await route(a,'GET','/api/patient/bookings');
    assert.equal(list.status,200);
    assert.ok(list.body.data.every(r=>r.patientUserId===a.id&&!Object.hasOwn(r,'internalNote')));
    // Verify all clinic handlers against the restricted PostgreSQL role.
    const clinic = {id:ids.clinicUser,role:'clinic',phone:phone(3)};
    const otherClinic = {id:ids.otherClinicUser,role:'clinic',phone:phone(5)};
    const callClinic=(method,path,body={},params={})=>route(clinic,method,path,body,params);
    const profile=await callClinic('GET','/api/clinic/profile');
    assert.equal(profile.body.data.id,ids.clinic);
    assert.equal(profile.body.data.userId,clinic.id);
    const edited=await callClinic('PATCH','/api/clinic/profile',{name:'Updated clinic'});
    assert.equal(edited.status,200);assert.equal(edited.body.data.name,'Updated clinic');
    await db.query("UPDATE afiati.clinics SET status='rejected' WHERE id=$1",[ids.clinic]);
    assert.equal((await callClinic('GET','/api/clinic/stats')).status,403);
    assert.equal((await callClinic('POST','/api/clinic/profile/resubmit')).body.status,'pending');
    await db.query("UPDATE afiati.clinics SET status='verified' WHERE id=$1",[ids.clinic]);
    const createdDoctor=await callClinic('POST','/api/clinic/doctors',{name:'New Doctor',specialty:'Test specialty',fee:150,image:'image'});
    assert.equal(createdDoctor.status,201);
    const doctorId=createdDoctor.body.data.id;
    const editedDoctor=await callClinic('PATCH','/api/clinic/doctors/:id',{fee:180},{id:doctorId});
    assert.equal(editedDoctor.body.data.fee,180);
    assert.equal((await route(otherClinic,'PATCH','/api/clinic/doctors/:id',{fee:1},{id:doctorId})).status,404);
    const slots=await callClinic('POST','/api/clinic/slots',{doctorId,date,times:['12:00','13:00','13:00']});
    assert.deepEqual(slots.body.data.created,['12:00','13:00']);
    const duplicateSlots=await callClinic('POST','/api/clinic/slots',{doctorId,date,times:['12:00']});
    assert.deepEqual(duplicateSlots.body.data.skipped,['12:00']);
    const doctorList=await callClinic('GET','/api/clinic/doctors');
    assert.equal(doctorList.body.data.find(r=>r.id===doctorId).openSlots,2);
    const slotList=await callClinic('GET','/api/clinic/slots',{doctorId,from:date,days:1});
    assert.equal(slotList.status,200);assert.equal(slotList.body.data.length,2);
    const available={rows:slotList.body.data};
    assert.equal((await callClinic('DELETE','/api/clinic/slots/:id',{}, {id:available.rows[0].id})).status,200);
    const newSlot=available.rows[1].id;
    const newBooking=await book(a,newSlot,'clinic-flow');
    assert.equal(newBooking.status,201);
    const target=newBooking.body.data.id;
    assert.equal((await route(otherClinic,'POST','/api/clinic/bookings/:id/confirm',{}, {id:target})).status,404);
    const confirmed=await callClinic('POST','/api/clinic/bookings/:id/confirm',{}, {id:target});
    assert.equal(confirmed.body.data.status,'confirmed');
    assert.equal((await callClinic('PATCH','/api/clinic/bookings/:id/note',{note:'Private'},{id:target})).body.data.internalNote,'Private');
    const newSlots=await callClinic('POST','/api/clinic/slots',{doctorId,date,times:['14:00','15:00','16:00']});
    assert.equal(newSlots.status,201);
    const detail=await callClinic('GET','/api/clinic/bookings/:id',{}, {id:target});
    const newTime=detail.body.slots.find(r=>r.slotTime==='14:00');
    assert.ok(newTime);
    const rescheduled=await callClinic('POST','/api/clinic/bookings/:id/reschedule',{slotId:newTime.id},{id:target});
    assert.equal(rescheduled.body.data.slotId,newTime.id);
    const completed=await callClinic('POST','/api/clinic/bookings/:id/complete',{}, {id:target});
    assert.equal(completed.body.data.status,'completed');
    const missSlot=detail.body.slots.find(r=>r.slotTime==='15:00').id;
    const miss=await book(b,missSlot,'miss-probe');
    assert.equal(miss.status,201);
    await callClinic('POST','/api/clinic/bookings/:id/confirm',{}, {id:miss.body.data.id});
    assert.equal((await callClinic('POST','/api/clinic/bookings/:id/no-show',{}, {id:miss.body.data.id})).body.data.status,'no_show');
    const rejectSlot=detail.body.slots.find(r=>r.slotTime==='16:00').id;
    const rejectedBooking=await book(b,rejectSlot,'reject-probe');
    assert.equal(rejectedBooking.status,201);
    const [cancelled,rejected]=await Promise.all([
      route(b,'POST','/api/patient/bookings/:id/cancel',{}, {id:rejectedBooking.body.data.id}),
      callClinic('POST','/api/clinic/bookings/:id/reject',{reason:'test'},{id:rejectedBooking.body.data.id})
    ]);
    assert.deepEqual([cancelled.status,rejected.status].sort(),[200,409]);
    assert.equal((await db.query('SELECT status FROM afiati.doctor_slots WHERE id=$1',[rejectSlot])).rows[0].status,'open');
    assert.equal((await callClinic('DELETE','/api/clinic/slots/:id',{}, {id:rejectSlot})).status,409);
    const stats=await callClinic('GET','/api/clinic/stats');
    assert.equal(stats.body.data.bookings.completed,1);
    assert.equal(stats.body.data.revenue,180);
    assert.equal((await callClinic('GET','/api/clinic/bookings')).status,200);
    assert.equal((await callClinic('DELETE','/api/clinic/doctors/:id',{}, {id:doctorId})).status,200);
    assert.equal((await callClinic('POST','/api/clinic/slots',{doctorId,date,times:['17:00']})).status,409);
    const reserve=(u,key)=>route(u,'POST','/api/patient/reservations',{offerId:ids.offer,quantity:1,patientName:'Synthetic patient',clientRequestId:key});
    const [r1,r2]=await Promise.all([reserve(a,'a-reserve'),reserve(b,'b-reserve')]);
    assert.deepEqual([r1.status,r2.status].sort(),[201,409]);
    const winner=r1.status===201?a:b;const loser=winner===a?b:a;
    const reserved=r1.status===201?r1:r2;
    const reservationId=reserved.body.data.id;
    assert.equal((await db.query('SELECT quantity FROM afiati.pharmacy_offers WHERE id=$1',[ids.offer])).rows[0].quantity,0);
    const repeated=await reserve(winner,winner===a?'a-reserve':'b-reserve');
    assert.equal(repeated.status,200);assert.equal(repeated.body.data.id,reservationId);
    assert.equal((await route(loser,'GET','/api/patient/reservations/:id',{}, {id:reservationId})).status,404);
    const [rCancel1,rCancel2]=await Promise.all([route(winner,'POST','/api/patient/reservations/:id/cancel',{}, {id:reservationId}),route(winner,'POST','/api/patient/reservations/:id/cancel',{}, {id:reservationId})]);
    assert.deepEqual([rCancel1.status,rCancel2.status].sort(),[200,409]);
    assert.equal((await db.query('SELECT quantity FROM afiati.pharmacy_offers WHERE id=$1',[ids.offer])).rows[0].quantity,1);
    const expiring=await reserve(loser,'expiry-probe');assert.equal(expiring.status,201);
    await db.query("UPDATE afiati.reservations SET expires_at='2000-01-01T00:00:00.000Z' WHERE id=$1",[expiring.body.data.id]);
    const expired=await Promise.all([expireReservations(runtime,config),expireReservations(runtime,config)]);
    assert.equal(expired[0]+expired[1],1);
    assert.equal((await db.query('SELECT quantity FROM afiati.pharmacy_offers WHERE id=$1',[ids.offer])).rows[0].quantity,1);
    // Exercise all pharmacy routes and concurrent patient/provider decisions.
    const pharmacy = {id:ids.pharmacyUser,role:'pharmacy',phone:phone(4)};
    const otherPharmacy = {id:ids.otherPharmacyUser,role:'pharmacy',phone:phone(6)};
    const callPharmacy=(method,path,body={},params={})=>route(pharmacy,method,path,body,params);
    const quantity=async()=> (await db.query('SELECT quantity FROM afiati.pharmacy_offers WHERE id=$1',[ids.offer])).rows[0].quantity;
    const profileP=await callPharmacy('GET','/api/pharmacy/profile');
    assert.equal(profileP.body.data.id,ids.pharmacy);
    assert.equal(profileP.body.data.userId,pharmacy.id);
    assert.equal((await callPharmacy('PATCH','/api/pharmacy/profile',{name:'Updated pharmacy'})).body.data.name,'Updated pharmacy');
    await db.query("UPDATE afiati.pharmacies SET status='rejected' WHERE id=$1",[ids.pharmacy]);
    assert.equal((await callPharmacy('GET','/api/pharmacy/stats')).status,403);
    assert.equal((await callPharmacy('POST','/api/pharmacy/profile/resubmit')).body.status,'pending');
    await db.query("UPDATE afiati.pharmacies SET status='verified' WHERE id=$1",[ids.pharmacy]);
    const duplicateOffer=await callPharmacy('POST','/api/pharmacy/offers',{medicineId:ids.medicine,price:200,quantity:5});
    assert.equal(duplicateOffer.status,409);
    assert.equal((await route(otherPharmacy,'PATCH','/api/pharmacy/offers/:id',{quantity:999},{id:ids.offer})).status,404);
    const updateOffer=await callPharmacy('PATCH','/api/pharmacy/offers/:id',{price:125,quantity:4},{id:ids.offer});
    assert.equal(updateOffer.status,200);
    assert.equal(updateOffer.body.data.quantity,4);
    assert.equal(updateOffer.body.data.status,'in_stock');
    const listOffers=await callPharmacy('GET','/api/pharmacy/offers',{q:suffix});
    assert.equal(listOffers.body.data.length,1);
    assert.equal(listOffers.body.data[0].medicineId,ids.medicine);
    // A second pharmacy can offer the same medicine, but cannot modify our offer.
    const otherOffer=await route(otherPharmacy,'POST','/api/pharmacy/offers',{medicineId:ids.medicine,price:200,quantity:2});
    assert.equal(otherOffer.status,201);
    assert.equal(otherOffer.body.data.pharmacy_id,ids.otherPharmacy);
    assert.equal((await route(otherPharmacy,'DELETE','/api/pharmacy/offers/:id',{}, {id:otherOffer.body.data.id})).status,200);
    const order=await reserve(a,'pharmacy-flow');
    assert.equal(order.status,201);
    const orderId=order.body.data.id;
    assert.equal(await quantity(),3);
    assert.equal((await route(otherPharmacy,'POST','/api/pharmacy/reservations/:id/confirm',{}, {id:orderId})).status,404);
    const orders=await callPharmacy('GET','/api/pharmacy/reservations',{status:'pending'});
    assert.ok(orders.body.data.some(r=>r.id===orderId));
    assert.equal((await callPharmacy('GET','/api/pharmacy/reservations/:id',{}, {id:orderId})).body.data.id,orderId);
    assert.equal((await callPharmacy('POST','/api/pharmacy/reservations/:id/confirm',{}, {id:orderId})).body.data.status,'confirmed');
    assert.equal((await callPharmacy('POST','/api/pharmacy/reservations/:id/ready',{}, {id:orderId})).body.data.status,'ready');
    assert.equal((await callPharmacy('POST','/api/pharmacy/reservations/:id/complete',{}, {id:orderId})).body.data.status,'completed');
    assert.equal(await quantity(),3);
    const pharmacyStats=await callPharmacy('GET','/api/pharmacy/stats');
    assert.equal(pharmacyStats.body.data.reservations.completed,1);
    assert.equal(pharmacyStats.body.data.revenue,125);
    const rejectOrder=await reserve(b,'pharmacy-reject');
    assert.equal(rejectOrder.status,201);
    const [patientCancel,pharmacyReject]=await Promise.all([
      route(b,'POST','/api/patient/reservations/:id/cancel',{}, {id:rejectOrder.body.data.id}),
      callPharmacy('POST','/api/pharmacy/reservations/:id/reject',{reason:'Synthetic test'},{id:rejectOrder.body.data.id})
    ]);
    assert.deepEqual([patientCancel.status,pharmacyReject.status].sort(),[200,409]);
    assert.equal(await quantity(),3);
    const rejectAgain=await reserve(b,'pharmacy-reject-repeat');
    assert.equal(rejectAgain.status,201);
    const rejectedId=rejectAgain.body.data.id;
    assert.equal((await callPharmacy('POST','/api/pharmacy/reservations/:id/reject',{reason:'Synthetic test'},{id:rejectedId})).body.data.status,'rejected');
    assert.equal((await callPharmacy('POST','/api/pharmacy/reservations/:id/reject',{reason:'Synthetic test'},{id:rejectedId})).body.data.status,'rejected');
    assert.equal(await quantity(),3);
    // Updating price only cannot restore stock deducted by a simultaneous reservation.
    const [priceEdit,newReservation]=await Promise.all([
      callPharmacy('PATCH','/api/pharmacy/offers/:id',{price:150},{id:ids.offer}),
      reserve(a,'price-edit-race')
    ]);
    assert.equal(priceEdit.status,200);assert.equal(newReservation.status,201);
    assert.equal(await quantity(),2);
    assert.equal((await route(a,'POST','/api/patient/reservations/:id/cancel',{}, {id:newReservation.body.data.id})).status,200);
    assert.equal(await quantity(),3);
    assert.equal((await callPharmacy('DELETE','/api/pharmacy/offers/:id',{}, {id:ids.offer})).status,200);
    assert.equal(await quantity(),0);
    const admin={id:ids.admin,role:'admin',phone:phone(7)};
    const otherAdmin={id:ids.otherAdmin,role:'admin',phone:phone(8)};
    const callAdmin=(method,path,body={},params={})=>route(admin,method,path,body,params);
    assert.equal((await route(a,'GET','/api/admin/stats')).status,403);
    assert.equal((await callAdmin('GET','/api/admin/stats')).status,200);
    const providers=await callAdmin('GET','/api/admin/providers',{type:'clinic'});
    assert.ok(providers.body.data.some(r=>r.id===ids.clinic && r.providerType==='clinic'));
    assert.equal((await callAdmin('GET','/api/admin/providers',{type:'constructor'})).status,400);
    const providerPath='/api/admin/providers/:type/:id/';
    const otherClinicParams={type:'clinic',id:ids.otherClinic};
    await db.query("UPDATE afiati.clinics SET status='pending' WHERE id=$1",[ids.otherClinic]);
    const verified=await callAdmin('POST',providerPath+'verify',{},otherClinicParams);
    assert.equal(verified.body.data.status,'verified');
    assert.equal(verified.body.data.verified_by,admin.id);
    const notice=await db.query("SELECT type,title,data FROM afiati.notifications WHERE user_id=$1 AND type='provider_verified'",[ids.otherClinicUser]);
    assert.equal(notice.rowCount,1);
    assert.equal(JSON.parse(notice.rows[0].data).providerId,ids.otherClinic);
    assert.equal((await callAdmin('POST',providerPath+'verify',{},otherClinicParams)).status,200);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM afiati.notifications WHERE user_id=$1 AND type='provider_verified'",[ids.otherClinicUser])).rows[0].n,1);
    assert.equal((await callAdmin('POST',providerPath+'reject',{},otherClinicParams)).status,409);
    assert.equal((await callAdmin('POST',providerPath+'verify',{}, {type:'constructor',id:ids.clinic})).status,400);
    await db.query("UPDATE afiati.pharmacies SET status='pending' WHERE id=$1",[ids.otherPharmacy]);
    const rejectedProvider=await callAdmin('POST',providerPath+'reject',{reason:'Missing documents'},{type:'pharmacy',id:ids.otherPharmacy});
    assert.equal(rejectedProvider.body.data.status,'rejected');
    assert.equal(rejectedProvider.body.data.rejection_reason,'Missing documents');
    assert.equal((await callAdmin('POST',providerPath+'restore',{}, {type:'pharmacy',id:ids.otherPharmacy})).status,409);
    const users=await callAdmin('GET','/api/admin/users',{role:'patient'});
    assert.ok(users.body.data.some(r=>r.id===a.id && !Object.hasOwn(r,'password_hash')));
    const bookings=await callAdmin('GET','/api/admin/bookings',{clinicId:ids.clinic});
    assert.ok(bookings.body.data.some(r=>r.id===target));
    const reservations=await callAdmin('GET','/api/admin/reservations',{pharmacyId:ids.pharmacy});
    assert.ok(reservations.body.data.some(r=>r.id===orderId));
    const audits=await callAdmin('GET','/api/admin/audit',{action:'provider_verify_clinic'});
    assert.ok(audits.body.data.some(r=>r.actorUserId===admin.id && r.entityId===String(ids.otherClinic)));
    const barcode='BAR-'+suffix;
    const [med1,med2]=await Promise.all([
      callAdmin('POST','/api/admin/medicines',{name:'Admin test medicine',generic:'Test generic',barcode,image:'test-image'}),
      route(otherAdmin,'POST','/api/admin/medicines',{name:'Duplicate test',generic:'Test generic',barcode})
    ]);
    assert.deepEqual([med1.status,med2.status].sort(),[201,409]);
    ids.adminMedicine=(med1.status===201?med1:med2).body.data.id;
    assert.equal((await callAdmin('GET','/api/admin/medicines',{q:barcode})).body.total,1);
    assert.equal((await callAdmin('PATCH','/api/admin/medicines/:id',{active:false},{id:ids.adminMedicine})).body.data.active,0);
    assert.equal((await route(a,'GET','/api/public/medicines/:id',{}, {id:ids.adminMedicine})).status,404);
    assert.equal((await callAdmin('POST','/api/admin/users/:id/suspend',{}, {id:otherAdmin.id})).status,409);
    assert.equal((await callAdmin('POST','/api/admin/users/:id/reactivate',{}, {id:otherAdmin.id})).status,409);
    const session=await createSession(runtime,ids.clinicUser,{ttlMs:60000,ip:'127.0.0.1',userAgent:'test'});
    const request={headers:{authorization:'Bearer '+session.token}};
    assert.ok(await authenticate(runtime,request));
    assert.equal((await callAdmin('POST','/api/admin/users/:id/suspend',{reason:'Test suspend'},{id:ids.clinicUser})).status,200);
    assert.equal(await authenticate(runtime,request),null);
    assert.equal((await route(a,'GET','/api/public/doctors/:id',{}, {id:ids.doctor})).status,404);
    assert.equal((await callAdmin('POST','/api/admin/users/:id/reactivate',{}, {id:ids.clinicUser})).status,200);
    assert.equal(await authenticate(runtime,request),null);
    assert.equal((await route(a,'GET','/api/public/doctors/:id',{}, {id:ids.doctor})).status,200);
    const clinicParams={type:'clinic',id:ids.clinic};
    assert.equal((await callAdmin('POST',providerPath+'suspend',{},clinicParams)).body.data.status,'suspended');
    assert.equal((await route(a,'GET','/api/public/doctors/:id',{}, {id:ids.doctor})).status,404);
    assert.equal((await callAdmin('POST',providerPath+'restore',{},clinicParams)).body.data.status,'verified');
    assert.equal((await route(a,'GET','/api/public/doctors/:id',{}, {id:ids.doctor})).status,200);
    assert.equal((await callAdmin('POST','/api/admin/users/:id/suspend',{}, {id:ids.pharmacyUser})).status,200);
    assert.equal((await callAdmin('POST','/api/admin/users/:id/reactivate',{}, {id:ids.pharmacyUser})).status,200);


  } finally {
    try {
      await db.transaction(async tx=>{
        await tx.query('DELETE FROM afiati.bookings WHERE patient_user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.reservations WHERE patient_user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.audit_logs WHERE actor_user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        // Delete fixture providers before their verifying admin accounts.
        await tx.query('DELETE FROM afiati.clinics WHERE user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.pharmacies WHERE user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.users WHERE phone=ANY($1::text[])',[fixturePhones]);
        if(ids.medicine)await tx.query('DELETE FROM afiati.medicines WHERE id=$1',[ids.medicine]);
        if(ids.adminMedicine)await tx.query('DELETE FROM afiati.medicines WHERE id=$1',[ids.adminMedicine]);
      });
    } finally {await db.close();}
  }
});


test('PostgreSQL HTTP: real server, authorization and end-to-end clinic/pharmacy journeys', async () => {
  const pool = await createPostgresPool(testDatabaseOptions());
  const owner = postgresDatabase(pool);
  const suffix = randomUUID();
  const digits = String(BigInt('0x' + suffix.replaceAll('-', '')) % 100000000n).padStart(8, '0');
  const phone = n => '98' + n + digits;
  const fixturePhones = [1,2,3,4,5].map(phone);
  const password = 'SyntheticHttp#2026';
  let medicineId;
  let app;
  let base;
  async function api(path, {method='GET',token,body,expected=200}={}) {
    const response = await fetch(base + path, {
      method, signal: AbortSignal.timeout(10000),
      headers: {
        ...(token ? {authorization: 'Bearer ' + token} : {}),
        ...(body !== undefined ? {'content-type':'application/json'} : {}),
      },
      ...(body !== undefined ? {body:JSON.stringify(body)} : {}),
    });
    const result = await response.json();
    assert.equal(response.status, expected, method + ' ' + path + ' ' + JSON.stringify(result));
    assert.ok(response.headers.get('x-request-id'));
    assert.equal(response.headers.get('x-content-type-options'),'nosniff');
    return result;
  }
  const post=(path,token,body,expected=200)=>api(path,{method:'POST',token,body,expected});
  try {
    await applyPostgresMigrations(pool);
    const {hash,salt}=hashPassword(password);
    const now=new Date().toISOString();
    await owner.query("INSERT INTO afiati.users (phone,name,password_hash,password_salt,role,created_at,updated_at) VALUES ($1,'HTTP test admin',$2,$3,'admin',$4,$4)",[phone(1),hash,salt,now]);
    app=await createPostgresTestApp();
    await new Promise((resolve,reject)=>{
      app.server.once('error',reject);
      app.server.listen(0,'127.0.0.1',resolve);
    });
    base='http://127.0.0.1:'+app.server.address().port;
    assert.equal((await api('/api/health')).ok,true);
    assert.equal((await api('/api/health')).demoMode,false);
    assert.equal((await api('/api/public/meta')).demo,false);
    await api('/api/admin/stats',{expected:401});
    const admin=await post('/api/auth/login',null,{phone:phone(1),password});
    const patient=await post('/api/auth/register/patient',null,{phone:phone(2),password,name:'HTTP patient'},201);
    const second=await post('/api/auth/register/patient',null,{phone:phone(5),password,name:'Other HTTP patient'},201);
    await api('/api/admin/stats',{token:patient.token,expected:403});
    const provider=(n,role)=>post('/api/auth/register/provider',null,{
      role, name:'HTTP '+role+' manager', providerName:'HTTP '+role+' '+suffix,
      phone:phone(n),password,city:'HTTP Test City',area:'Test area',address:'Synthetic address',
      licenseNumber:role+'-'+suffix,
    },201);
    const clinic=await provider(3,'clinic');
    const pharmacy=await provider(4,'pharmacy');
    assert.equal(clinic.provider.status,'pending');
    assert.equal(pharmacy.provider.status,'pending');
    await api('/api/clinic/stats',{token:clinic.token,expected:403});
    await api('/api/pharmacy/stats',{token:pharmacy.token,expected:403});
    await post('/api/admin/providers/clinic/'+clinic.provider.id+'/verify',admin.token);
    await post('/api/admin/providers/pharmacy/'+pharmacy.provider.id+'/verify',admin.token);
    const doctor=(await post('/api/clinic/doctors',clinic.token,{
      name:'HTTP doctor '+suffix,specialty:'Test specialty',fee:2500,experience:2,
    },201)).data;
    const date=new Date(Date.now()+86400000).toISOString().slice(0,10);
    await post('/api/clinic/slots',clinic.token,{doctorId:doctor.id,date,times:['10:00','11:00']},201);
    const doctors=await api('/api/public/doctors?q='+encodeURIComponent(suffix));
    assert.ok(doctors.data.some(row=>row.id===doctor.id));
    const doctorDetail=(await api('/api/public/doctors/'+doctor.id)).data;
    const slot=doctorDetail.slots[0];
    assert.ok(slot);
    const booking=(await post('/api/patient/bookings',patient.token,{
      slotId:slot.id,patientName:'HTTP patient',phone:phone(2),clientRequestId:'http-book-'+suffix,
    },201)).data;
    await api('/api/patient/bookings/'+booking.id,{token:second.token,expected:404});
    await post('/api/clinic/bookings/'+booking.id+'/confirm',clinic.token);
    assert.equal((await api('/api/patient/bookings/'+booking.id,{token:patient.token})).data.status,'confirmed');
    await post('/api/clinic/bookings/'+booking.id+'/complete',clinic.token);
    const medicine=(await post('/api/admin/medicines',admin.token,{
      name:'HTTP medicine '+suffix,generic:'Synthetic generic',barcode:'HTTP-'+suffix,
    },201)).data;
    medicineId=medicine.id;
    const offer=(await post('/api/pharmacy/offers',pharmacy.token,{medicineId,price:1200,quantity:5},201)).data;
    const listing=await api('/api/public/medicines?q='+encodeURIComponent(suffix));
    assert.ok(listing.data.some(row=>row.id===medicineId));
    const reservation=(await post('/api/patient/reservations',patient.token,{
      offerId:offer.id,quantity:2,patientName:'HTTP patient',phone:phone(2),clientRequestId:'http-order-'+suffix,
    },201)).data;
    await api('/api/patient/reservations/'+reservation.id,{token:second.token,expected:404});
    await post('/api/pharmacy/reservations/'+reservation.id+'/confirm',pharmacy.token);
    await post('/api/pharmacy/reservations/'+reservation.id+'/ready',pharmacy.token);
    await post('/api/pharmacy/reservations/'+reservation.id+'/complete',pharmacy.token);
    assert.equal((await api('/api/patient/reservations/'+reservation.id,{token:patient.token})).data.status,'completed');
    const after=await api('/api/public/medicines/'+medicineId);
    assert.equal(after.data.offers.find(row=>row.id===offer.id).quantity,3);
    const notices=await api('/api/notifications',{token:patient.token});
    assert.ok(notices.data.some(row=>row.type==='booking_confirmed'));
    assert.ok(notices.data.some(row=>row.type==='reservation_completed'));
    assert.equal((await api('/api/admin/stats',{token:admin.token})).data.bookings.completed>=1,true);
    await post('/api/admin/users/'+patient.user.id+'/suspend',admin.token);
    await api('/api/auth/me',{token:patient.token,expected:401});
    await post('/api/admin/users/'+patient.user.id+'/reactivate',admin.token);
    await api('/api/auth/me',{token:patient.token,expected:401});
    const relogin=await post('/api/auth/login',null,{phone:phone(2),password});
    await post('/api/auth/logout',relogin.token);
    await api('/api/auth/me',{token:relogin.token,expected:401});
  } finally {
    try {
      if(app)await app.close();
      await owner.transaction(async tx=>{
        await tx.query('DELETE FROM afiati.bookings WHERE patient_user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.reservations WHERE patient_user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.audit_logs WHERE actor_user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.clinics WHERE user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.pharmacies WHERE user_id IN (SELECT id FROM afiati.users WHERE phone=ANY($1::text[]))',[fixturePhones]);
        await tx.query('DELETE FROM afiati.users WHERE phone=ANY($1::text[])',[fixturePhones]);
        if(medicineId) await tx.query('DELETE FROM afiati.medicines WHERE id=$1',[medicineId]);
      });
    } finally {await owner.close();}
  }
});

test('PostgreSQL staging runtime: separate restricted login and one-time administrator bootstrap', async () => {
  const ownerOptions=testDatabaseOptions();
  const pool=await createPostgresPool(ownerOptions);
  const owner=postgresDatabase(pool);
  const suffix=randomUUID().replaceAll('-','');
  const role='afiati_ci_'+suffix;
  // Random hex is safe for the deliberately isolated CREATE ROLE statement.
  const rolePassword=randomUUID().replaceAll('-','')+randomUUID().replaceAll('-','');
  const digits=String(BigInt('0x'+suffix)%100000000n).padStart(8,'0');
  const phone='977'+digits;
  const password='SyntheticAdmin#2026'+suffix;
  const url=new URL(ownerOptions.connectionString);
  url.username=role;
  url.password=rolePassword;
  const options=testDatabaseOptions({AFIATI_TEST_DATABASE_URL:url.toString()});
  let runtime, app, createdRole=false;
  try {
    await applyPostgresMigrations(pool);
    await assert.rejects(assertRuntimePrivileges(owner),/restricted login/);
    await owner.query(`CREATE ROLE ${role} LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${rolePassword}'`);
    createdRole=true;
    await owner.query(`GRANT afiati_app TO ${role}`);
    runtime=await openRuntimeDatabase(options);
    const current=await runtime.query('SELECT current_user AS login, session_user AS session_login');
    assert.equal(current.rows[0].login,role);
    assert.equal(current.rows[0].session_login,role);
    await assert.rejects(runtime.query('UPDATE afiati.schema_migrations SET name=name'), e=>e.code==='42501');
    await assert.rejects(runtime.query('DELETE FROM afiati.audit_logs'), e=>e.code==='42501');
    const [first,second]=await Promise.allSettled([
      bootstrapFirstAdmin(runtime,{phone,name:'CI Administrator',password}),
      bootstrapFirstAdmin(runtime,{phone,name:'CI Administrator',password}),
    ]);
    assert.equal([first,second].filter(r=>r.status==='fulfilled').length,1);
    assert.match([first,second].find(r=>r.status==='rejected').reason.message,/already exists/);
    const stored=await owner.query('SELECT password_hash,role FROM afiati.users WHERE phone=$1',[phone]);
    assert.equal(stored.rowCount,1);
    assert.equal(stored.rows[0].role,'admin');
    assert.notEqual(stored.rows[0].password_hash,password);
    await runtime.close();runtime=null;
    app=await createPostgresRuntimeApp({
      rootDir:'',webDir:'',env:'production',host:'127.0.0.1',port:0,timezone:'Asia/Aden',
      demoMode:false,seedDemo:false,autoSlotsDays:0,sessionTtlMs:60000,
      corsOrigins:[],rateLimitEnabled:true,trustProxy:false,logRequests:false,bodyLimitBytes:1000000,
    },options);
    await new Promise((resolve,reject)=>{
      app.server.once('error',reject);
      app.server.listen(0,'127.0.0.1',resolve);
    });
    const base='http://127.0.0.1:'+app.server.address().port;
    const health=await fetch(base+'/api/health',{signal:AbortSignal.timeout(10000)});
    assert.equal(health.status,200);
    assert.equal((await health.json()).demoMode,false);
    const login=await fetch(base+'/api/auth/login',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({phone,password}),signal:AbortSignal.timeout(10000),
    });
    assert.equal(login.status,200);
    const data=await login.json();
    assert.equal(data.user.role,'admin');
    const stats=await fetch(base+'/api/admin/stats',{
      headers:{authorization:'Bearer '+data.token},signal:AbortSignal.timeout(10000),
    });
    assert.equal(stats.status,200);
    assert.equal((await stats.json()).data.users.admins,1);
  } finally {
    try {
      if(app)await app.close();
      if(runtime)await runtime.close();
      await owner.transaction(async tx=>{
        await tx.query('DELETE FROM afiati.audit_logs WHERE actor_user_id IN (SELECT id FROM afiati.users WHERE phone=$1)',[phone]);
        await tx.query('DELETE FROM afiati.users WHERE phone=$1',[phone]);
      });
      if(createdRole)await owner.query(`DROP ROLE ${role}`);
    } finally {await owner.close();}
  }
});
