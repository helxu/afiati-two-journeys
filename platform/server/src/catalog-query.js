// Read-only adapter for audited, backend-defined catalog SQL.
// User-provided values must be passed as separate bind parameters.
export function catalogStatement(db, sql) {
  if (typeof db.prepare === 'function') return db.prepare(sql);
  if (typeof db.query !== 'function') throw new TypeError('Missing catalog database');
  if (!/^\s*SELECT\b/i.test(sql) || /;|--|\/\*/.test(sql)) {
    throw new Error('Catalog adapter accepts only a single audited SELECT');
  }
  let count = 0;
  const translated = sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|\?/g, token =>
    token === '?' ? '$' + (++count) : token);
  async function rows(...values) {
    if (values.length !== count) throw new Error('Catalog parameter count mismatch');
    return (await db.query(translated, values)).rows;
  }
  return Object.freeze({
    all: rows,
    get: async (...values) => (await rows(...values))[0],
  });
}
