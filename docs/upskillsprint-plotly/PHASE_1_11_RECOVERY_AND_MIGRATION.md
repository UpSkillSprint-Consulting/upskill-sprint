# Recovery and migration

An interrupted save keeps the previous revision available. For local recovery, open revision history and choose a retained version. The worker validates the archive and configuration before replacing the active working data. Integrity failures leave the live workspace available.

Version 1 manifests use a kind field and carry no explicit dependency list. The reader normalizes the envelope to the current schema, checks the resulting graph and configuration, and leaves the original bytes intact. Opening a newer unsupported version returns an unsupported-version error. A newly captured archive uses the current version.

[Portable format](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md)
