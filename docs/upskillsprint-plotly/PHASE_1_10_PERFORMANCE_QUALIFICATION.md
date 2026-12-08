# Phase 1.10 performance qualification

Five inherited shapes span 10,000 × 10 to 500,000 × 10 and 2,500 × 2,000. Chromium and WebKit run three trials for each workload. Gates are 15 seconds for exact preparation, 1.5 seconds for individual page, plan and release operations, two seconds for cancellation, one second for the main-thread timer gap, and 256 KiB per response. Linux samples process-tree PSS separately from worker logical accounting. Final measurements belong to the candidate workflow artifact.
