# CircuitFlow provider catalogue

![providers](https://img.shields.io/badge/providers-435-2563eb)
![operations](https://img.shields.io/badge/operations-5%2C428-16a34a)
![code: MIT](https://img.shields.io/badge/code-MIT-blue)
![data: CC0](https://img.shields.io/badge/data-CC0-lightgrey)

The open provider catalogue behind [CircuitFlow](https://github.com/johnwylie70/CircuitFlow)'s
`api("service")` — **435 providers, 5,428 operations, every one with a full
OpenAPI spec.** One folder per provider: a compact OpenAPI manifest, its auth
scheme, and metadata.
Plain data, no code — CI checks every manifest, and `api()` generates the callable
from the file alone.

```python
from circuitflow import api

sheets = api("google-sheets", token_env="GOOGLE_TOKEN")
sheets.appendRow(spreadsheetId="abc123", range="Sheet1!A:C",
                 valueInputOption="RAW", body={"values": [["Done"]]})
```

## Layout

```
services/<id>/service.json   canonical manifest (OpenAPI 3.0 + x-catalog metadata)
dist/<id>.json               published flat manifests (what api() resolves)
dist/index.json              the search index (id, label, category, ops, hash)
index.html                   the generated catalogue page
scripts/seed.ts              seed the curated set from Circuitry's specs (one-shot)
scripts/export-from-plugins.mjs  export the rest from the live plugins table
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

## Add a provider

A 15-minute PR — one `service.json`, CI checks it. Full guide in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Status

- 435 providers, 5,428 operations — every provider ships a full spec.
- Every manifest: https + public host (or templated — `needsHost` for
  user-supplied hosts like `{subdomain}.myshopify.com`), unique `operationId`s,
  `x-catalog` metadata with provenance.
- `lastVerified` is stamped by CI on merge.
- New providers land by PR — see CONTRIBUTING.

## License

Specs and metadata (`services/`, `dist/`, `index.html`) are **CC0-1.0** — they
describe public REST APIs and carry no vendor code. Scripts and CI are
**MIT** (see [LICENSE](LICENSE)).
