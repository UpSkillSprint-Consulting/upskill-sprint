# Data integrity

Review revision: Phase 1.4 implementation working tree on base `f3d11228`, before the first feature commit. The final candidate evidence is linked from the acceptance report. This was an AI technical review.

Files and scope: explorer-values, column-store, dataset.

Method and tests: Contract agent reproduced textarea line-ending normalization and checked immutable source and prior-version reads.

Finding and action: EX-AUD-04: Saving unchanged text could normalize line endings. Keep the exact original when the editor value is unchanged. Earlier row views are rebuilt against the correct immutable store.

Disposition and evidence: Native pinned-version tests and browser original-value checks.
