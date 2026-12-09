# Quality engineering review

Reviewer was an implementation author. Independent QA acceptance remains pending.

The local native run passed 698 tests after restoring access to the existing dependency installation. Coverage includes rejection of corrupted frames, invalid graphs, unsupported schema versions, and cancelled restoration. Workspace tests compare signed zero, pin identity, retained revision values, and lineage after a round trip.

Portable coverage now includes version 1 envelope normalization and confirmation that the input file bytes are unchanged. Hosted authenticated journeys, exact-head CI, and browser restart outside the same Playwright context still need separate evidence.

## Independent quality review

A direct worker probe captured two synthetic datasets with a confirmed Histogram selection, deleted the selected dataset, and attempted capture again with the old selection. The worker correctly rejected the stale reference with `UNKNOWN_DATASET`; capture without that pin preserved the remaining dataset. The original UI had continued to supply the obsolete selection. Code inspection of the remediation confirmed that the managed view invalidates the matching Selector and Provider and clears Explorer if it points at the deleted dataset. A browser acceptance replay should still exercise confirm, delete, save, and reopen in sequence.

Storage commits and staged replacements are separate state transitions. I checked the abort response conditions for read-only versus committing operations and verified that local save publishes only after its IndexedDB transaction completes. This review does not cover the hosted cloud or browser timing gates.
