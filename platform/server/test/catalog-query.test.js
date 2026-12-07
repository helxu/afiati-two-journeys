import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogStatement } from '../src/catalog-query.js';

test('catalog adapter binds values without interpolating them and preserves quoted aliases', async () => {
  const calls = [];
  const db = { query: async (sql, values) => { calls.push({ sql, values }); return { rows: [{ clinicId: 9 }] }; } };
  const statement = catalogStatement(db, 'SELECT id AS "clinicId" FROM clinics WHERE name=? AND city=?');
  const unsafe = "x' OR 1=1 --";
  assert.deepEqual(await statement.all(unsafe, 'Aden'), [{ clinicId: 9 }]);
  assert.deepEqual(calls[0], { sql: 'SELECT id AS "clinicId" FROM clinics WHERE name=$1 AND city=$2', values: [unsafe, 'Aden'] });
  await assert.rejects(statement.get('missing'), /parameter count/);
  assert.equal(calls.length, 1);
  assert.throws(() => catalogStatement(db, 'DELETE FROM clinics'));
  assert.throws(() => catalogStatement(db, 'SELECT id FROM clinics; DELETE FROM clinics'));
});

test('catalog adapter keeps question marks inside quoted literals intact', async () => {
  const db = { query: async (sql, values) => {
    assert.equal(sql, "SELECT '?' AS literal FROM clinics WHERE id=$1");
    assert.deepEqual(values, [1]);
    return { rows: [] };
  } };
  assert.equal(await catalogStatement(db, "SELECT '?' AS literal FROM clinics WHERE id=?").get(1), undefined);
});
