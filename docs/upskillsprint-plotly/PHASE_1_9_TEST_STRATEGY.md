# Phase 1.9 test strategy

Native worker tests cover immutable pins, ordered pairs, bounded search, assignment compatibility, cancellation, forged fields, metadata, weights and time. The R and SQLite fixture verifies independent exact pairing and aligned eligibility cases. Existing native tests remain in their normal CI glob. The browser smoke fixture covers the integrated view and same worker transport. The Linux benchmark verifies all five established input shapes. Confirm full regression against current main and the exact candidate, including missing, new and changed tests.
