# Adding a service — the 15-minute PR

One folder, one file, one PR. The catalogue is specs-as-data: you write a compact
OpenAPI manifest, CI checks it, and `api("your-service")` works for everyone the
moment it merges.

## The 15 minutes

1. **Fork & clone**, then `npm i` (installs `tsx` for the seed script only — the
   build/check scripts are plain node).

2. **Create the folder** — `services/<your-service>/service.json`. The folder name
   *is* the service id (`api("your-service")`), lowercase, hyphens allowed.

3. **Write the manifest** — a compact OpenAPI 3.0 document. The rules CI enforces:

   | Rule | Why |
   |---|---|---|
   | `openapi: "3.0.0"` | the resolver's only supported version |
   | `info.title` | shown on the catalogue page |
   | `servers[0].url`, **https**, public host | the runtime SSRF guard rejects private/loopback/metadata targets; a `{template}` host is allowed (user-supplied, e.g. `{subdomain}.yourapp.com`) |
   | `paths` non-empty, every operation has a unique `operationId` | `operationId` becomes the callable: `plugin.<operationId>(...)` |
   | `operationId` a valid identifier (`[A-Za-z][A-Za-z0-9_]*`) | it's used as a Python attribute name |
   | `x-catalog.id` = folder name, `x-catalog.label`, `x-catalog.category` | discovery + the catalogue page |

   `x-catalog` fields: `id`, `label`, `category`, `icon` (Simple Icons slug),
   `aliases` (search synonyms), `needsConnection` (true unless the API is open),
   `scope` (`verified`), `featured`, `specSource` (where the spec came from —
   provenance is mandatory), `needsHost: true` if the server URL is templated,
   `lastVerified` (set by CI on merge — don't set it yourself).

4. **Check it** —

   ```sh
   npm run validate   # your manifest + the whole catalogue
   node scripts/smoke.mjs
   ```

5. **Open the PR.** CI re-runs validate + smoke, stamps `lastVerified`, and the
   entry goes live. That's the whole process — no code, no review bottleneck
   beyond a human glance at the manifest.

## A worked example

`services/uptimekuma/service.json`:

```json
{
  "openapi": "3.0.0",
  "info": { "title": "Uptime Kuma", "version": "1.0.0" },
  "servers": [{ "url": "https://{host}" }],
  "components": { "securitySchemes": { "bearer": { "type": "http", "scheme": "bearer" } } },
  "security": [{ "bearer": [] }],
  "paths": {
    "/monitor/?tag={tag}": {
      "get": {
        "operationId": "listMonitors",
        "summary": "List monitors",
        "parameters": [
          { "name": "tag", "in": "query", "schema": { "type": "string" } }
        ],
        "responses": { "200": { "description": "OK" } }
      }
    }
  },
  "x-catalog": {
    "id": "uptimekuma",
    "label": "Uptime Kuma",
    "category": "Developer",
    "icon": "uptimekuma",
    "aliases": ["uptime-kuma"],
    "needsConnection": true,
    "scope": "verified",
    "featured": false,
    "specSource": "https://raw.githubusercontent.com/louislam/uptime-kuma/master/...",
    "needsHost": true
  }
}
```

Then `api("uptimekuma").listMonitors(tag="prod")` — the resolver builds the
callable from this file alone.

## What CI does (and doesn't) do

- **Does:** validate every manifest (shape, ids, https/public hosts, unique
  operationIds), smoke-test that the six documented example operations still
  resolve, stamp `lastVerified` on merged entries.
- **Doesn't:** call your API. The catalogue never holds credentials and never
  executes your spec — `api()` generates the call at the user's runtime, with
  the user's token from their environment. A manifest is data, not code.

## Scope: verified vs stub

- `verified` — a manifest that `api()` can resolve today.
- `stub` — the service is in the vocabulary (435 providers) but has no inline
  spec yet (its spec is fetched at runtime, or it's user-hosted). Stubs appear
  on the catalogue page as "spec pending — PR welcome". Promoting a stub to
  verified is exactly the PR above.

## Where the seed comes from

The initial 126 specs were seeded from Circuitry's hand-authored compact specs
(`scripts/seed-specs.ts`) and the live 435-provider vocabulary
(`src/lib/front-door/integrations.generated.ts`). Re-seed with
`npx tsx scripts/seed.ts --circuitry ../circuitry` — existing folders are never
overwritten, so hand-authored entries survive.
