import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { atomicWorkflow, statement, isUniqueViolation } from '../src/query-compat.js';

test('SQLite atomic workflow does not yield and rolls back on failure', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE example (id INTEGER PRIMARY KEY, name TEXT)');
    const id = atomicWorkflow(db, function* (tx) {
      const row = yield statement(tx, 'INSERT INTO example(name) VALUES (?)').run('one');
      return Number(row.lastInsertRowid);
    });
    assert.equal(id, 1);
    assert.throws(() => atomicWorkflow(db, function* (tx) {
      yield statement(tx, 'INSERT INTO example(name) VALUES (?)').run('two');
      throw new Error('rollback');
    }), /rollback/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM example').get().n, 1);
  } finally { db.close(); }
});

test('PostgreSQL compatibility binds values and returns the inserted identity', async () => {
  const calls = [];
  const tx = { query: async (text, values) => { calls.push({text,values}); return {rowCount:1,rows:[{id:7}]}; } };
  const db = { transaction: fn => fn(tx) };
  const result = await atomicWorkflow(db, function* (t) {
    const row = yield statement(t, 'INSERT INTO users(name) VALUES (?)').run("x' OR 1=1 --");
    return row.lastInsertRowid;
  });
  assert.equal(result, 7);
  assert.deepEqual(calls, [{text:'INSERT INTO users(name) VALUES ($1) RETURNING id', values:["x' OR 1=1 --"]}]);
  assert.equal(isUniqueViolation({code:'23505',constraint:'users_phone_key'},'phone'),true);
  assert.equal(isUniqueViolation({code:'23505',constraint:'users_phone_key'},'license_number'),false);
  assert.throws(() => statement(tx,'DELETE FROM users; SELECT 1'));
});
