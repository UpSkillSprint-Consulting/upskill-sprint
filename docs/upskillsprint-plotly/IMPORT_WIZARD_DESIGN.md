# Universal Data Import Wizard — Phase 1.2 design

## Scope
Seven source categories: Excel, CSV, TSV, JSON, clipboard, manual, sample. Excel location modes: worksheet, structured table, named range, custom cell range. File parsing, workbook inspection, actual file selection and registration activation are deferred to Phase 1.3 and the mandatory authorization gate. No remote file fetching or execution of spreadsheet formulas/macros.

## Seven steps
1. Source: choose a source type, no file contents read.
2. Location: choose a source-specific opaque reference and human-readable label. Excel location modes are explicit; adapters resolve actual sheet/table/range later.
3. Preview: bounded 50 rows / 10,000 displayed cells / 100,000 text units, whichever binds first; total dimensions separately reported; never silently truncate the full import. Preview is not a dataset snapshot.
4. Configure: dataset name, header setting, per-column declared type; delimiter, encoding, missing tokens, locale and temporal settings reserved for parser-specific configuration contract in 1.3.
5. Validate: errors block progression; warnings displayed and eventually require explicit acknowledgement before commit. No implicit coercion.
6. Import: disabled placeholder in this phase. Future authorized orchestration uses stable registration key per unchanged normalized input, AbortController, atomic worker registration, and status reconciliation inside same epoch. Never auto-retry unknown mutations.
7. Summary: future confirmed registration metadata, dimensions and return-to-workspace action. Never show success on speculative outcome.

## State and lifecycle
Controller is DOM-independent and in-memory. Forward navigation requires completed current step; back preserves valid selections. Changed source/location/config clears dependent states. Async preview/validation tokens carry generation and AbortSignal; stale completions cannot update state. Cancel task aborts staged operation; restart clears wizard only. Authorization lock aborts task and clears wizard draft; existing worker datasets follow separate session suspension/revocation policy. Controller holds bounded preview only, never full input file or normalized dataset. Source references are local opaque identifiers, not paths or URLs. No consumer calls worker or registry directly; use modern workspace facade in future authorized orchestration.

## UI acceptance
Use semantic headings, labelled native controls, source cards operable by keyboard, step indicator with aria-current=step, focus heading on transition, accessible status/errors, responsive single-column at narrow widths, theme-compatible colors, no horizontal overflow except bounded table scroll. Explicit disabled import notice, no fake success, no live parsing in shell. Add state, DOM and real browser tests. Screen-reader and live account matrix remain outstanding. All preview data in development tests is synthetic.

## Open decisions
Exact parser libraries and file-size budgets, missing-token rules, date/locale policy, source-specific options, warning acknowledgement and progress events require Phase 1.3 contracts. The controller is deliberately not an authorization boundary. Import activation requires owner approval and live registered/premium/special denial evidence.
