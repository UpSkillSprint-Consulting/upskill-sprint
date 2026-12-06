# Phase 1.3 parser contract (shared by Excel, CSV/TSV, JSON, clipboard and manual input)

Status: engineering contract for Phase 1.3.2–1.3.6. Parsers run only inside the dedicated ingestion child worker (or Node tests). They never touch the registry, DOM, network or the main thread.

## Flow
Source Blob → parent verifies size + SHA-256 (1.3.1B) → child selects a **fixed allowlisted adapter** by source format → adapter streams **raw cells** for the selected location → `ingest/typing.mjs` applies the validated import configuration (declared types, missing tokens, date system) → `ingest/batch-encoder.mjs` produces columnar protocol batches (≤ batch byte budget) → ACK/backpressure transport → parent stage validates and accounts independently → atomic registry registration if authorization still holds.

## Raw cells (`pyplot/core/ingest/cells.mjs`)
`null` (absent), `string` (exact text; `''` is an explicit empty string), `number` (finite, numeric source token only), `boolean`, `{error}` (spreadsheet error), `{serial,kind}` (Excel date/time-formatted number, serial kept unchanged), `{uncached:true}` (formula without cached value). Parsers do not trim, coerce, evaluate formulas, or guess types.

## Adapter interface
Every adapter module exports:
- `discover(blob, options, {signal, onProgress})` → bounded description: `{format, locations:[…], previews:{[locationId]:{headers|null, rows:[[raw cell]], rowCount, columnCount, truncated}}}`. Preview bound: 50 rows, 10,000 cells, 100,000 text units.
- `read(blob, request, {signal, onProgress, onRow})` → streams the selected location. `onRow(cells)` receives a dense array of raw cells with the selection width (header row excluded when `hasHeaders`). Returns `{rows, columns, headers}`.
`onProgress(bytesConsumed)` reports source bytes (fixed total = Blob size, R130-01). Adapters check `signal` at least every 64 KiB of input and yield to the event loop cooperatively.

## Limits (cumulative; any one fails closed)
Source 50 MiB; expanded ZIP 200 MiB; 10,000 entries; ratio 100:1 at or above 1 MiB; 5,000,000 cells, 500,000 rows, 2,000 columns, 16,000,000 string units, 1,000,000 metadata units (dataset), 80 MiB encoded payload, 1 MiB batch, idle 30 s, overall 300 s, JSON depth 64. Adapter-level structural limits (XML depth 256, 64 attributes per element, 32,767 characters per Excel cell, 1,048,576 × 16,384 sheet grid) are additional.

## Errors
Adapters throw `DataError` with codes `INVALID_SOURCE_DATA` (malformed input, with a short location such as `row 12, column 3` and never echoing more than 64 characters of source text), `UNSUPPORTED_SOURCE` (valid but unsupported feature), `DATASET_LIMIT`, `ABORTED`. Messages must not include file paths, full cell contents or stack traces.
