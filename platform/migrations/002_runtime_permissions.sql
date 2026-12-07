-- Afiati PostgreSQL migration 002. No built-in Supabase roles are modified.
-- The migration owner is separate from the runtime login.
-- Afiati's backend must still enforce patient/provider/admin authorization.
BEGIN;
SET LOCAL search_path = afiati, pg_catalog;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM afiati.schema_migrations WHERE version = 1) THEN
    RAISE EXCEPTION 'Migration 001 is required';
  END IF;
END
$$;
CREATE ROLE afiati_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE ALL ON SCHEMA afiati FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA afiati FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA afiati FROM PUBLIC;
GRANT USAGE ON SCHEMA afiati TO afiati_app;
GRANT SELECT, INSERT, UPDATE ON
  afiati.users,
  afiati.sessions,
  afiati.clinics,
  afiati.doctors,
  afiati.doctor_slots,
  afiati.bookings,
  afiati.medicines,
  afiati.pharmacies,
  afiati.pharmacy_offers,
  afiati.reservations,
  afiati.notifications
TO afiati_app;
GRANT DELETE ON afiati.doctor_slots TO afiati_app;
GRANT SELECT, INSERT ON afiati.audit_logs TO afiati_app;
GRANT SELECT ON afiati.schema_migrations TO afiati_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA afiati TO afiati_app;
INSERT INTO afiati.schema_migrations (version, name) VALUES (2, 'runtime_permissions');
COMMIT;
