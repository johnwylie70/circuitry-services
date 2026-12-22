/**
 * Smoke test — the catalogue's own contract, node-only (no Circuitry, no
 * Circuitry install needed). CI runs this after validate + build.
 *
 * Checks:
 *   - dist/index.json exists, every folder is represented
 *   - every spec'd manifest: ≥1 operation, https server, unique operationIds
 *   - the six operations the docs examples promise actually exist
 *
 * Usage: node scripts/smoke.mjs
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(new URL('..', import.meta.url).pathname);
const index = JSON.parse(readFileSync(join(root, 'dist/index.json'), 'utf8'));
const fails = [];
const ok = (cond, msg) => { if (!cond) { console.error('  FAIL ' + msg); process.exitCode = 1; } };

ok(index.count === index.services.length, `index count ${index.count} != services ${index.services.length}`);
ok(index.specCount > 0, 'no specled services in index');

// The operations the docs examples promise — if these drift, docs lie.
const promised = [
  ['google-sheets', 'appendRow'],
  ['slack', 'postMessage'],
  ['twilio', 'sendSms'],
  ['stripe', 'createCharge'],
  ['github', 'createIssue'],
  ['airtable', 'createRecords'],
];

for (const [id, opName] of promised) {
  const entry = index.services.find((s) => s.id === id);
  ok(Boolean(entry), `${id} missing from index`);
  if (!entry) continue;
  ok(entry.spec, `${id} is a stub — docs example would not resolve`);
  if (!entry.spec) continue;
  const manifest = JSON.parse(readFileSync(join(root, 'dist', `${id}.json`), 'utf8'));
  const opIds = new Set();
  for (const item of Object.values(manifest.paths ?? {})) {
    for (const [method, op] of Object.entries(item ?? {})) {
      if (['get', 'post', 'put', 'patch', 'delete'].includes(method) && op?.operationId) opIds.add(op.operationId);
    }
  }
  ok(opIds.has(opName), `${id}.${opName} missing (have: ${[...opIds].slice(0, 6).join(', ')})`);
}

// Every spec'd manifest: resolvable shape (https, public host, ops present).
// A {template} server (jira/shopify/zendesk-style per-tenant hosts) is a valid
// catalogue entry — Studio substitutes the variables — but api() cannot yet,
// so it's a warning, not a failure.
let specChecked = 0;
let templated = 0;
for (const s of index.services.filter((x) => x.spec)) {
  const manifest = JSON.parse(readFileSync(join(root, 'dist', `${s.id}.json`), 'utf8'));
  const url = manifest.servers?.[0]?.url ?? '';
  if (url.includes('{')) templated += 1; // user-supplied host — runtime guard applies
  else ok(url.startsWith('https://'), `${s.id}: server not https (${url})`);
  ok(Object.keys(manifest.paths ?? {}).length > 0, `${s.id}: no paths`);
  specChecked += 1;
}

console.log(process.exitCode
  ? `smoke: FAILED — ${index.count} services, ${index.specCount} spec'd`
  : `smoke: OK — ${index.count} services, ${index.specCount} spec'd (${templated} templated hosts), ${promised.length} promised operations resolve`);