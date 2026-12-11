# Storage adapter contract

Local actions expose enable, withdraw, estimate, list, history, get, save, rename, duplicate, and remove. A write to an existing workspace carries its expected revision. Save, rename, and duplicate include a request ID for safe retry. The adapter scopes records to an authenticated owner and returns a committed workspace and revision after the transaction completes. Writes require session-scoped consent.

The cloud adapter initiates an owned transaction, uploads digest-checked chunks, and commits with a revision precondition. The server verifies activation, entitlement, consent, and ownership. Recoverable interrupted attempts retain the last committed revision. Consumers present typed failure codes and preserve the live workspace on failure.

[Local persistence](PHASE_1_11_LOCAL_PERSISTENCE.md) · [Cloud persistence](PHASE_1_11_CLOUD_PERSISTENCE.md)
