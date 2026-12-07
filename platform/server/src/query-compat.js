// Temporary compatibility layer during the incremental PostgreSQL migration.
// SQLite callers that are not migrated yet keep their synchronous behavior.
// Only trusted, backend-defined statements belong here; values are bound.
import { withTransaction } from './db.js';

export function mapResult(value, transform) {
  return value && typeof value.then === 'function' ? value.then(transform) : transform(value);
}

export function statement(db, sql) {
  if (typeof db.prepare === 'function') return db.prepare(sql);
  if (typeof db.query !== 'function') throw new TypeError('Missing database');
  if (!/^\s*(SELECT|INSERT|UPDATE|DELETE)\b/i.test(sql) || /;|--|\/\*/.test(sql)) {
    throw new Error('Expected a single audited DML statement');
  }
  let count = 0;
  const translated = sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|\?/g, token =>
    token === '?' ? '$' + (++count) : token);
  function query(text, values) {
    if (values.length !== count) throw new Error('SQL parameter count mismatch');
    return db.query(text, values);
  }
  return Object.freeze({
    all: async (...values) => (await query(translated, values)).rows,
    get: async (...values) => (await query(translated, values)).rows[0],
    run: async (...values) => {
      const insert = /^\s*INSERT\b/i.test(translated);
      const text = insert ? translated + ' RETURNING id' : translated;
      const result = await query(text, values);
      return { changes: result.rowCount, lastInsertRowid: insert ? result.rows[0]?.id : undefined };
    },
  });
}

// A small transaction workflow runner: SQLite transactions must never yield to
// the event loop. PostgreSQL runs the same workflow on one asynchronous client.
// Workflows yield database operations only, and return a value before sending HTTP.
function runSync(iterator) {
  let step = iterator.next();
  while (!step.done) {
    if (step.value && typeof step.value.then === 'function') throw new Error('Unexpected async operation in SQLite transaction');
    step = iterator.next(step.value);
  }
  return step.value;
}

async function runAsync(iterator) {
  let step = iterator.next();
  while (!step.done) {
    let value;
    try { value = await step.value; }
    catch (error) { step = iterator.throw(error); continue; }
    step = iterator.next(value);
  }
  return step.value;
}

export function atomicWorkflow(db, workflow) {
  if (typeof db.prepare === 'function') return withTransaction(db, () => runSync(workflow(db)));
  if (typeof db.transaction !== 'function') throw new TypeError('A transaction-capable PostgreSQL database is required');
  return db.transaction(tx => runAsync(workflow(tx)));
}

export function isUniqueViolation(error, column) {
  if (error?.code === '23505') {
    // PostgreSQL reports the actual constraint; do not disclose it to clients.
    return typeof error.constraint === 'string' && error.constraint.endsWith('_' + column + '_key');
  }
  return typeof error?.message === 'string' && error.message.includes('UNIQUE constraint failed:') &&
    error.message.includes('.' + column);
}
