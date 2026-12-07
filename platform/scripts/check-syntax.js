import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const targets = ['server/src', 'server/test', 'server/integration', 'web', 'scripts'];

function collect(dir) {
  const absolute = path.join(root, dir);
  if (!fs.existsSync(absolute)) return [];
  const entries = fs.readdirSync(absolute, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules') continue;
    const relative = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collect(relative));
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) files.push(relative);
  }
  return files;
}

const files = targets.flatMap(collect).sort();
let failed = 0;

for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, file)], {
    encoding: 'utf8',
  });
  if (result.status === 0) {
    console.log(`ok   ${file}`);
  } else {
    failed += 1;
    console.error(`FAIL ${file}`);
    if (result.stderr) console.error(result.stderr.trim());
  }
}

console.log(`\n${files.length - failed}/${files.length} ملفاً سليماً.`);
if (failed > 0) process.exit(1);
