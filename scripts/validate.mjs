/**
 * Catalogue linter — the parse/lint half of CI's contract.
 *
 * Checks, per services/<id>/:
 *   - exactly one of service.json (real spec) or meta.json (stub)
 *   - service.json: OpenAPI 3.0, info.title, public servers[0].url, non-empty
 *     paths, unique valid operationIds, x-catalog.id == folder name
 *   - meta.json: x-catalog.id == folder name, scope "stub"
 *
 * The public-host check mirrors services.py `_assert_public_host` (a catalog
 * entry must not point at loopback/link-local/RFC1928 targets).
 *
 * Usage: node scripts/validate.mjs   (exit 1 on any failure)
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const servicesDir = join(new URL('..', import.meta.url).pathname, 'services');
const errors = [];
const err = (id, msg) => errors.push(`${id}: ${msg}`);

const isPrivateHost = (hostname) => {
  if (!hostname) return false;
  const m = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false; // a name, not an IP — allowed here (DNS-level blocking is deployment's job)
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
};

const ids = readdirSync(servicesDir).sort();
let specs = 0, stubs = 0;
const idRe = /^[a-z0-9][a-z0-9-]*$/;
const opIdRe = /^[A-Za-z][A-Za-z0-9_]*$/;

for (const id of ids) {
  const dir = join(servicesDir, id);
  if (!idRe.test(id)) { err(id, 'folder id must be lowercase [a-z0-9-]'); continue; }
  const hasSpec = existsSync(join(dir, 'service.json'));
  const hasMeta = existsSync(join(dir, 'meta.json'));
  if (hasSpec === hasMeta) { err(id, 'folder must hold exactly one of service.json / meta.json'); continue; }

  const file = hasSpec ? 'service.json' : 'meta.json';
  let doc;
  try { doc = JSON.parse(readFileSync(join(dir, file), 'utf8')); }
  catch (e) { err(id, `${file} is not valid JSON: ${e.message}`); continue; }

  const cat = doc['x-catalog'];
  if (!cat || typeof cat !== 'object') { err(id, `${file} missing x-catalog`); continue; }
  if (cat.id !== id) err(id, `x-catalog.id ${JSON.stringify(cat.id)} != folder ${id}`);
  if (!cat.label) err(id, 'x-catalog.label missing');
  if (!cat.category) err(id, 'x-catalog.category missing');
  if (!['verified', 'stub'].includes(cat.scope)) err(id, `x-catalog.scope must be verified|stub, got ${cat.scope}`);

  if (hasMeta) {
    if (cat.scope !== 'stub') err(id, 'meta.json entries must be scope "stub"');
    stubs += 1;
    continue;
  }
  if (cat.scope !== 'verified') err(id, 'service.json must be scope verified');
  if (!String(doc.openapi || '').startsWith('3.')) err(id, 'openapi must be 3.x');
  if (!doc.info?.title) err(id, 'info.title missing');
  const serverUrl = doc.servers?.[0]?.url ?? '';
  if (!serverUrl) err(id, 'servers[0].url missing');
  else if (serverUrl.includes('{')) {
    // Templated host ({subdomain}.myshopify.com, {serverUrl}): the resolved host
    // is user-supplied — the runtime SSRF guard enforces public-ness per request.
  } else {
    if (!/^https:/.test(serverUrl)) err(id, `servers[0].url must be https: ${serverUrl}`);
    let host = '';
    try { host = new URL(serverUrl).hostname; } catch { err(id, `servers[0].url not a URL: ${serverUrl}`); }
    if (isPrivateHost(host)) err(id, `servers[0].url points at a private/loopback host: ${serverUrl}`);
  }
  const paths = doc.paths ?? {};
  if (!Object.keys(paths).length) { err(id, 'paths empty — not a usable spec'); continue; }
  const seen = new Set();
  for (const [path, item] of Object.entries(paths)) {
    if (!item || typeof item !== 'object') { err(id, `path ${path} is not an object`); continue; }
    for (const [method, op] of Object.entries(item)) {
      if (!['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(method)) continue;
      if (!op || typeof op !== 'object') { err(id, `${method.toUpperCase()} ${path} is not an object`); continue; }
      const opId = op.operationId;
      if (!opId) { err(id, `${method.toUpperCase()} ${path} missing operationId`); continue; }
      if (!opIdRe.test(opId)) err(id, `operationId ${JSON.stringify(opId)} on ${method} ${path} is not a valid identifier`);
      if (seen.has(opId)) err(id, `duplicate operationId ${opId} (${method.toUpperCase()} ${path})`);
      seen.add(opId);
    }
  }
  specs += 1;
}

if (errors.length) {
  console.error(`catalogue: ${errors.length} problem(s):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`catalogue: OK — ${specs} spec'd services, ${stubs} stubs, ${ids.length} folders`);
