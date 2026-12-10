# Recovery and migration

An interrupted save keeps the previous revision available. For local recovery, open revision history and choose a retained version. The worker validates the archive and configuration before replacing the active working data. Integrity failures leave the live workspace available.

Reload after a worker failure and reopen the committed workspace after granting browser-local consent again. The recovery tests exercise worker loss, a storage quota failure, and a transaction abort after a partial chunk write. The cloud retry tests exercise disconnect and native Blob read failures while withholding unfinished stages from normal reads.

Version 1 manifests use a kind field and carry no explicit dependency list. The reader normalizes the envelope to the current schema, checks the resulting graph and configuration, and leaves the original bytes intact. Opening a newer unsupported version returns an unsupported-version error. A newly captured archive uses the current version.

[Portable format](PHASE_1_11_PORTABLE_WORKSPACE_FORMAT.md)
