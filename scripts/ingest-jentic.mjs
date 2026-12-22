/**
 * Ingest providers from the Jentic catalogue (CC0, 5,837 providers) into ours.
 *
 * Jentic layout: apis/openapi/{domain}/{main|events}/{version}/openapi.json
 * (+ logo.png per provider). Their specs are clean OpenAPI 3.0 — ingestion is
 * fetch → validate → attach x-catalog → write. CC0 means no licence friction.
 *
 * Scoped to a TARGET list (main providers we lack), not all 5,837 — most of
 * Jentic is niche. Skips any id we already have.
 *
 * Usage: node scripts/ingest-jentic.mjs <domain> [domain...] [--dry-run]
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(new URL('..', import.meta.url).pathname);
const servicesDir = join(root, 'services');
const H = { 'User-Agent': 'circuitry-catalogue', Accept: 'application/vnd.github+json' };
const REPO = 'jentic/jentic-public-apis';
const RAW = `https://raw.githubusercontent.com/${REPO}/main`;
const dry = process.argv.includes('--dry-run');
const domains = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const idFromDomain = (d) => {
  const parts = d.split('.');
  // eu1.hubspot.com -> hubspot; cisco.com -> cisco; drop www/api prefixes
  let base = parts[0];
  if (['www', 'api', 'eu1', 'us1', 'app'].includes(base) && parts.length > 1) base = parts[1];
  return norm(base);
};

async function gh(path) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=main`, { headers: H });
  if (!r.ok) return null;
  return r.json();
}

// Resolve the openapi.json URL for a domain. Layouts seen in Jentic:
//   {domain}/main/{ver}/openapi.json   ·  {domain}/events/{ver}/openapi.json
//   {domain}/{product}/{ver}/openapi.json   (e.g. atlassian.com/jira/...)
async function resolveSpec(domain) {
  const top = await gh(`apis/openapi/${domain}`);
  if (!Array.isArray(top)) return null;
  const hasLogo = top.some((x) => x.name === 'logo.png');
  const dirs = top.filter((x) => x.type === 'dir');
  const specRoot = dirs.find((x) => ['main', 'events'].includes(x.name)) || dirs[0];
  if (!specRoot) return null;
  const product = ['main', 'events'].includes(specRoot.name) ? null : specRoot.name;
  const versions = await gh(`apis/openapi/${domain}/${specRoot.name}`);
  if (!Array.isArray(versions)) return null;
  const verDirs = versions.filter((x) => x.type === 'dir').map((x) => x.name).sort();
  const ver = verDirs[verDirs.length - 1];
  if (!ver) return null;
  return { url: `${RAW}/apis/openapi/${domain}/${specRoot.name}/${ver}/openapi.json`, version: ver, hasLogo, logo: `${RAW}/apis/openapi/${domain}/logo.png`, product };
}

// Jentic emits hyphenated operationIds (get-security-...) and OpenAPI 3.1.
// Normalise operationIds to valid identifiers (dedupe on collision); 3.x is
// accepted by validate.
const sanitiseOpId = (s) => { let x = String(s).replace(/[^A-Za-z0-9_]/g, '_'); if (!/^[A-Za-z]/.test(x)) x = 'op_' + x; return x; };
function normalise(spec) {
  const seen = new Map();
  for (const item of Object.values(spec.paths || {})) {
    for (const [m, o] of Object.entries(item || {})) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(m) || !o?.operationId) continue;
      let id = sanitiseOpId(o.operationId);
      const n = seen.get(id) || 0;
      if (n) id = `${id}_${n + 1}`;
      seen.set(sanitiseOpId(o.operationId), n + 1);
      o.operationId = id;
    }
  }
  return spec;
}

function validate(spec) {
  const errs = [];
  if (spec.openapi !== '3.0.0' && !String(spec.openapi).startsWith('3.')) errs.push(`openapi ${spec.openapi}`);
  if (!spec.servers?.[0]?.url) errs.push('no servers[0].url');
  const paths = Object.keys(spec.paths || {});
  if (!paths.length) errs.push('no paths');
  const ids = new Set();
  for (const p of Object.values(spec.paths || {})) for (const [m, o] of Object.entries(p || {})) {
    if (!['get', 'post', 'put', 'patch', 'delete'].includes(m)) continue;
    if (o?.operationId) { if (ids.has(o.operationId)) errs.push(`dup operationId ${o.operationId}`); ids.add(o.operationId); }
  }
  return errs;
}

let added = 0, skipped = 0, failed = 0;
for (const domain of domains) {
  const spec0 = await resolveSpec(domain);
  if (!spec0) { console.log(`  ! ${domain}: no spec found on jentic`); failed++; continue; }
  const id = spec0.product || idFromDomain(domain);
  if (existsSync(join(servicesDir, id, 'service.json'))) { console.log(`  = ${id} (already have it)`); skipped++; continue; }
  let spec;
  try { spec = normalise(JSON.parse(await (await fetch(spec0.url)).text())); }
  catch (e) { console.log(`  ! ${domain}: fetch/parse failed`); failed++; continue; }
  const errs = validate(spec);
  if (errs.length) { console.log(`  ! ${domain}: invalid (${errs.slice(0, 3).join('; ')})`); failed++; continue; }
  if (dry) { console.log(`  would add ${id} <- ${domain} (${spec0.version})`); added++; continue; }
  const serverUrl = spec.servers[0].url;
  const cat = {
    id, label: spec.info?.title || domain, category: 'Other', icon: id, aliases: [],
    needsConnection: true, scope: 'verified', featured: false,
    specSource: `jentic: ${spec0.url}`,
    ...(spec0.hasLogo ? { xLogo: spec0.logo } : {}),
    ...(serverUrl.includes('{') ? { needsHost: true } : {}),
  };
  const out = { ...spec, 'x-catalog': cat };
  const dir = join(servicesDir, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'service.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`  + ${id} <- ${domain} (${spec0.version}, ${Object.keys(spec.paths).length} paths)`);
  added++;
}
console.log(`\n${dry ? 'would add' : 'added'} ${added}, skipped ${skipped}, failed ${failed}`);
