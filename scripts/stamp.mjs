/**
 * Last-verified stamp — CI's maintenance half.
 *
 * Sets x-catalog.lastVerified = today (UTC) on the changed services'
 * service.json files, so the catalogue page and the resolver can show when
 * each entry was last checked. Stubs are never stamped (nothing to verify).
 *
 * Usage:
 *   node scripts/stamp.mjs --changed   # services changed vs HEAD~1 (CI)
 *   node scripts/stamp.mjs --all       # stamp everything (manual)
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(new URL('..', import.meta.url).pathname);
const all = process.argv.includes('--all');
const changed = process.argv.includes('--changed');

let dirs;
if (changed) {
  const out = execSync('git diff --name-only HEAD~1 HEAD -- services/', { cwd: root, encoding: 'utf8' });
  dirs = [...new Set(out.split('\n').filter(Boolean).map((p) => p.split('/')[1]).filter(Boolean))];
} else if (all) {
  dirs = readdirSync(join(root, 'services'));
} else {
  console.error('usage: stamp.mjs --changed | --all');
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
let stamped = 0;
for (const id of dirs) {
  const specPath = join(root, 'services', id, 'service.json');
  if (!existsSync(specPath)) continue; // stubs have nothing to verify
  const doc = JSON.parse(readFileSync(specPath, 'utf8'));
  if (doc['x-catalog']?.lastVerified === today) continue;
  doc['x-catalog'].lastVerified = today;
  writeFileSync(specPath, JSON.stringify(doc, null, 2) + '\n');
  stamped += 1;
}
console.log(`stamped ${stamped} service(s) with lastVerified=${today}`);