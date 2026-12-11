# Phase 1.11 audit 10 — Cybersecurity Specialist

## Independent candidate recheck

Independent AI audit context `final_audits` reviewed candidate `0e37d8ac044bd788853589cd952a092c35351af4` without authoring the implementation. In-scope remediations accepted. Live provider operational policy and activation remain outside this scoped security finding closure. [Provenance, inspected sources, test evidence and disposition](FINAL-SPECIALIST-REVIEW.md#10-cybersecurity-specialist)

## Historical closure evidence for the application revision

Application revision `37fe226c333c476723bbf1da9e947ced704903f9`. The original reviewer and earlier findings are preserved below. [PR evidence and reviewer scope](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7571681685).

Separate review examined owner derivation from the trusted Auth context and the private RLS and publication boundaries. The isolated hosted replay verified actual expiry, direct-certification denial, digest-consistent invalid graph rejection, revocation and cross-owner denial. Provider operational and production-policy evidence remains outside that replay.

Reviewer scope: cloud implementation-author defensive review and independent reading of the worker admission and portable restore boundaries. Baseline main `668e5663e6b3d40069c45c2ec20983eea51ff272`. Reviewed `workspace-cloud-storage.mjs`, `workspace-persistence.mjs`, `workspace-portable.mjs`, and the pending cloud migration.

- Criteria. Administrator identity is checked at the trusted operation boundary. Ownership is derived from the authenticated caller, never from request fields or object paths. Public cloud enablement and cloud collection require independent controls.
- Evidence. The cloud adapter denies a disabled operation before RPC and the database denies even a client that incorrectly assumes cloud is enabled. The isolated PostgreSQL fixture exercises anonymous, expired grant, banned, registered, Premium and different Administrator accounts. The schema and raw chunk tables have no runtime client grants. RPC write operations compare expected revision, validate container bytes and recheck authorization.
- Findings. Medium severity. A transport digest does not validate the portable schema. Commit now checks the bounded manifest and frames and the worker performs graph and configuration validation before activation. The isolated corrupted-frame case fails closed and preserves the previous head.
- Disposition. Isolated cloud and defensive policy checks are recorded. No hosted Supabase Auth session was available to qualify a real JWT through the hosted gateway. Cloud remains disabled.

## Independent security review

The public RPC derives the owner from the signed-identity context and rejects supplied ownership fields. Its private tables grant no direct client access. The PostgreSQL tests temporarily grant read access in an isolated transaction and then exercise the actual RLS predicates. The separate Administrator sees no rows belonging to the owner. Owner-only deletion and mutation remain explicit RPC checks. Production cloud access is disabled at both adapter and SQL boundaries. Chromium and WebKit exercised the fixture with synthetic identities over loopback. Hosted token expiry, real gateway controls, and the production access path remain unverified.

The server verifies the manifest envelope, required dataset graph structure, and frame digests. Full referential integrity and restore semantics remain worker checks. The worker fails closed on restore. See the [database findings](03-backend-and-database-engineer.md) for the cloud publication limit.

## Publication remediation

Browser roles cannot read pending payload chunks or certify validation. The separately gated publisher fetches the caller from Supabase Auth, uses owner-scoped stage metadata, and reads bounded chunks through a service-only RPC. It checks Auth again before sending a stage-and-digest-bound certificate. The ordinary authenticated commit still checks the caller's role and expected revision. Isolated cases cover forged certification, digest-consistent invalid graphs, and an expired session after staging.
