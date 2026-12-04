import fs from 'node:fs';
import path from 'node:path';
import { config } from '../server/src/config.js';
import { openDatabase, closeDatabase } from '../server/src/db.js';

if (config.dbPath === ':memory:') {
  console.error('DB_PATH=:memory: لا يوجد ملف للنسخ الاحتياطي.');
  process.exit(1);
}
if (!fs.existsSync(config.dbPath)) {
  console.error(`قاعدة البيانات غير موجودة: ${config.dbPath}`);
  process.exit(1);
}

const db = openDatabase({ dbPath: config.dbPath, schemaPath: config.schemaPath });
try {
  db.exec('PRAGMA wal_checkpoint(FULL);');
} finally {
  closeDatabase(db);
}

const backupDir = path.join(path.dirname(config.dbPath), 'backups');
fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = path.join(backupDir, `afiati-${stamp}.sqlite`);
fs.copyFileSync(config.dbPath, target);

console.log(JSON.stringify({
  ok: true,
  source: config.dbPath,
  target,
  bytes: fs.statSync(target).size,
}, null, 2));
