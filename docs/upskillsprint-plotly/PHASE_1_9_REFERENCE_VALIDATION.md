# Phase 1.9 independent reference validation

Base R 4.6.1 generated the expected selection plans and eligible source positions from synthetic fixtures. SQLite 3.54.1 independently checked pairing identity and order using relational joins and eligibility using grouped observation states. The Node test adapter mapped fixture keys to registry-issued column IDs and submitted the same inputs through the PyPlot worker.

| Verification | Coverage | Result |
| --- | --- | --- |
| Worker pairing | 59 cases, including 2,003 ordered pairs, 9 rejections, and 36 seeded permutations | 2,175 comparisons passed |
| Worker eligibility | 18 cases and 22 eligible/excluded pair summaries, including aligned and overlapping exclusions | 333 comparisons passed |
| Worker role constraints | 7 cases covering analytical weight, frequency, sample size, defective units, defects, exposure, and temporal order | 41 comparisons passed |
| SQLite cross-check | Accepted non-custom plans and exact eligibility, including zero-based aligned source positions | 2,159 comparisons passed |

## Semantics exercised

- Cartesian pairings use X-major order. Corresponding and custom plans preserve supplied order. Symmetric pairings contain one orientation of each unordered pair. Cases cover blank axes, cardinality mismatch, repeated assignments and custom pairs, unassigned custom references, a self-pair, case-sensitive and canonically distinct Unicode fixture keys, and exact cap boundaries at 256 pairs. The 272-pair rectangular and 276-pair symmetric requests return no partial pairs.
- Pairwise eligibility uses the two paired variables and the applicable selected companion roles. Listwise eligibility uses the entire selection. The marketing case exercises selected grouping with mixed missing cells. The finance account case contrasts a missing tooltip under the two policies. An environmental fixture assigns an exclusive reason in this order: censored, invalid, unresolved, missing. It reports one eligible row and seven exclusions, distributed 2, 2, 1, and 2 across those reasons.
- Synthetic datasets cover marketing, finance, manufacturing, mining, healthcare operations, retail, engineering, and environmental monitoring. Edge cases include an empty source, all rows excluded, duplicate display labels, 2,000 columns, 512 distinct groups, a historical version pinned before a rename, and a dataset produced by a real transformation. Worker serialization and restoration preserve each selection and its diagnostics.
- Constraint examples cover negative analytical weights, negative and fractional frequencies, zero sample size, defective units above sample size, and zero and negative exposure. A defect-count example verifies that individual defects may exceed the number of units inspected. The finance reference has one duplicate date, one chronological decrease in source order, one unresolved date, and one missing date. Worker assertions compare all four counts and the two warnings for temporal order.

Aligned row positions are stored only in the synthetic reference fixture. The worker test compares bounded summary diagnostics. The evidence covers Phase 1.9 role selection, pairing, bounded eligibility, and specification round-tripping. Full Analysis Data Provider qualification remains outside that scope.

## Reproduce

From the repository root, using Base R 4.6.1 and Node.js 24.22.3:

```powershell
$env:LC_ALL = 'C'
Rscript scripts/pyplot-variable-reference/generate.R tests/fixtures/pyplot-reference/phase19-r.json
Get-FileHash tests/fixtures/pyplot-reference/phase19-r.json
node --experimental-sqlite scripts/pyplot-variable-reference/verify-sqlite.mjs
node --test tests/pyplot-variable-reference.test.js
```

The fixture uses seed `190162`. Its SHA-256 for LF line endings is `7f932d304336565a7d529a6c7d2f392334a12992fc3283d6828c849657e45f67`.
