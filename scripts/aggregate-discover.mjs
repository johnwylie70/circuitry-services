/**
 * Aggregator slice 1 — discovery / coverage report.
 *
 * Before converting anything, measure how many catalogue services have a
 * harvestable source OpenAPI spec on apis.guru (the curated public index).
 * One fetch, matched by name + domain. Dry run: reports coverage only, writes
 * nothing. This is the "write once" pipeline's first step — know the yield.
 *
 * Usage: node scripts/aggregate-discover.mjs [--apis-guru-only]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(new URL('..', import.meta.url).pathname);
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// --- catalogue services + their stable domains --------------------------------
const services = [];
for (const id of readdirSync(join(root, 'services'))) {
  try {
    const s = JSON.parse(readFileSync(join(root, 'services', id, 'service.json'), 'utf8'));
    const url = s.servers?.[0]?.url || '';
    let domain = '';
    if (url && !url.includes('{')) { try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch {} }
    services.push({ id, label: s['x-catalog']?.label || id, domain });
  } catch {}
}
console.log(`catalogue services: ${services.length} (${services.filter(s=>s.domain).length} with a stable domain)`);

// --- apis.guru directory ------------------------------------------------------
const res = await fetch('https://api.apis.guru/v2/list.json');
if (!res.ok) { console.error(`apis.guru fetch failed: HTTP ${res.status}`); process.exit(1); }
const dir = await res.json();
const entries = Object.entries(dir).map(([key, e]) => {
  const ver = e?.versions?.[e.preferred] || Object.values(e?.versions || {})[0] || {};
  return { key, n: norm(key), url: ver.openapiUrl || ver.swaggerUrl || '' };
}).filter((e) => e.url);
console.log(`apis.guru specs: ${entries.length}`);

// --- match each service (name, then domain) -----------------------------------
const found = [];
const missed = [];
for (const svc of services) {
  const nameN = norm(svc.label);
  const domN = svc.domain ? norm(svc.domain.split('.').slice(0, 2).join('.')) : '';
  let hit = null;
  // 1. exact-ish name match against the apis.guru key
  for (const e of entries) {
    const keyBase = e.n.split(':').pop(); // "airtable:airtable" -> "airtable"
    if (keyBase === nameN || e.n.includes(nameN) || nameN.includes(keyBase)) { hit = e; break; }
  }
  // 2. domain match (registrable domain vs key)
  if (!hit && domN) {
    for (const e of entries) {
      const keyDom = e.key.includes(':') ? '' : norm(e.key);
      if (keyDom && (keyDom.includes(domN) || domN.includes(keyDom.split('.')[0]))) { hit = e; break; }
    }
  }
  if (hit) found.push({ ...svc, spec: hit.key, url: hit.url });
  else missed.push(svc.id);
}

console.log(`\nHARVESTABLE on apis.guru: ${found.length}/${services.length} (${Math.round(100 * found.length / services.length)}%)`);
console.log(`by category:`);
const byCat = {};
for (const f of found) {
  let cat = 'Other';
  try { cat = JSON.parse(readFileSync(join(root, 'services', f.id, 'service.json'), 'utf8'))['x-catalog']?.category || 'Other'; } catch {}
  byCat[cat] = (byCat[cat] || 0) + 1;
}
for (const [c, n] of Object.entries(byCat).sort((a, b) => b[1] - a[1])) console.log(`  ${c}: ${n}`);
console.log(`\nmissed (${missed.length}): ${missed.slice(0, 40).join(', ')}${missed.length > 40 ? '…' : ''}`);
console.log(`\nsample hits:`);
for (const f of found.slice(0, 10)) console.log(`  ${f.id} -> ${f.spec}`);
