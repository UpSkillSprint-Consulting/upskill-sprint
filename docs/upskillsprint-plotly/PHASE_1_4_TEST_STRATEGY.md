# Phase 1.4 test strategy

Run native tests from the repository root with `node --test "tests/pyplot-*.test.js"`. With the repository's pinned Playwright and browser builds, run `node scripts/pyplot-browser-smoke.mjs` and `node scripts/benchmark-pyplot-explorer.mjs`.

| Requirement | Verification |
|---|---|
| EX-01 | Verify 80-row and 12-column payload limits, scroll windows, horizontal navigation, source IDs, roving row focus, narrow viewport containment and cached tiles. |
| EX-02 | Verify stable ties, null ordering, visible ISO search, no-match recovery, status filtering and stale scroll offsets after a query change. |
| EX-03 | Verify exact scalars and signed zero, prior-version preservation, row identity, failed or cancelled mutation, repeated edits within existing budgets and conflict handling. |
| EX-04 | Verify metadata-only revision for declared type, accepted type names and stale version rejection. |
| EX-05 | Verify dataset dimensions and column counts for valid, missing, blank and invalid values, plus source-typed extrema against hand-computed fixtures including numeric extremes. |
| EX-06 | Verify controller and worker operation allowlists, simulated role revocation, literal text rendering, bounded full-cell reads and worker cancellation. Run the existing Phase 1.3 production-denial and registry gates. |
| EX-07 | Exercise actual Chromium/WebKit workers, narrow/mobile layout, native table semantics and keyboard actions. Live screen-reader behavior is outside the automated evidence. |
| EX-08 | Revisit a previous cached tile and verify zero extra authorization RPCs. Verify account/role changes clear displayed results. The original 100 distinct-request TTL target remains a separate policy item. |
| EX-09 | Run the five required workflows, retain candidate-specific artifacts, and review the full comparator at fetched current main. Run the 16 specialist review passes and reconcile findings. |

The explorer benchmark uses 10k×4, 50k×8, 100k×12, 500k×10 and 2,500×2,000 valid numeric data. Each engine measures seeding, a first tile, three cold sort/search and profile cycles, indexed tile reuse, cancellation and maximum main-thread gap. A case fails above 10 seconds per cold operation, one second for cancellation or main-thread gap, or one second for an indexed tile. These are qualification ceilings, not interactive latency promises. Hosted Linux records sampled whole-browser PSS before queries, during operations and after worker close. The Phase 1.3 five-million-cell gates remain separate.
