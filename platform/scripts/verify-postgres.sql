-- Read-only verification; run as the migration owner after 001 and 002.
-- The role check requires a role with access to pg_roles (normally public).
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users', 'sessions', 'clinics', 'doctors', 'doctor_slots', 'bookings', 'medicines', 'pharmacies', 'pharmacy_offers', 'reservations', 'notifications', 'audit_logs']
  LOOP
    IF to_regclass('afiati.' || t) IS NULL THEN
      RAISE EXCEPTION 'Missing table %', t;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM afiati.schema_migrations WHERE version IN (1,2)) <> 2 THEN
    RAISE EXCEPTION 'Missing migration version';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'afiati_app'
      AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreaterole
      AND NOT rolcreatedb AND NOT rolreplication AND NOT rolbypassrls) THEN
    RAISE EXCEPTION 'Runtime group role is missing or overprivileged';
  END IF;
  IF has_schema_privilege('afiati_app', 'afiati', 'CREATE')
    OR has_table_privilege('afiati_app', 'afiati.audit_logs', 'UPDATE')
    OR has_table_privilege('afiati_app', 'afiati.audit_logs', 'DELETE')
    OR has_table_privilege('afiati_app', 'afiati.schema_migrations', 'INSERT') THEN
    RAISE EXCEPTION 'Runtime role has unexpected privileges';
  END IF;
END
$$;
SELECT version, name, applied_at FROM afiati.schema_migrations ORDER BY version;
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'afiati' AND table_type = 'BASE TABLE' ORDER BY table_name;
