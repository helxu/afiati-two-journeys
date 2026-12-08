// One-time staging operator command; never run this in the server startup.
import '../server/src/config.js';
import { openRuntimeDatabase, stagingRuntimeOptions, bootstrapFirstAdmin } from '../server/src/runtime.js';

let db;
try {
  const options = stagingRuntimeOptions();
  if (process.env.AFIATI_CONFIRM_FIRST_ADMIN !== 'CREATE_FIRST_ADMIN') {
    throw new Error('Explicit first-admin confirmation required');
  }
  const password = process.env.AFIATI_ADMIN_PASSWORD;
  delete process.env.AFIATI_ADMIN_PASSWORD;
  db = await openRuntimeDatabase(options);
  const admin = await bootstrapFirstAdmin(db, {
    phone: process.env.AFIATI_ADMIN_PHONE,
    name: process.env.AFIATI_ADMIN_NAME,
    password,
  });
  console.log(JSON.stringify({ok:true,adminId:admin.id,role:admin.role}));
} catch {
  console.error('[afiati] First-admin bootstrap failed or refused; verify staging settings, credentials and existing admin status privately.');
  process.exitCode = 1;
} finally {
  if (db) await db.close();
}
