# Phase 1.10 projection and identity

Resolve one dataset ID and one immutable version, using registry column and row identities. The provider supports all rows, an explicit source range, unique stable row IDs, a binary typed mask, and the Data Explorer's allowlisted state predicate. Explicit ID sets preserve registry source order unless a registered column-order policy applies. A range starts at a zero-based source offset. Page rows return source positions as one-based values. Historical versions remain readable through live handles until release, expiry or deletion of the dataset.
