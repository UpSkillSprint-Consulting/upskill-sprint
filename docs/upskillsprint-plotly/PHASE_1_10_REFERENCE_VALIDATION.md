# Phase 1.10 reference validation

Run `node --test tests/pyplot-analysis-reference.test.js`. Golden fixtures originate from independent SQLite and Base R calculations, using portable synthetic data. Results cover exact inclusion and exclusion, pair identity, compound categories, ordered ties, pre-exclusion subgroup assignment, frequencies, weights, count limits, pinned results, and bounded chunk stitching. No production data was used.
