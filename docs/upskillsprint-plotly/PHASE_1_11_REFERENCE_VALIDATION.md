# Phase 1.11 independent reference validation

An independent AI reviewer qualified the native reference cases for WP-11 §§75–78 and WP-19 §§149–151. The tests use Node 24.22.3 and SQLite 3.54.1 locally. Every scenario opens a fresh worker registry, prepares a configured analysis, captures a complete portable workspace, restores it into a second registry and prepares the restored configuration. The original and restored results use different page sizes and are compared as logical rows, columns, assignments, groups, aggregates, ordering and diagnostics.

SQLite independently calculates the expected values from literal synthetic source rows. It never reads production provider outputs when constructing expectations. A small binary reader uses Node buffers and SHA-256 to verify the documented portable file framing, exact dependency pin, saved configuration, manifest digest, individual frame digests and archive length. SHA-256 checks integrity.

| Synthetic domain | Preserved configuration | Independent verification |
| --- | --- | --- |
| Finance | Source range, historical dataset pin, correlation schema, pairwise and listwise policies | SQL filters and compares exact paired positions, excludes an out-of-scope record and calculates centered Pearson moments. The existing profiler consumes the restored pairs and matches the SQLite coefficient. A later cell edit is present in the current revision and absent from the restored historical result. |
| Retail | Histogram measurement, group, frequency, preserved missing group, first-occurrence group order and grouped aggregations | SQL calculates group membership, physical count, sum, mean, extrema, total frequency, weighted sum and weighted mean. A null group and the literal category `Missing` have separate identities. |
| Healthcare operations | Analytical weight, response and predictor, and an explicit stable row-ID scope | SQL confirms the eligible rows and aligned weight values, retained zero weight, missing and invalid weight exclusions, total weight, weighted sum and weighted mean. |
| Manufacturing | Column ordering, fixed subgroup size, stage role and stage-constrained assignment | SQL window functions verify source and eligible subgroup sizes, stable ties, ordered row IDs, stage association and incomplete subgroups. |

Structural assertions use exact equality. The numerical check uses absolute tolerance `1e-12` plus relative tolerance `4e-15` for non-integer metrics. Exact counts and row identity receive no numerical tolerance. The repeat capture has the same manifest fingerprint for these controlled fixtures. The equivalence criterion is the same analytical result and stable references.

Run from the repository root:

```text
node --test tests/pyplot-workspace-reference.test.js tests/pyplot-workspace-persistence.test.js
```

The combined local run passed eight tests, including four independent reference cases and the separate corruption, migration, and multi-parent lineage checks. The financial case tests both completeness policies, for five complete provider restoration cycles across the four domains. The reference worker explicitly enables portable import in an isolated fixture. Browser persistence, hosted qualification and cloud activation use separate evidence. [Portable file format](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md)

## Additional synthetic families

The implementation author extended the same independent SQLite oracle to marketing conversion rates, mining event spacing and exposure, engineering factor/response pairings with units and blocks, and seasonal environmental observations with detection limits. These four fixtures also validate the archive independently before preparing the restored data. All eight reference tests passed on Windows with Node 24.22.3. Independent specialist review of the four new tests is pending.
