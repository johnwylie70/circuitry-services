# Circuitry services catalogue

The open service catalogue behind [CircuitFlow](https://github.com/johnwylie70/CircuitFlow)'s
`api("service")` — **435 services; 126 exported with specs, the rest being
harvested from the live catalog.** One folder per service: a compact OpenAPI
manifest, its auth scheme, and metadata.
Plain data, no code — CI checks every manifest, and `api()` generates the callable
from the file alone.

Part of the [Circuitry](https://github.com/johnwylie70/Circuitry) ecosystem —
the same catalogue feeds [Circuitry Studio's integrations gallery](https://www.circuitry.dev/docs/plugins)
and the [Service Connectors docs](https://www.circuitry.dev/docs/circuitflow/services).

```python
from circuitflow import api

sheets = api("google-sheets", token_env="GOOGLE_TOKEN")
sheets.appendRow(spreadsheetId="abc123", range="Sheet1!A:C",
                 valueInputOption="RAW", body={"values": [["Done"]]})
```

## Layout

```
services/<id>/service.json   canonical manifest (OpenAPI 3.0 + x-catalog metadata)
services/<id>/meta.json      stub — vocabulary-only, spec pending
dist/<id>.json               published flat manifests (what api() resolves)
dist/index.json              the search index (id, label, category, ops, hash)
index.html                   the generated catalogue page
scripts/seed.ts              seed from Circuitry's specs + vocabulary (one-shot)
scripts/validate.mjs         the manifest contract
scripts/smoke.mjs            CI smoke — promised operations resolve
scripts/build.mjs            dist/ + index.json + index.html
```

## Use it

Point CircuitFlow at the published manifests — no network, no cache warm-up:

```sh
export CIRCUITFLOW_SERVICES_DIR=/path/to/circuitry-services/dist
```

Or let the resolver fetch from a CDN (set `CIRCUITFLOW_SERVICES_CDN` to the
raw-github base). Manifests are content-addressed: a pinned `name@version` never
silently changes.

## Add a service

A 15-minute PR — one `service.json`, CI checks it. Full guide in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Status

- 435 providers: 126 exported with specs; 309 awaiting export from the live
  catalog (they have specs there — the aggregator harvests them); 41 with
  templated hosts (`needsHost` — user-supplied, e.g. `{subdomain}.myshopify.com`).
- A service that isn't in the live catalog at all is added by PR — see
  CONTRIBUTING.
- Every manifest: https + public host (or templated), unique `operationId`s,
  `x-catalog` metadata with provenance.
- `lastVerified` is stamped by CI on merge.

## License

Specs and metadata (`services/`, `dist/`, `index.html`) are **CC0-1.0** — they
describe public REST APIs and carry no vendor code. Scripts and CI are
**MIT** (see [LICENSE](LICENSE)).
