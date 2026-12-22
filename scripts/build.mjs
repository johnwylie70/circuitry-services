/**
 * Build the published catalogue: dist/<id>.json flat manifests (what
 * CIRCUITFLOW_SERVICES_DIR points at), dist/index.json, and index.html —
 * the generated catalogue page.
 *
 * Manifests are copied byte-for-byte; index.json records a content hash per
 * manifest (the cache-key convention services.py uses).
 *
 * Usage: node scripts/build.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(new URL('..', import.meta.url).pathname);
const servicesDir = join(root, 'services');
const distDir = join(root, 'dist');
mkdirSync(distDir, { recursive: true });

const sha = (s) => createHash('sha256').update(s).digest('hex');
const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

const countOps = (doc) => {
  let n = 0;
  for (const item of Object.values(doc.paths ?? {})) {
    if (!item || typeof item !== 'object') continue;
    for (const method of Object.keys(item)) if (METHODS.has(method)) n += 1;
  }
  return n;
};

const services = [];
for (const id of readdirSync(servicesDir).sort()) {
  const dir = join(servicesDir, id);
  const specPath = join(dir, 'service.json');
  const metaPath = join(dir, 'meta.json');
  if (existsSync(specPath)) {
    const raw = readFileSync(specPath, 'utf8');
    const doc = JSON.parse(raw);
    writeFileSync(join(distDir, `${id}.json`), raw);
    services.push({ ...doc['x-catalog'], ops: countOps(doc), hash: sha(raw), spec: true });
  } else if (existsSync(metaPath)) {
    const doc = JSON.parse(readFileSync(metaPath, 'utf8'));
    services.push({ ...doc['x-catalog'], ops: 0, hash: null, spec: false });
  }
}

const index = {
  generated: new Date().toISOString(),
  count: services.length,
  specCount: services.filter((s) => s.spec).length,
  services,
};
writeFileSync(join(distDir, 'index.json'), JSON.stringify(index, null, 2) + '\n');

// --- generated HTML page -------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cards = services.map((s) => {
  const initial = esc((s.label || '?').charAt(0).toUpperCase());
  return `    <article class="card${s.spec ? '' : ' stub'}" data-search="${esc(`${s.id} ${s.label} ${(s.aliases || []).join(' ')} ${s.category}`.toLowerCase())}">
      <img src="https://cdn.simpleicons.org/${encodeURIComponent(s.icon || s.id)}" alt="" loading="lazy"
           onerror="this.replaceWith(Object.assign(document.createElement('span'), { className: 'ph', textContent: '${initial}' }))">
      <div class="meta">
        <h3>${esc(s.label)}${s.featured ? ' <span class="star" title="Featured">★</span>' : ''}</h3>
        <code>api("${esc(s.id)}")</code>
        <p class="meta-line">${s.spec ? `${s.ops} operation${s.ops === 1 ? '' : 's'} · ${esc(s.category)}` : `spec pending — ${esc(s.category)} · in the live catalog, awaiting export`}</p>
        <span class="badge ${s.spec ? 'ok' : 'stub'}">${s.spec ? 'verified' : 'stub'}</span>
      </div>
    </article>`;
}).join('\n');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Circuitry services catalogue</title>
<style>
  :root { color-scheme: light dark; --fg:#18181b; --mut:#6b7280; --line:#e5e7eb; --bg:#fafafa; --card:#fff; --accent:#2563eb; }
  @media (prefers-color-scheme: dark) { :root { --fg:#e5e7eb; --mut:#9ca3af; --line:#27272a; --bg:#111113; --card:#1a1a1e; } }
  * { box-sizing: border-box; }
  body { margin:0; font:15px/1.45 -apple-system, "Segoe UI", Roboto, sans-serif; background:var(--bg); color:var(--fg); }
  header { max-width:1080px; margin:0 auto; padding:36px 20px 14px; }
  h1 { font-size:24px; margin:0 0 6px; }
  header p { margin:0 0 14px; color:var(--mut); }
  header code { background:var(--card); border:1px solid var(--line); border-radius:6px; padding:1px 5px; font-size:12.5px; }
  #q { width:100%; max-width:420px; padding:9px 12px; border:1px solid var(--line); border-radius:8px; background:var(--card); color:var(--fg); font-size:14px; }
  main { max-width:1080px; margin:0 auto; padding:6px 20px 30px; display:grid; grid-template-columns:repeat(auto-fill, minmax(290px, 1fr)); gap:10px; }
  .card { display:flex; gap:12px; background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px 14px; }
  .card.hide { display:none; }
  .card img { width:32px; height:32px; object-fit:contain; flex:none; margin-top:2px; }
  .card .ph { display:inline-flex; width:32px; height:32px; flex:none; margin-top:2px; border-radius:7px; background:var(--line); color:var(--mut); align-items:center; justify-content:center; font-weight:700; }
  .card h3 { margin:0 0 3px; font-size:14.5px; }
  .card code { font-size:12px; color:var(--accent); }
  .card .meta-line { margin:5px 0 0; font-size:12px; color:var(--mut); }
  .badge { display:inline-block; margin-top:7px; font-size:10.5px; padding:1px 7px; border-radius:99px; }
  .badge.ok { background:#dcfce7; color:#166534; }
  .badge.stub { background:#fef9c3; color:#854d0e; }
  @media (prefers-color-scheme: dark) { .badge.ok { background:#14532d; color:#bbf7d0; } .badge.stub { background:#713f12; color:#fef08a; } }
  .card.stub { opacity:.75; }
  footer { max-width:1080px; margin:0 auto; padding:0 20px 40px; color:var(--mut); font-size:13px; }
  footer a { color:var(--accent); }
</style>
</head>
<body>
<header>
  <h1>Circuitry services catalogue</h1>
  <p>${index.count} services — ${index.specCount} with specs, the rest awaiting a spec PR.
     Consume with <code>api("service-id")</code>; point
     <code>CIRCUITFLOW_SERVICES_DIR</code> at <code>dist/</code> for offline use.</p>
  <input id="q" type="search" placeholder="Search id, name, alias, category…" autofocus>
</header>
<main id="grid">
${cards}
</main>
<footer>
  Generated by <code>scripts/build.mjs</code> — adding a service is a 15-minute PR, see
  <a href="CONTRIBUTING.md">CONTRIBUTING.md</a>.
</footer>
<script>
  const q = document.getElementById('q');
  q.addEventListener('input', () => {
    const t = q.value.trim().toLowerCase();
    for (const el of document.querySelectorAll('.card')) el.classList.toggle('hide', t && !el.dataset.search.includes(t));
  });
</script>
</body>
</html>
`;
writeFileSync(join(root, 'index.html'), html);
console.log(`built: dist/ (${services.length} manifests), index.json, index.html — ${index.specCount} spec'd`);