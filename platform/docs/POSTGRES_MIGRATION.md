# PostgreSQL migration: phase 1 (engineering recovery)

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
