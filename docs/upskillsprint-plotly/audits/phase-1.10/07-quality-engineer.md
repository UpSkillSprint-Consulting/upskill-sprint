# ADP audit 07 — Quality Engineer

Independent AI reviewer. Reviewed Phase 1.10 checkpoint `a2efb133` and provider/test corrections made after the checkpoint.

| Requirement | Re-verification |
|---|---|
| Structured input and row scope | Worker checks all rows, source range, stable IDs, typed masks, and classified Explorer filters. The same rows and IDs are obtained at multiple page sizes. |
| Exclusion and accounting | SQL results verify 64 complete missingness patterns on three aligned records. The worker confirms source-scope balance, exclusive primary reason totals, and the distinction between missing grouping and optional annotation. |
| Source and temporal integrity | A real edit and rename preserve the original and new pinned results even after changing the active dataset. Five real prepare transformations verify selection lineage down to the individual source position and check unchanged input values. |
| Subgroup and ordering | Stable tie handling and exact primary/secondary order agree with independent SQL. Fixed membership precedes exclusion. Typed explicit group runs remain separate across stages. |
| Lifecycle and boundaries | The provider tests check cancellation, late acknowledgement cleanup, released and deleted handles, row limits, and column slicing. |

**Finding ADP-REF-03, low, corrected.** An assertion failure in the first draft of a derived test could leave a prepared handle live and obscure later failures with a secondary resource-limit error. Per-case teardown now releases every live handle, including when an assertion fails. The historical replay explicitly retains the supported three handles for the version-persistence check and releases them afterward.

**Disposition.** Independent case review complete with local exact and numerical checks. Hosted exact-head status, browser qualification and full current-main regression are tracked in the engineering acceptance record.
