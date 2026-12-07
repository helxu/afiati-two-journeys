import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase({ dbPath, schemaPath }) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }

  const schema = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schema);

  // ترحيل بسيط للقواعد الحالية حتى تُضيف حقول الصور الجديدة بدون إعادة إنشاء قاعدة البيانات.
  const addMissingColumn = (table, column, definition) => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    const exists = columns.some((entry) => entry.name === column);
    if (!exists) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };
  addMissingColumn('doctors', 'image', "TEXT NOT NULL DEFAULT ''");
  addMissingColumn('medicines', 'image', "TEXT NOT NULL DEFAULT ''");

  return db;
}

export function withTransaction(db, callback) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = callback();
    db.exec('COMMIT;');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // تجاهل خطأ التراجع؛ الخطأ الأصلي هو المهم.
    }
    throw error;
  }
}

export function closeDatabase(db) {
  try {
    db.close();
  } catch {
    // تجاهل الإغلاق المكرر.
  }
}
