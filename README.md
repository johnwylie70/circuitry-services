# CircuitFlow provider catalogue

![providers](https://img.shields.io/badge/providers-438-2563eb)
![operations](https://img.shields.io/badge/operations-5%2C527-16a34a)
![code: MIT](https://img.shields.io/badge/code-MIT-blue)
![data: CC0](https://img.shields.io/badge/data-CC0-lightgrey)

The open provider catalogue behind [CircuitFlow](https://github.com/johnwylie70/CircuitFlow)'s
`api("service")` — **438 providers, 5,527 operations, every one with a full
OpenAPI spec.** **[Browse & search the catalogue →](index.html)** One folder per
provider: a compact OpenAPI manifest, its auth scheme, and metadata.
Plain data, no code — CI checks every manifest, and `api()` generates the callable
from the file alone.

```python
from circuitflow import api

sheets = api("google-sheets", token_env="GOOGLE_TOKEN")
sheets.appendRow(spreadsheetId="abc123", range="Sheet1!A:C",
                 valueInputOption="RAW", body={"values": [["Done"]]})
```

## Use it

CircuitFlow resolves providers from the published catalogue — set
`CIRCUITFLOW_SERVICES_CDN` to the raw-github base and the resolver fetches on
demand. Manifests are content-addressed: a pinned `name@version` never silently
changes.

For local development and testing, point `CIRCUITFLOW_SERVICES_DIR` at a
checkout's `dist/` (no network, no warm-up).

## Add a provider

A 15-minute PR — one `service.json`, CI checks it. Full guide in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Status

- 438 providers, 5,527 operations — every provider ships a full spec.
- Every manifest: https + public host (or templated — `needsHost` for
  user-supplied hosts like `{subdomain}.myshopify.com`), unique `operationId`s,
  `x-catalog` metadata with provenance.
- `lastVerified` is stamped by CI on merge.
- New providers land by PR — see CONTRIBUTING.

## License

Specs and metadata (`services/`, `dist/`, `index.html`) are **CC0-1.0** — they
describe public REST APIs and carry no vendor code. Scripts and CI are
**MIT** (see [LICENSE](LICENSE)).

## CircuitFlow & Circuitry

This catalogue is the endpoint library for a visual-to-code agent toolchain:

- **[CircuitFlow](https://github.com/johnwylie70/CircuitFlow)** — the plain-Python
  workflow & agent runtime. `api("service")` resolves a provider here into a Plugin
  whose operations are attribute calls — no per-endpoint glue code.
- **[Circuitry](https://github.com/johnwylie70/Circuitry)** — the visual studio /
  IDE ([circuitry.dev](https://www.circuitry.dev)) where you design agentic
  workflows by dragging providers and API-call nodes onto a canvas. Circuitry
  generates the Python for you: CircuitFlow code that makes `api(...)` calls to any
  endpoint in this library, by name. Design the agent visually; run it as plain
  Python against these providers.