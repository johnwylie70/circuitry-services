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

const opsList = (doc) => {
  const out = [];
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    if (!item || typeof item !== 'object') continue;
    for (const [method, op] of Object.entries(item)) {
      if (!METHODS.has(method) || !op || typeof op !== 'object') continue;
      out.push([method.toUpperCase(), op.operationId || '', path, op.summary || '']);
    }
  }
  return out;
};

const services = [];
const OPS = {};
for (const id of readdirSync(servicesDir).sort()) {
  const dir = join(servicesDir, id);
  const specPath = join(dir, 'service.json');
  const metaPath = join(dir, 'meta.json');
  if (existsSync(specPath)) {
    const raw = readFileSync(specPath, 'utf8');
    const doc = JSON.parse(raw);
    writeFileSync(join(distDir, `${id}.json`), raw);
    const su = doc.servers?.[0]?.url || '';
    let domain = '';
    if (su && !su.includes('{')) {
      try {
        const host = new URL(su).hostname.replace(/^www\./, '');
        const reg = host.split('.').slice(-2).join('.');
        // Brandfetch keys on the brand domain, not API subdomains (api.x.com -> x.com).
        // Generic cloud hosts (googleapis.com) would give a WRONG brand logo for
        // non-cloud providers (e.g. ActiveCampaign seeded with storage.googleapis.com),
        // so blank those -> letter fallback, not a mislabelled logo.
        const GENERIC_CLOUD = ['googleapis.com', 'amazonaws.com', 'cloudfront.net', 'azure.com', 'cloud.google.com'];
        const cloud = /^(google|aws|azure|gcp|ms-)/.test(id);
        domain = (GENERIC_CLOUD.includes(reg) && !cloud) ? '' : reg;
      } catch {}
    }
    OPS[id] = opsList(doc);
    services.push({ ...doc['x-catalog'], ops: countOps(doc), hash: sha(raw), spec: true, domain });
  } else if (existsSync(metaPath)) {
    const doc = JSON.parse(readFileSync(metaPath, 'utf8'));
    services.push({ ...doc['x-catalog'], ops: 0, hash: null, spec: false, domain: '' });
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
  const iconSrc = s.xLogo ? esc(s.xLogo) : `https://cdn.simpleicons.org/${encodeURIComponent(s.icon || s.id)}`;
  return `    <article class="card${s.spec ? '' : ' stub'}" data-search="${esc(`${s.id} ${s.label} ${(s.aliases || []).join(' ')} ${s.category}`.toLowerCase())}">
      <img src="${iconSrc}" alt="" loading="lazy" data-dom="${esc(s.domain || '')}" data-ph="${initial}" onerror="iconFail(this)">
      <div class="meta">
        <h3>${esc(s.label)}${s.featured ? ' <span class="star" title="Featured">★</span>' : ''}</h3>
        ${s.spec ? `<code>api("${esc(s.id)}")</code>` : ''}
        <p class="meta-line">${s.spec ? `<button class="ops-toggle" data-id="${esc(s.id)}" aria-expanded="false">▸ ${s.ops} operation${s.ops === 1 ? '' : 's'}</button> · ${esc(s.category)}` : esc(s.category)}</p>
        ${s.spec ? '<span class="badge ok">verified</span>' : ''}
        ${s.spec ? `<div class="ops" id="ops-${esc(s.id)}" hidden></div>` : ''}
      </div>
    </article>`;
}).join('\n');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CircuitFlow services catalogue</title>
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
  .card .meta { flex:1; min-width:0; }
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
  .ops-toggle { background:none; border:none; color:var(--accent); font:inherit; font-size:12px; cursor:pointer; padding:0; }
  .ops-toggle:hover { text-decoration:underline; }
  .card.expanded { grid-column:1 / -1; }
  .ops { margin-top:10px; border-top:1px solid var(--line); padding-top:10px; display:grid; grid-template-columns:repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap:8px 18px; max-height:440px; overflow:auto; }
  .ops[hidden] { display:none !important; }
  .op { display:flex; flex-direction:column; gap:2px; min-width:0; font-size:11.5px; padding:6px 8px; border:1px solid var(--line); border-radius:7px; background:var(--bg); }
  .op-head { display:flex; align-items:center; gap:6px; flex-wrap:wrap; min-width:0; }
  .op .m { font-weight:700; font-size:9px; padding:1px 4px; border-radius:4px; background:var(--line); flex:none; }
  .op .m-get { color:#166534; } .op .m-post { color:#1d4ed8; } .op .m-delete { color:#b91c1c; } .op .m-put, .op .m-patch { color:#854d0e; }
  .op code { font-size:11.5px; color:var(--accent); overflow-wrap:anywhere; }
  .op .p { color:var(--mut); font-family:ui-monospace,monospace; font-size:10.5px; overflow-wrap:anywhere; }
  .op .s { color:var(--mut); font-size:10.5px; }
  .op .copy-op { margin-left:auto; background:none; border:1px solid var(--line); border-radius:5px; color:var(--mut); font:inherit; font-size:10px; padding:1px 6px; cursor:pointer; flex:none; }
  .op .copy-op:hover { color:var(--fg); border-color:var(--mut); }
  footer { max-width:1080px; margin:0 auto; padding:0 20px 40px; color:var(--mut); font-size:13px; }
  footer a { color:var(--accent); }
  .promo { max-width:1080px; margin:28px auto 0; padding:0 20px; }
  .promo-inner { display:flex; flex-wrap:wrap; gap:20px 32px; align-items:center; justify-content:space-between; background:var(--card); border:1px solid var(--line); border-radius:14px; padding:22px 26px; }
  .promo-copy { flex:1 1 480px; min-width:0; }
  .promo-eyebrow { margin:0 0 6px; font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--accent); }
  .promo h2 { margin:0 0 8px; font-size:19px; line-height:1.3; }
  .promo p { margin:0; color:var(--mut); font-size:14px; line-height:1.5; }
  .promo code { background:var(--bg); border:1px solid var(--line); border-radius:5px; padding:1px 5px; font-size:12px; }
  .promo-links { display:flex; flex-wrap:wrap; gap:10px; }
  .promo-btn { display:inline-flex; align-items:center; gap:6px; padding:10px 16px; border:1px solid var(--line); border-radius:9px; color:var(--fg); text-decoration:none; font-size:14px; font-weight:600; white-space:nowrap; }
  .promo-btn:hover { border-color:var(--mut); }
  .promo-btn-primary { background:var(--accent); border-color:var(--accent); color:#fff; }
  .promo-btn-primary:hover { filter:brightness(1.08); border-color:var(--accent); }
</style>
</head>
<body>
<header>
  <h1>CircuitFlow services catalogue</h1>
  <p>${index.count} services catalogued — ${index.specCount} ship full specs; the catalogue grows with every PR.
     Consume with <code>api("service-id")</code>; point
     <code>CIRCUITFLOW_SERVICES_DIR</code> at <code>dist/</code> for offline use.</p>
  <input id="q" type="search" placeholder="Search id, name, alias, category…" autofocus>
</header>
<main id="grid">
${cards}
</main>
<section class="promo" aria-label="CircuitFlow and Circuitry Studio">
  <div class="promo-inner">
    <div class="promo-copy">
      <p class="promo-eyebrow">Built for these services</p>
      <h2>Call any service here from plain Python with CircuitFlow — or design it visually in Circuitry Studio.</h2>
      <p><strong>CircuitFlow</strong> turns any catalogue entry into a one-line <code>api("service-id")</code> call with <code>pip install circuitflow</code>. <strong>Circuitry Studio</strong> is the visual workspace that designs workflows and factories on one canvas and generates the same CircuitFlow Python.</p>
    </div>
    <div class="promo-links">
      <a class="promo-btn promo-btn-primary" href="https://www.circuitry.dev/circuitflow">Explore CircuitFlow →</a>
      <a class="promo-btn" href="https://www.circuitry.dev">Open Circuitry Studio →</a>
    </div>
  </div>
</section>
<footer>
  Generated by <code>scripts/build.mjs</code> — adding a service is a 15-minute PR, see
  <a href="CONTRIBUTING.md">CONTRIBUTING.md</a>.
</footer>
<script>
  const OPS = ${JSON.stringify(OPS)};
  const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const q = document.getElementById('q');
  q.addEventListener('input', () => {
    const t = q.value.trim().toLowerCase();
    for (const el of document.querySelectorAll('.card')) el.classList.toggle('hide', t && !el.dataset.search.includes(t));
  });
  document.querySelectorAll('.ops-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const panel = document.getElementById('ops-' + id);
      const card = btn.closest('.card');
      const open = !panel.hasAttribute('hidden');
      // Expanding a card to full width re-flows the grid and can move the card
      // (and the ops panel) away from the cursor or off-screen. Anchor the
      // clicked toggle back under the mouse with a smooth scroll after layout.
      const beforeTop = btn.getBoundingClientRect().top;
      if (open) {
        panel.setAttribute('hidden', '');
        card?.classList.remove('expanded');
        btn.setAttribute('aria-expanded', 'false');
        btn.textContent = btn.textContent.replace('▾', '▸');
      } else {
        if (!panel.dataset.loaded) {
          panel.innerHTML = (OPS[id] || []).map((o) => {
            const call = 'api("' + id + '").' + o[1];
            return '<div class="op"><div class="op-head"><span class="m m-' + o[0].toLowerCase() + '">' + o[0] + '</span><code>' + escHtml(o[1]) + '</code><button type="button" class="copy-op" data-copy="' + escHtml(call) + '" title="Copy ' + escHtml(call) + '">Copy</button></div><span class="p">' + escHtml(o[2]) + '</span>' + (o[3] ? '<span class="s">' + escHtml(o[3]) + '</span>' : '') + '</div>';
          }).join('') || '<div class="op">no operations</div>';
          panel.dataset.loaded = '1';
        }
        panel.removeAttribute('hidden');
        card?.classList.add('expanded');
        btn.setAttribute('aria-expanded', 'true');
        btn.textContent = btn.textContent.replace('▸', '▾');
      }
      requestAnimationFrame(() => {
        const delta = btn.getBoundingClientRect().top - beforeTop;
        if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'smooth' });
      });
    });
  });
  // Copy an operation's api("service").operationId call; works from the expanded card.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('.copy-op');
    if (!btn) return;
    const text = btn.dataset.copy || '';
    const done = () => { const old = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = old; }, 1200); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done).catch(() => {});
    else { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch {} ta.remove(); }
  });
  // Icon cascade (mirrors provider-icon.ts): x-logo/simple-icons -> domain favicon -> letter
  function iconFail(img) {
    const dom = img.dataset.dom;
    if (dom && !img.dataset.bf) {
      img.dataset.bf = '1';
      img.src = 'https://cdn.brandfetch.io/' + encodeURIComponent(dom);
      return;
    }
    const ph = document.createElement('span');
    ph.className = 'ph';
    ph.textContent = img.dataset.ph;
    img.replaceWith(ph);
  }
</script>
</body>
</html>
`;
writeFileSync(join(root, 'index.html'), html);
console.log(`built: dist/ (${services.length} manifests), index.json, index.html — ${index.specCount} spec'd`);