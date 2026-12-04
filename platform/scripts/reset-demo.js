import fs from 'node:fs';
import { config } from '../server/src/config.js';
import { openDatabase, closeDatabase } from '../server/src/db.js';
import { DEMO_ACCOUNTS, seedDemo } from '../server/src/seed.js';

if (config.dbPath === ':memory:') {
  console.error('DB_PATH=:memory: لا يمكن إعادة تعيينه من هذا السكربت.');
  process.exit(1);
}

for (const suffix of ['', '-shm', '-wal']) {
  const file = `${config.dbPath}${suffix}`;
  if (fs.existsSync(file)) fs.rmSync(file);
}

const db = openDatabase({ dbPath: config.dbPath, schemaPath: config.schemaPath });
const result = seedDemo(db, config);
closeDatabase(db);

console.log(JSON.stringify({
  reset: true,
  dbPath: config.dbPath,
  seeded: result.seeded,
}, null, 2));

console.log('\nحسابات العرض التجريبية:');
for (const [key, account] of Object.entries(DEMO_ACCOUNTS)) {
  console.log(`- ${key}: ${account.phone} / ${account.password} (${account.role})`);
}
console.log('\nغيّر كلمات المرور قبل أي استخدام حقيقي. هذه بيانات عرض فقط.');
