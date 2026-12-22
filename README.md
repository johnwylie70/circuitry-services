# Circuitry services catalogue

![services](https://img.shields.io/badge/services-435-2563eb)
![full specs](https://img.shields.io/badge/full_specs-126-16a34a)
![code: MIT](https://img.shields.io/badge/code-MIT-blue)
![data: CC0](https://img.shields.io/badge/data-CC0-lightgrey)

The open service catalogue behind [CircuitFlow](https://github.com/johnwylie70/CircuitFlow)'s
`api("service")` — **435 services catalogued, 126 shipping full OpenAPI specs.**
One folder per service: a compact OpenAPI manifest, its auth scheme, and metadata.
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
services/<id>/meta.json      metadata-only entry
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

- 435 services catalogued; 126 ship full specs.
- Every spec'd manifest: https + public host (or templated — `needsHost` for
  user-supplied hosts like `{subdomain}.myshopify.com`), unique `operationId`s,
  `x-catalog` metadata with provenance.
- `lastVerified` is stamped by CI on merge.
- New services land by PR — see CONTRIBUTING.

## License

Specs and metadata (`services/`, `dist/`, `index.html`) are **CC0-1.0** — they
describe public REST APIs and carry no vendor code. Scripts and CI are
**MIT** (see [LICENSE](LICENSE)).
