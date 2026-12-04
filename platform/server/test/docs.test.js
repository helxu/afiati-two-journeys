import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const specPath = fileURLToPath(new URL('../../openapi.yaml', import.meta.url));
const spec = fs.readFileSync(specPath, 'utf8');
const lines = spec.split('\n');

function operationExists(method, path) {
  const openApiPath = path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
  const start = lines.indexOf(`  ${openApiPath}:`);
  if (start === -1) return false;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (lines[index].startsWith('components:')) return false;
    if (lines[index].trim().startsWith(`${method.toLowerCase()}:`)) return true;
  }
  return false;
}

test('التوثيق — كل مسار في الخادم موصوف في OpenAPI', async () => {
  const files = ['auth', 'public', 'patient', 'clinic', 'pharmacy', 'admin', 'notifications'];
  const routes = [];
  for (const file of files) {
    const module = await import(`../../server/src/routes/${file}.js`);
    const exportName = Object.keys(module)[0];
    for (const route of module[exportName]) {
      routes.push({ method: route.method, path: route.path });
    }
  }

  const missing = routes
    .filter((route) => !operationExists(route.method, route.path))
    .map((route) => `${route.method.toUpperCase()} ${route.path}`);

  assert.deepEqual(missing, [], `مسارات غير موثقة: ${missing.join(', ')}`);
  assert.ok(operationExists('GET', '/api/health'), 'مسار الصحة غير موثق');
});

test('التوثيق — ملفات التوثيق الأساسية موجودة', () => {
  const docs = ['README.md', 'docs/API.md', 'docs/ARCHITECTURE.md', 'docs/SECURITY.md', 'docs/DEPLOYMENT.md', 'docs/FLUTTER_INTEGRATION.md'];
  for (const doc of docs) {
    const file = fileURLToPath(new URL(`../../${doc}`, import.meta.url));
    assert.ok(fs.existsSync(file), `ملف التوثيق مفقود: ${doc}`);
    assert.ok(fs.statSync(file).size > 500, `ملف التوثيق قصير بشكل غير متوقع: ${doc}`);
  }
  assert.match(spec, /^openapi: 3\.1\.0/m);
});
