# PostgreSQL migration: phases 1–2 (engineering recovery and connection foundation)

**Not deployable yet.** This commit restores the last working SQLite API, routing, auth, tests and all Flutter fixes from `52b6514`, preserving the draft in Git history. The prior Knex migration was empty and the app entry point was a stub. No live database was changed.

## Files, in order

1. `migrations/001_initial_schema.sql`: all 12 domain tables, original columns, checks, foreign keys, indexes and idempotency indexes, in a private `afiati` schema. Adds a migration ledger. Preserves integer IDs and existing textual API dates/public IDs. Each migration runs in a transaction.
2. `migrations/002_runtime_permissions.sql`: creates a dedicated NOLOGIN group role `afiati_app`, grants narrowly scoped DML and sequence access, and records version 2. The role is not the owner. No public Data API access or Supabase role changes.
3. `scripts/verify-postgres.sql`: read-only schema and permission checks.

## Test on an isolated PostgreSQL instance only

Do not run these scripts against a live Supabase project yet. If psql and a disposable PostgreSQL database are available, run from `platform/` as its migration owner (set TEST_DATABASE_URL privately, with certificate verification for any remote connection):

```sh
psql "$TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f migrations/001_initial_schema.sql
psql "$TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f migrations/002_runtime_permissions.sql
psql "$TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f scripts/verify-postgres.sql
npm run check
npm test
```

The SQL creates 12 business tables plus the migration ledger, not any real or demo patients. If a schema or role already exists, stop and inspect; do not drop anything. These scripts are deliberately one-time, fail-closed migrations, not destructive reset commands. Local unit/API tests still use SQLite. The schema compatibility test does NOT substitute for running PostgreSQL.

## Supabase staging, after PostgreSQL integration tests pass

Use the migration owner in SQL Editor for 001, then 002, then the read-only verify script. Do not expose the `afiati` schema in the Data API. Do not grant application privileges to anon/authenticated roles or use Supabase's postgres owner as the runtime login. A separate login role must be provisioned privately and granted membership in `afiati_app`. The future pg pool must target `afiati` explicitly, validate TLS with a trusted CA, and use the least-privilege connection URL from environment secrets. End-user authorization remains in the backend; RLS policies are not implemented here and must not be represented as complete.

## Remaining release gates

- Implement asynchronous pg connection/transactions and convert all original route, auth, domain, seed and startup queries. Preserve response contracts and explicitly lock slot/offer rows during mutations; test duplicate requests and concurrent booking/inventory.
- Add a secure admin bootstrap and account recovery, verify provider and tenant authorization, no demo fallback in connected Flutter, secure session storage, and private document/image storage.
- Run complete API tests against disposable PostgreSQL, Flutter analysis/tests, and security/concurrency verification before any deployment.
- Configure Railway only after those checks: `/platform`, `npm start`, `/api/health`, port 9000, least-privilege DATABASE_URL and TLS configuration. Do not commit secrets. The interim server explicitly refuses staging/Railway startup to prevent accidental SQLite deployment.

No PostgreSQL or Supabase instance was contacted while creating this commit.

## Phase 2: PostgreSQL driver and isolated integration tests

`server/src/postgres.js` adds verified TLS for remote connections, a bounded pg pool, explicit connection and transaction scope, migration ledger checking and an advisory lock for migration ownership. PostgreSQL credentials are not read by the existing SQLite API. Plaintext is allowed only for explicitly selected loopback development tests. Use a plain connection URI with no URI query parameters; set the CA separately. Do not log database parameters.

Install the pinned dependency with `npm ci` under Node 24. The default suite remains SQLite plus driver unit checks. The PostgreSQL integration suite is intentionally separate and requires a running **disposable local PostgreSQL database** and its test owner (with role creation permission).

```sh
npm ci
npm run check
npm test
# Set AFIATI_TEST_DATABASE_URL privately to a local disposable afiati_test database.
npm run migrate:postgres:test
npm run test:postgres
```

Both test entry points refuse remote database hosts and names not beginning with `afiati_test` as a safety guard. The test role requires privileges to create the isolated schema and group role, and to SET ROLE for permission checks. Do not reuse a production instance. Integration tests cover the real DDL, repeat migration handling, role grants, rollback, check constraints and an atomic conditional inventory update. These do not prove full API migration, which is still pending. No Supabase credentials or data are needed.

## Phase 3A: migrate the five public catalog routes

The public metadata, doctors list/detail and medicines list/detail handlers now await shared, parameterized catalog queries. They use the same original SQLite statements and the actual pg query interface, with explicitly quoted camelCase result aliases for PostgreSQL. The existing clinic booking detail awaits the shared slot reader. Production/Railway startup remains blocked; the remainder of the API still uses SQLite.

The PostgreSQL CI job calls all five catalog handlers against real PostgreSQL inside a test transaction using the restricted runtime group role. It checks public visibility of verified/active providers, slots, stock offers, IDs, image fields and price/response compatibility. All test fixtures are synthetic and rolled back. This is handler-level PostgreSQL coverage, not full HTTP or authentication integration yet.

## Phase 3B: account and session workflow migration

The six authentication handlers, four notification handlers, session helpers and current-account payload now support the PostgreSQL query interface. A temporary workflow adapter keeps existing SQLite transactions synchronous and PostgreSQL transactions on a single client. Patient and provider registration are atomic; duplicate phone and license conflicts are handled without leaking SQL errors. Login and password change serialize account updates using PostgreSQL row locks. Existing password hashes, salts, bearer session format and API field names are preserved. Audit events no longer duplicate phone numbers in the authentication detail payload. The test suite exercises actual handlers using the restricted group role against an isolated PostgreSQL database, including concurrent registrations, pending provider state, token hashes, password changes, logout, suspension and cross-account notification isolation.

This is still not full HTTP-on-PostgreSQL integration. Admin/provider management, booking/inventory routes, recovery by verified delivery channel, production session storage, and secure admin provisioning remain release gates. Do not deploy yet.

## Phase 3C: patient booking and reservation workflows

All ten patient handlers now use the shared SQLite/PostgreSQL compatibility layer, including patient profile, booking list/detail/create/cancel and reservation list/detail/create/cancel. Patient-row locks serialize same-account idempotent requests; PostgreSQL locks the slot and its doctor/clinic or the offer and its pharmacy/medicine inside the transaction. Status transitions lock the existing booking/reservation. Daily public-ID allocation is serialized with a transaction advisory lock, preserving the original reference format. Stock restoration is an atomic increment, and reservation expiry uses a transactional batch with row locks. Private clinic notes are omitted from patient responses. The PostgreSQL integration test runs the actual handlers with the restricted group role and synthetic accounts, testing concurrent bookings, duplicate requests, cross-account access, stock races, cancellations and expiry. No production database is contacted. Provider/admin writes still need compatible locks and full API integration; startup remains blocked.

## Phase 3D: clinic dashboard migration

All 19 clinic routes now use the shared query adapter, including profiles, resubmission, stats, doctor CRUD, slot management and booking decisions. Mutations run within a single transaction with account/provider locks and lock booking rows before transitions. Slot insertion uses a targeted unique-conflict clause; deletion preserves booking history; disabled doctors cannot receive new slots. The tests run each clinic handler against a restricted PostgreSQL role, cover tenant isolation, slot duplicates, concurrent cancellation/rejection, notes, stats and the full booking lifecycle. This is still handler-level integration. Pharmacy/admin routes and production startup remain pending.

Account and provider locks use PostgreSQL NO KEY UPDATE when only non-key fields or session state change. This permits foreign-key key-share checks for notifications and audit records. Booking writes acquire clinic, doctor and slot locks in parent-first order to reduce deadlock risk. The cross-role cancellation/rejection test remains the release check.

## Phase 3E: pharmacy dashboard migration

All 14 pharmacy handlers now use the shared query interface. Profile, stats, offer management and reservation actions retain the existing API contract. Account/provider checks, inventory edits, status changes, stock restoration, notification and audit writes are transactional. Patient reservation creation locks the parent pharmacy, medicine and offer in that order, consistent with provider writes. The real PostgreSQL handler suite covers the entire pharmacy order lifecycle, provider isolation, duplicate offers, repeated rejection, simultaneous patient cancellation/provider rejection, and price-only edits racing with stock deductions. Revenue calculation casts the integer product to a wider type to prevent intermediate overflow.

Known business-model limitations retained intentionally: reservation revenue still uses the current offer price (historical price snapshots need a separately reviewed migration), and disabling an offer means setting available stock to zero rather than a separate permanent-disabled flag. The original schema and API behavior are preserved. Admin routes and production startup remain pending. No Supabase production database is contacted.

## Phase 3F: admin dashboard migration

All 15 administrative handlers use the shared parameterized query adapter. Administrative writes recheck the actor, lock the target account/provider or medicine, and commit the change, notification and audit event together. Provider type is an explicit own-property whitelist. Verification notifications use the correct event type. Duplicate medicine barcodes return the existing conflict response, including concurrent requests. The public catalog and patient creation routes check the linked provider account status, with account-first locks on the write path. The PostgreSQL suite exercises the administrative handlers using the restricted role. Full HTTP-on-PostgreSQL integration and production startup remain separate release gates. Historical price snapshots and a separate offer-disable flag remain pending.

## Phase 4A: isolated HTTP server integration

The administrative integration test cleanup explicitly removes synthetic providers before the verifying admin users, preserving the original foreign-key constraints. The production server entry point is still blocked for staging/remote databases. A test-only application factory now opens only a loopback database named afiati_test (or an allowed test suffix), verifies the migration ledger, and runs queries and transactions using SET LOCAL ROLE afiati_app. The existing SQLite app and this PostgreSQL test app share the HTTP routing implementation. Health checks probe the database, expiration jobs await their asynchronous work without overlapping, and shutdown drains the job and closes the connection pool. The HTTP suite starts a real server on an ephemeral loopback port, uses synthetic users, exercises login and authorization, clinic/pharmacy approval, doctor/slot creation, patient booking and medicine reservation workflows, notifications, account suspension, logout, and data isolation. This is not yet a production deployment; no Supabase or Railway configuration is changed. Production runtime credentials, first-admin provisioning, deployment guards and release validation are subsequent work.

## Phase 4B: restricted staging runtime and first-admin bootstrap

The server has an explicit staging-only PostgreSQL path; production is still blocked, and a deployment request never falls back to SQLite. Staging requires APP_ENV=staging, NODE_ENV=production, AFIATI_ENABLE_POSTGRES_STAGING=true, DEMO_MODE=false, SEED_DEMO=false, AUTO_SLOTS_DAYS=0, RATE_LIMIT_ENABLED=true, and DATABASE_URL for a dedicated LOGIN role inheriting afiati_app. Remote TLS remains verified. The runtime checks the migration ledger and rejects owner/elevated logins or unexpected audit, schema and migration privileges. A first administrator must exist before the staging runtime starts.

The operator-only npm run bootstrap:admin command requires explicit AFIATI_CONFIRM_FIRST_ADMIN=CREATE_FIRST_ADMIN and private AFIATI_ADMIN_PHONE, AFIATI_ADMIN_NAME and AFIATI_ADMIN_PASSWORD settings. It never prints the password, never promotes an existing account and refuses a second administrator bootstrap. The password must be 16–128 characters and meet existing password validation. Supply it only in a temporary private operator environment, never commit it, and remove temporary secrets immediately. Do not use the Supabase migration-owner URL as DATABASE_URL.

The integration suite creates a disposable dedicated LOGIN role inheriting afiati_app, rejects the migration owner, tests the one-time administrator race, checks protected tables, and starts a real HTTP server with the separate login. CI-only plaintext remains limited to loopback test databases. No remote database has been provisioned or deployed by this change; enabling staging and preparing the separate runtime login require a subsequent reviewed operation. Public production use, historical price snapshots, separate disabled offers, RLS/API exposure review, secure recovery, storage and Flutter release testing remain pending. In-memory rate limiting currently supports a single staging instance only.
