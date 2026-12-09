# Quality engineering review

Reviewer was an implementation author. Independent QA acceptance remains pending.

The local native run passed 698 tests after restoring access to the existing dependency installation. Coverage includes rejection of corrupted frames, invalid graphs, unsupported schema versions, and cancelled restoration. Workspace tests compare signed zero, pin identity, retained revision values, and lineage after a round trip.

Portable coverage now includes version 1 envelope normalization and confirmation that the input file bytes are unchanged. Hosted authenticated journeys, exact-head CI, and browser restart outside the same Playwright context still need separate evidence.
