/**
 * Export compact OpenAPI specs for every service in the live plugins table.
 *
 * The plugins table (Supabase) is the source of truth for what the app can
 * actually call: one row per operation, each carrying a full OperationDescriptor
 * (method / path / baseUrl / params / auth / serverVars) grouped by provider.
 * This script inverts those descriptors back into the catalogue's compact
 * OpenAPI format, one service.json per provider — so every service the app
 * supports ships a real spec, not a stub.
 *
 * Providers that already have a hand-authored service.json (the curated set in
 * scripts/seed-specs.ts) are left untouched.
 *
 * Credentials are read from the Circuitry repo's .env at runtime — nothing is
 * committed. Usage:
 *   node scripts/export-from-plugins.mjs --circuitry ../circuitry [--dry-run]
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const hasFlag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const circuitry = resolve(process.cwd(), opt('circuitry', join(process.env.HOME ?? '', 'Dev/Victorum/Circuitry/circuitry')));
const dryRun = hasFlag('dry-run');

// Provider display-label corrections (Product/API names from the plugins table
// that omit the provider brand, or truncated/ugly imports). Kept in one file so
// a re-export applies the same fixes: e.g. alchemy "Prices" -> "Alchemy.Prices".
let LABEL_FIXES = {};
try { LABEL_FIXES = JSON.parse(readFileSync(new URL('./label-fixes.json', import.meta.url), 'utf8')); } catch {}

// --- credentials from the Circuitry repo env ----------------------------------
const env = {};
for (const f of ['.env.local', '.env']) {
  try {
    for (const line of readFileSync(join(circuitry, f), 'utf8').split('\n')) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim();
    }
  } catch { /* file optional */ }
}
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_KEY;
if (!URL_ || !KEY) { console.error('missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_KEY in Circuitry env'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };

// --- vocab (labels/categories) -------------------------------------------------
let vocabLabel = new Map(), vocabCat = new Map();
try {
  const src = readFileSync(join(circuitry, 'src/lib/front-door/integrations.generated.ts'), 'utf8');
  for (const m of src.matchAll(/\['([a-z0-9-]+)',\s*'([^']*)',\s*'([^']*)',\s*[01]\]/g)) {
    vocabLabel.set(m[1], m[2]); vocabCat.set(m[1], m[3]);
  }
} catch { /* vocab optional */ }

// --- fetch all published operations (paginated) --------------------------------
const rows = [];
for (let offset = 0; ; offset += 1000) {
  const r = await fetch(`${URL_}/rest/v1/plugins?select=provider,name,category,requires_connection,is_featured,kind,manifest&is_published=eq.true&offset=${offset}&limit=1000`, { headers: H });
  if (!r.ok) { console.error(`fetch failed: HTTP ${r.status}`); process.exit(1); }
  const page = await r.json();
  rows.push(...page);
  if (page.length < 1000) break;
}
console.log(`fetched ${rows.length} published operations`);

// --- group by provider ---------------------------------------------------------
const byProvider = new Map();
for (const row of rows) {
  const pid = row.manifest?.provider?.id || row.provider;
  if (!pid) continue;
  if (!byProvider.has(pid)) byProvider.set(pid, []);
  byProvider.get(pid).push(row);
}
console.log(`${byProvider.size} distinct providers`);

// --- descriptor -> OpenAPI operation -------------------------------------------
const sanitizeOpId = (s) => {
  let id = String(s).replace(/[^A-Za-z0-9_]/g, '_');
  if (!/^[A-Za-z]/.test(id)) id = 'op_' + id;
  return id;
};
const schemeName = (auth) => {
  if (!auth) return null;
  if (auth.type === 'apiKey') return auth.apiKeyName || 'apiKey';
  if (auth.type === 'basic') return 'basicAuth';
  if (auth.type === 'bearer') return 'bearer';
  if (auth.type === 'oauth2') return 'oauth2';
  return auth.type || 'auth';
};
const toScheme = (auth) => {
  if (!auth) return null;
  if (auth.type === 'apiKey') return { type: 'apiKey', in: auth.apiKeyIn || 'header', name: auth.apiKeyName || 'Authorization' };
  if (auth.type === 'basic') return { type: 'http', scheme: 'basic' };
  if (auth.type === 'bearer') return { type: 'http', scheme: 'bearer' };
  if (auth.type === 'oauth2') return { type: 'oauth2', flows: { authorizationCode: { authorizationUrl: auth.authorizationUrl || '', tokenUrl: auth.tokenUrl || '', scopes: {} } } };
  return null;
};

// Self-hosted services sometimes carry a developer-local default (http://localhost:8065)
// or a malformed URL in the first operation. Template those to {host} + needsHost so the
// catalogue never ships a private/broken server URL; already-templated ({...}) URLs pass through.
const PRIVATE_HOST = /^(localhost|127\.\d|0\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?)/;
const toPublicServer = (url) => {
  if (!url) return { url: 'https://{host}', needsHost: true };
  if (url.includes('{')) return { url, needsHost: true };
  let u;
  try { u = new URL(url); } catch { return { url: 'https://{host}', needsHost: true }; }
  const host = u.hostname || '';
  if (u.protocol === 'https:' && host && !PRIVATE_HOST.test(host)) return { url, needsHost: false };
  const port = u.port ? `:${u.port}` : '';
  const path = (u.pathname || '').replace(/\/+$/, '');
  return { url: `https://{host}${port}${path}`, needsHost: true };
};

const servicesDir = join(new URL('..', import.meta.url).pathname, 'services');
let written = 0, skipped = 0, opsTotal = 0, noData = [];

for (const [pid, provRows] of [...byProvider].sort()) {
  if (existsSync(join(servicesDir, pid, 'service.json'))) { skipped += 1; continue; }

  const ops = [];
  const schemes = {};
  let baseUrl = null, needsHost = false, label = null, category = null, needsConn = false, featured = false;

  for (const row of provRows) {
    const op = row.manifest?.node?.operation;
    if (!op?.method || !op?.path) continue;
    const conn = row.manifest?.node?.connection;
    if (conn?.required) needsConn = true;
    if (row.is_featured) featured = true;
    label = label || row.manifest?.provider?.name || row.name;
    category = category || row.category;
    if (!baseUrl && op.baseUrl) { baseUrl = op.baseUrl; needsHost = Array.isArray(op.serverVars) && op.serverVars.length > 0; }

    const operationId = sanitizeOpId(row.manifest?.id || `${op.method}_${op.path}`);
    const parameters = (op.params || [])
      .filter((p) => p?.name && ['path', 'query', 'header', 'cookie'].includes(p.in))
      .map((p) => ({ name: p.name, in: p.in, required: !!p.required, schema: { type: 'string' } }));

    const entry = {
      operationId,
      summary: String(row.name || '').includes(':') ? String(row.name).split(': ').slice(1).join(': ') : (row.name || operationId),
      parameters,
      responses: { '200': { description: 'OK' } },
    };
    if (op.bodyInputId) {
      entry.requestBody = {
        required: true,
        content: { [op.bodyContentType || 'application/json']: { schema: { type: 'object' } } },
      };
    }
    const sn = schemeName(op.auth);
    if (sn) {
      const sch = toScheme(op.auth);
      if (sch) { schemes[sn] = sch; entry.security = [{ [sn]: [] }]; }
    }

    ops.push({ path: op.path, method: op.method.toLowerCase(), entry });
  }

  if (!ops.length) { noData.push(pid); continue; }

  // assemble paths (first operation wins on path+method collision)
  const paths = {};
  for (const { path, method, entry } of ops) {
    paths[path] = paths[path] || {};
    if (!paths[path][method]) paths[path][method] = entry;
  }
  opsTotal += ops.length;

  const srv = toPublicServer(baseUrl);
  const doc = {
    openapi: '3.0.0',
    info: { title: LABEL_FIXES[pid] || vocabLabel.get(pid) || label || pid, version: '1.0.0' },
    servers: [{ url: srv.url }],
    components: { securitySchemes: schemes },
    security: Object.keys(schemes).length ? [{ [Object.keys(schemes)[0]]: [] }] : [],
    paths,
    'x-catalog': {
      id: pid,
      label: LABEL_FIXES[pid] || vocabLabel.get(pid) || label || pid,
      category: vocabCat.get(pid) || category || 'Integrations',
      icon: pid,
      aliases: [],
      needsConnection: needsConn,
      scope: 'verified',
      featured,
      specSource: 'plugins table export (OperationDescriptors)',
      ...(needsHost || srv.needsHost ? { needsHost: true } : {}),
    },
  };

  if (dryRun) { console.log(`  would write ${pid} (${ops.length} ops)`); continue; }
  const dir = join(servicesDir, pid);
  mkdirSync(dir, { recursive: true });
  const metaPath = join(dir, 'meta.json');
  if (existsSync(metaPath)) rmSync(metaPath); // a real spec replaces the stub
  writeFileSync(join(dir, 'service.json'), JSON.stringify(doc, null, 2) + '\n');
  written += 1;
}

console.log(`${dryRun ? 'would write' : 'wrote'} ${written} service specs (${opsTotal} operations), ${skipped} hand-authored kept`);
if (noData.length) console.log(`providers with no usable operations: ${noData.join(', ')}`);
