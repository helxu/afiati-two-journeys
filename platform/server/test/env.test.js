import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnvFile } from '../src/env.js';

test('محمل .env — قراءة القيم وعدم استبدال البيئة الحالية', () => {
  const file = path.join(os.tmpdir(), `afiati-env-${Date.now()}-${Math.random().toString(16).slice(2)}.env`);
  const prefix = `AFIATI_TEST_${Date.now()}`;
  const plain = `${prefix}_PLAIN`;
  const quoted = `${prefix}_QUOTED`;
  const existing = `${prefix}_EXISTING`;

  fs.writeFileSync(file, [
    '# تعليق',
    `${plain}=hello`,
    `export ${quoted}="value with spaces"`,
    `${existing}=from-file`,
    'INVALID LINE',
  ].join('\n'), 'utf8');

  const previousExisting = process.env[existing];
  process.env[existing] = 'from-environment';

  try {
    assert.equal(loadEnvFile(file), true);
    assert.equal(process.env[plain], 'hello');
    assert.equal(process.env[quoted], 'value with spaces');
    assert.equal(process.env[existing], 'from-environment');
  } finally {
    delete process.env[plain];
    delete process.env[quoted];
    if (previousExisting === undefined) delete process.env[existing];
    else process.env[existing] = previousExisting;
    fs.rmSync(file, { force: true });
  }
});

test('محمل .env — ملف غير موجود لا يرمي خطأ', () => {
  assert.equal(loadEnvFile(path.join(os.tmpdir(), 'afiati-env-does-not-exist.env')), false);
});
