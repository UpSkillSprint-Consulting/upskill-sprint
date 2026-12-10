# Phase 1.11 audit 11 — Privacy and Data Governance Specialist

## Independent candidate recheck

Independent AI audit context `final_audits` reviewed candidate `0e37d8ac044bd788853589cd952a092c35351af4` without authoring the implementation. Application consent and dataflow controls accepted in the inspected scope. Production privacy, backups and provider logging stay under activation review. [Provenance, inspected sources, test evidence and disposition](FINAL-SPECIALIST-REVIEW.md#11-privacy-and-governance-specialist)

## Historical closure evidence for the application revision

Application revision `37fe226c333c476723bbf1da9e947ced704903f9`. The original reviewer and earlier findings are preserved below. [PR evidence and reviewer scope](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7571681685).

Separate review inspected local and cloud consent and ownership. The isolated run verified cleanup, restored the original token lifetime and revoked the temporary operator token. Provider backup retention, operational data handling and activation remain owner review items.

Reviewer type: cloud implementation-author review with a separate inspection of local/portable persistence defaults. Baseline main `668e5663e6b3d40069c45c2ec20983eea51ff272`.

- Scope and criteria. Data minimization, independent local and cloud consent, account restrictions, retention, export disclosures and cleanup. Reviewed `workspace-cloud-storage.mjs`, `workspace-local-storage.mjs`, `workspace-persistence-view.mjs`, and the cloud migration.
- Evidence. Cloud writes require a separate consent gate before hashing and upload. Revoking active consent prevents subsequent parts and discards an unpublished stage where the verified account still has access. Current plus two prior cloud revisions, 24-hour abandoned stages, 30-day deletion tombstones, owner quotas, and cascade deletion are documented and implemented. Account-role changes deny reads and writes. Evidence artifacts report synthetic outcomes and sizes, without dataset payload, token, or real account data.
- Finding. Advisory. Browser storage and exported files have no application-level encryption. Browser account scoping protects normal application routing but does not provide device-level confidentiality. Hosted provider encryption and backups need owner validation before activation.
- Disposition. Cloud is separately gated. Provider-hosted environment confirmation and human privacy and security review remain external.

## Independent privacy and governance review

Browser-local raw payload writes require an enabled, verified storage session. Withdrawal aborts eligible in-flight writes and leaves prior committed data available. IndexedDB records use account-scoped application keys; a same-origin script or a person with device access remains outside that confidentiality guarantee. The cloud adapter requires separate consent and the server records only workspace ownership and storage metadata relevant to each revision. Synthetic fixtures were used for database and browser evidence.

Local committed copies survive application sign-out and consent withdrawal. Revision retention, explicit deletion, browser eviction, and site-data clearing determine their availability. The cloud design retains up to three committed revisions and expires orphaned stages after 24 hours when cleanup runs. The hosted cleanup schedule and backup retention are still external activation dependencies. The initial SQL tombstone ceiling could block deletion. A reserved-capacity regression now confirms that committed workspaces can still be deleted at that boundary. See the [database findings](03-backend-and-database-engineer.md).
