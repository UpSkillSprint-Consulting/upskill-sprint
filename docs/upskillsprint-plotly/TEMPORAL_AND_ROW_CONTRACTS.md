# Phase 1.1b — Temporal, observation order and lineage contracts

Status: temporal implementation candidate; observation and lineage designs for subsequent implementation. No production statistics or parser implementation is included.

## Temporal scalars (P1-04)

| Declared type | Canonical scalar | Domain |
|---|---|---|
| date | Integer days since 1970-01-01 | ±100,000,000 days |
| time | Integer milliseconds since midnight | 0 to 86,399,999 |
| datetime | Integer UTC milliseconds since Unix epoch | ±8,640,000,000,000,000 ms |
| duration | Signed integer elapsed milliseconds | JavaScript safe integer range |

Null remains missing; empty string remains blank. Other values are invalid unless canonical for their declared type. Raw imported cells are retained; validation does not silently coerce. Numeric projections reject temporal columns unless an explicit future temporal conversion/analysis operation is selected. Temporal metadata records canonical encoding, optional original format and precision, and datetime display/source time zone (default UTC). The zone does not reinterpret the stored instant. Precision is descriptive, not automatic rounding.

Strict ISO date/time/offset datetime helpers and integer Excel date-system conversion are implemented as parser building blocks. Excel 1900 serial 60 is rejected, not repaired. Fractional serials, locale detection, timezone-free wall time, DST gap/fold resolution and source-cell provenance are parser responsibilities in 1.3. A parser must explicitly resolve ambiguous times or mark them invalid, never use the host timezone silently. Offset-bearing strings distinguish repeated DST times but do not validate offsets against an IANA zone. No leap-second or sub-millisecond support. Record unsupported source values and retain raw tokens for later correction.

## Observation-order design (P2-03)

Each dataset version has an immutable ingestion sequence, represented internally by zero-based source row index plus stable row ID. Display sorting/filtering is a view operation and never mutates sequence. Analysis specifications must pin dataset version and explicitly identify an ordering mode: ingestion, or ordered keys (column IDs, direction, tie rule). Ties use original order unless the method requires unique timestamps; missing or invalid ordering keys must error or be explicitly excluded. Preserve paired observations through every ordering operation.

A separate versioned row-state overlay identifies exclusions with nonempty reason, optional author, UTC timestamp and scope (dataset preparation or analysis only). User exclusion is not deletion. Annotations do not change values. Stage and subgroup assignments are explicit analysis roles or versioned assignments, never inferred from adjacency alone. Analysis outputs record original sequence, included sequence, all exclusion reasons, subgroup/stage boundaries and data/overlay versions. For moving ranges and rare-event charts, the method must explicitly define whether exclusions break adjacency and whether exposure/time gaps remain; no universal bridging rule.

Example: ingestion [A:410, B:380, C:425] remains A,B,C for an I-MR chart even when the explorer displays B,A,C. A manually excluded B retains identity and reason; whether A and C are adjacent for a moving range requires the analysis-specific policy.

## Lineage design (P2-02)

Each derived dataset records operation, parent dataset/version pins and a row/column provenance relation. One-to-one duplicates/subsets may use compact integer parent-row index maps; joins and aggregations require one-to-many or many-to-many relations, including unmatched records. Stable public row IDs are not physical storage addresses. Raw source references include sheet/table/range and source row coordinates when available. New derived IDs are legitimate only when mapping to parent identity is preserved. Parent deletion is blocked while a dependent derived dataset exists unless a future explicit, auditable tombstone/cascade policy is implemented. Version compaction must preserve all referenced versions and reproducibility.

Duplicate provenance, dependency guards, operation enum and row-state implementations remain open. Do not expose storage arrays as public analytical contracts. Integer row indices, typed buffers and alternative storage must be benchmarked before changing representation.

## Acceptance gates

- Temporal classification and strict parsing boundary tests, metadata versioning and historical data integrity.
- Later row-state implementation: view sorting cannot change analysis order; invalid ordering keys and ties are explicit; exclusions retain identity and reason; SPC fixtures verify adjacency and stage rules.
- Later lineage implementation: every duplicate/subset row maps to pinned source identity; parent deletion is blocked; multi-parent transformations preserve all source references.
- Before 1.2: accept these contracts and finish storage API and resource safety review. Actual SPC algorithms, transformation UI and parsers remain later milestones.
