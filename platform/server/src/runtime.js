import { openPostgres, parseDatabaseUrl } from './postgres.js';
import { hashPassword, audit } from './security.js';
import { normalizePhone, cleanText, passwordProblem, nowIso } from './util.js';

// Production remains blocked. Staging requires explicit opt-in, no demo data,
// verified TLS and a dedicated non-owner login. No SQLite fallback.
export function stagingRuntimeOptions(env = process.env) {
  if (env.APP_ENV !== 'staging' || env.NODE_ENV !== 'production' ||
      env.AFIATI_ENABLE_POSTGRES_STAGING !== 'true' ||
      env.DEMO_MODE !== 'false' || env.SEED_DEMO !== 'false' ||
      env.AUTO_SLOTS_DAYS !== '0' || env.RATE_LIMIT_ENABLED !== 'true' ||
      env.AFIATI_TEST_DATABASE_URL || env.AFIATI_TEST === 'true') {
    throw new Error('Deployment blocked: explicit staging configuration is required');
  }
  const connectionString = env.DATABASE_URL;
  parseDatabaseUrl(connectionString);
  return { connectionString, ca: env.DATABASE_CA_CERT, max: 5 };
}

export async function assertRuntimePrivileges(db) {
  if (!await db.ready()) throw new Error('PostgreSQL migration ledger is not ready');
  const result = await db.query(`
    SELECT current_user::text AS login, session_user::text AS session_login,
      pg_has_role(current_user, 'afiati_app', 'USAGE') AS member,
      EXISTS (SELECT 1 FROM pg_roles r
        WHERE pg_has_role(current_user, r.oid, 'MEMBER')
          AND (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
            OR r.rolname IN ('pg_read_all_data','pg_write_all_data','pg_read_server_files',
              'pg_write_server_files','pg_execute_server_program','pg_signal_backend'))) AS elevated,
      has_schema_privilege(current_user,'afiati','CREATE') AS schema_create,
      EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='afiati' AND pg_has_role(current_user,c.relowner,'MEMBER')) AS owns_objects,
      has_table_privilege(current_user,'afiati.audit_logs','UPDATE,DELETE,TRUNCATE') AS audit_change,
      has_table_privilege(current_user,'afiati.schema_migrations','INSERT,UPDATE,DELETE,TRUNCATE') AS ledger_change
  `);
  const row = result.rows[0];
  if (!row || !row.member || row.login !== row.session_login || row.login === 'afiati_app' ||
      row.elevated || row.schema_create || row.owns_objects || row.audit_change || row.ledger_change) {
    throw new Error('PostgreSQL runtime must use a dedicated restricted login, not the migration owner');
  }
}

export async function openRuntimeDatabase(options) {
  const db = await openPostgres(options);
  try {
    await assertRuntimePrivileges(db);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

// Offline operator action. Never exposed as a public registration endpoint.
// The advisory lock prevents two simultaneous first-admin commands.
export async function bootstrapFirstAdmin(db, { phone, name, password }) {
  const normalizedPhone = normalizePhone(phone);
  const normalizedName = cleanText(name, 80);
  if (!/^\d{7,15}$/.test(normalizedPhone) || normalizedName.length < 2 ||
      typeof password !== 'string' || password.length < 16 || passwordProblem(password)) {
    throw new Error('Invalid first-admin fields: use a valid phone, name and a strong password of 16 to 128 characters');
  }
  const { hash, salt } = hashPassword(password);
  return db.transaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(617246, 1)');
    const existing = await tx.query("SELECT id FROM users WHERE role='admin' LIMIT 1");
    if (existing.rowCount) throw new Error('An administrator already exists; first-admin bootstrap is disabled');
    const conflict = await tx.query('SELECT id FROM users WHERE phone=$1', [normalizedPhone]);
    if (conflict.rowCount) throw new Error('The requested first-admin phone is already in use');
    const at = nowIso();
    const inserted = await tx.query(
      "INSERT INTO users(phone,name,password_hash,password_salt,role,status,created_at,updated_at) VALUES($1,$2,$3,$4,'admin','active',$5,$5) RETURNING id",
      [normalizedPhone,normalizedName,hash,salt,at]);
    const id = inserted.rows[0].id;
    await audit(tx,{user:{id,role:'admin'}},'first_admin_bootstrap','user',id,{});
    return {id,role:'admin'};
  });
}
