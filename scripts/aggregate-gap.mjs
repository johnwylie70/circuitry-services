/**
 * Catalogue gap analysis — ours vs apis.guru (the public reference pool; n8n/Make
 * are off-limits per the standing line).
 *
 * For each apis.guru entry, decide if the catalogue already covers it (match by
 * domain or name). Report the MISSING set, split main providers (clean-domain
 * keys) vs sub-products (domain:product). Read-only.
 *
 * Usage: node scripts/aggregate-gap.mjs [--show N]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(new URL('..', import.meta.url).pathname);
const showI = process.argv.indexOf('--show');
const show = showI >= 0 ? Number(process.argv[showI + 1]) : 80;

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const regDomain = (h) => { const p = h.split('.'); return p.length >= 2 ? p.slice(-2).join('.') : h; };

// --- our catalogue: normalized name-forms + normalized domains ---------------
const servicesDir = join(root, 'services');
const ourNames = new Set();
const ourDoms = new Set(); // norm'd (no dots) regDomains
for (const id of readdirSync(servicesDir)) {
  try {
    const s = JSON.parse(readFileSync(join(servicesDir, id, 'service.json'), 'utf8'));
    ourNames.add(norm(s['x-catalog']?.label || id));
    ourNames.add(norm(id));
    const u = s.servers?.[0]?.url || '';
    if (u && !u.includes('{')) { try { ourDoms.add(norm(regDomain(new URL(u).hostname))); } catch {} }
  } catch {}
}
console.log(`catalogue: ${ourNames.size} name-forms, ${ourDoms.size} domains`);

// --- apis.guru pool -----------------------------------------------------------
const dir = await (await fetch('https://api.apis.guru/v2/list.json')).json();
const entries = Object.keys(dir).map((key) => {
  const isSub = key.includes(':');
  const [domPart, prodPart] = key.split(':');
  return {
    key, isSub,
    domRaw: isSub ? '' : domPart,          // "slack.com"
    dom: isSub ? '' : norm(domPart),       // "slackcom"
    prod: prodPart ? norm(prodPart) : '',
  };
});
console.log(`apis.guru: ${entries.length} entries (${entries.filter(e => !e.isSub).length} main, ${entries.filter(e => e.isSub).length} sub)`);

// --- covered? -----------------------------------------------------------------
function covered(e) {
  if (e.dom && ourDoms.has(e.dom)) return true;
  // name from the raw domain's first label (slack.com -> slack), or the product
  const firstName = e.isSub ? '' : norm(e.domRaw.split('.')[0]);
  const name = e.isSub ? e.prod : firstName;
  if (name && ourNames.has(name)) return true;
  return false;
}

const missingMain = [];
const missingSub = [];
for (const e of entries) {
  if (covered(e)) continue;
  (e.isSub ? missingSub : missingMain).push(e);
}
const coveredN = entries.length - missingMain.length - missingSub.length;

console.log(`\nCOVERED: ${coveredN}`);
console.log(`MISSING main providers: ${missingMain.length}`);
console.log(`MISSING sub-products:   ${missingSub.length}`);

// junk filter for a readable "main" list (local/example/appspot are not providers)
const junk = /local$|appspot|example|test|dev$|localhost/;
const mainClean = missingMain.filter((e) => !junk.test(e.domRaw));
console.log(`\nMissing MAIN providers (non-junk: ${mainClean.length}), first ${Math.min(show, mainClean.length)}:`);
console.log('  ' + mainClean.map((e) => e.domRaw).slice(0, show).join(', '));
