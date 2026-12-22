/**
 * Seed the catalogue from the Circuitry repo (one-shot / refresh).
 *
 * Sources (read from the Circuitry repo):
 *   scripts/seed-specs.ts                      -> EXTRA_CATALOG: hand-authored
 *     compact OpenAPI specs (~125 unique ids; duplicate idPrefixes merged)
 *   src/lib/front-door/integrations.generated.ts
 *                                             -> INTEGRATIONS: the live provider
 *     vocabulary (435 ids/labels/categories)
 *
 * Output: services/<id>/service.json for every spec'd provider, and
 * services/<id>/meta.json (scope "stub") for vocabulary-only providers and
 * specUrl-only entries.
 *
 * Server-template rules:
 *   - "{var}" in servers[0].url (per-user host, e.g. {subdomain}.myshopify.com)
 *     stays spec'd but gets x-catalog.needsHost — Studio substitutes the host,
 *     api() cannot yet, so it's a smoke warning rather than a silent break.
 *   - No inline spec (specUrl fetched at runtime) -> stub.
 *
 * Existing service.json folders are never overwritten (hand-authored entries
 * like google-sheets/github win); pass --force to rebuild them from sources.
 *
 * Usage (this repo; `npm i` installs tsx):
 *   npx tsx scripts/seed.ts --circuitry ../circuitry [--force]
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const hasFlag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string, dflt: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : process.env.CIRCUITRY_REPO ?? dflt;
};

const circuitry = resolve(process.cwd(), opt('circuitry', join(process.env.HOME ?? '', 'Dev/Victorum/Circuitry/circuitry')));
const force = hasFlag('force');

const { EXTRA_CATALOG } = await import(join(circuitry, 'scripts/seed-specs.ts'));
const { INTEGRATIONS } = await import(join(circuitry, 'src/lib/front-door/integrations.generated.ts'));

const vocab = new Map(INTEGRATIONS.map((r) => [r[0], { label: r[1], category: r[2], needsConnection: r[3] }]));
const servicesDir = join(new URL('..', import.meta.url).pathname, 'services');
mkdirSync(servicesDir, { recursive: true });

// --- merge duplicate idPrefixes into one spec (union of paths) ----------------
const merged = new Map<string, { entry: (typeof EXTRA_CATALOG)[number]; paths: Record<string, unknown> }>();
for (const entry of EXTRA_CATALOG) {
  const paths = (entry.spec?.paths ?? {}) as Record<string, unknown>;
  const existing = merged.get(entry.idPrefix);
  if (existing) {
    for (const [p, item] of Object.entries(paths)) {
      if (p in existing.paths) console.warn(`  ! ${entry.idPrefix}: path ${p} already merged — skipped`);
      else existing.paths[p] = item;
    }
  } else {
    merged.set(entry.idPrefix, { entry, paths: { ...paths } });
  }
}

let written = 0, kept = 0, stubs = 0, demoted = 0;
for (const [id, { entry, paths }] of [...merged].sort()) {
  const dir = join(servicesDir, id);
  const specPath = join(dir, 'service.json');
  if (existsSync(specPath) && !force) {
    console.log(`  = ${id} (exists — use --force to rebuild)`);
    kept += 1;
    continue;
  }
  const v = vocab.get(id) ?? { label: id, category: entry.category, needsConnection: 1 };
  const spec = entry.spec;
  const serverUrl = String(spec?.servers?.[0]?.url ?? '');
  const templated = serverUrl.includes('{');
  const noInlineSpec = !spec || !Object.keys(paths).length;

  if (noInlineSpec) {
    // specUrl-only entry: the engine fetches the spec at runtime; nothing to ship.
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'meta.json'), JSON.stringify({
      'x-catalog': {
        id, label: v.label, category: entry.category || v.category, icon: id, aliases: [],
        needsConnection: Boolean(v.needsConnection), scope: 'stub',
        featured: Boolean((entry as { featured?: boolean }).featured),
        specSource: null, note: 'spec fetched at runtime (specUrl) — no inline spec',
      },
    }, null, 2) + '\n');
    if (existsSync(specPath)) rmSync(specPath);
    demoted += 1;
    console.log(`  ~ ${id} (stub — no inline spec)`);
    continue;
  }

  const doc = {
    ...spec,
    paths,
    'x-catalog': {
      id,
      label: v.label,
      category: entry.category || v.category,
      icon: id,
      aliases: [],
      needsConnection: Boolean(v.needsConnection),
      scope: 'verified',
      featured: Boolean((entry as { featured?: boolean }).featured),
      specSource: 'scripts/seed-specs.ts (Circuitry)',
      ...(templated ? { needsHost: true } : {}),
    },
  };
  mkdirSync(dir, { recursive: true });
  const metaPath = join(dir, 'meta.json');
  if (existsSync(metaPath)) rmSync(metaPath); // a demote from an earlier seed run
  writeFileSync(specPath, JSON.stringify(doc, null, 2) + '\n');
  written += 1;
  if (templated) console.log(`  + ${id} (needsHost — templated server)`);
}

// --- vocabulary-only providers: stub folders -----------------------------------
for (const [id, v] of [...vocab].sort()) {
  if (existsSync(join(servicesDir, id, 'service.json'))) continue;
  const dir = join(servicesDir, id);
  const metaPath = join(dir, 'meta.json');
  if (existsSync(metaPath)) continue; // seeded above (incl. demotes) — keep notes
  mkdirSync(dir, { recursive: true });
  writeFileSync(metaPath, JSON.stringify({
    'x-catalog': {
      id, label: v.label, category: v.category, icon: id, aliases: [],
      needsConnection: Boolean(v.needsConnection), scope: 'stub', featured: false, specSource: null,
    },
  }, null, 2) + '\n');
  stubs += 1;
}

console.log(`seeded: ${written} spec'd services, ${stubs} new stubs, ${demoted} demoted, ${kept} existing kept`);
