# Phase 1.11 audit 03 — Backend and Database Engineer

## Independent candidate recheck

Independent AI audit context `final_audits` reviewed candidate `0e37d8ac044bd788853589cd952a092c35351af4` without authoring the implementation. Scoped backend controls accepted. Provider operations such as capacity, backup retention and scheduled cleanup remain activation work. [Provenance, inspected sources, test evidence and disposition](FINAL-SPECIALIST-REVIEW.md#03-backend-and-database-engineer)

## Historical closure evidence for the application revision

Application revision `37fe226c333c476723bbf1da9e947ced704903f9`. The original reviewer and earlier findings are preserved below. [PR evidence and reviewer scope](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7571681685).

The isolated hosted run rebuilt the private schema from the candidate migration and exercised real Auth, REST, owner isolation and certified publication. It verified cleanup after the run. The author of the timestamp change is excluded from independent approval of that change. The dedicated lock-deadline regression and independent reviewer disposition are listed in the follow-up.

Reviewer type: cloud implementation-author review. Baseline main `668e5663e6b3d40069c45c2ec20983eea51ff272`. Reviewed the pending cloud migration and the adapter changes on the Phase 1.11 branch.

- Scope and criteria. Compare-and-swap publication, same-owner exact revision reads, staged upload integrity, resource limits, idempotent retries, and deletion. Reviewed `20261207190000_pyplot_workspace_cloud.sql`, `workspace-cloud-storage.mjs`, and the existing `supabase/access-levels.sql`.
- Findings. Medium severity. Publishing a digest-consistent payload is insufficient if its portable manifest or frame hashes do not validate. The guarded commit now checks the container header, manifest shape, ordered parts and frame hashes. The existing authorized worker validates full graph semantics during restore.
- Evidence. The isolated PostgreSQL fixture has real row policies. It checks owner-only views, unpublished stages, exact multipart bytes, a conflicting transaction, replay, an interrupted transaction, expired-stage cleanup, and workspace deletion. The cloud browser runner independently exercises versions and data delivery outside the native client.
- Disposition. Isolated database qualification is reproducible. Actual hosted Supabase gateway behavior requires isolated project credentials and a separately authorized integration run.

## Independent database review

The private tables use owner-scoped keys and a deferred foreign key from the current workspace pointer to its revision. The enabled flag and current administrator check gate every RPC call. Mutations serialize per owner and recheck authorization after acquiring the lock. The same commit transaction verifies complete part coverage and hashes before advancing the pointer and pruning old revisions. The native suite exercises the actual PostgreSQL RLS policies under alternate role and account contexts, including a separate Administrator. Both browser engines passed the isolated loopback cloud fixture. That fixture supplies synthetic identities to PostgreSQL. Hosted Supabase JWT validation and gateway delivery remain unverified.

**Cloud validation finding partially remediated.** The SQL validator now rejects a digest-consistent archive whose dataset graph is missing required structure. The database regression covers that boundary. Referential integrity and restore-grade semantics still belong to the worker. For example, the server checks that the active pin is an object or null, while the worker also requires it to reference a restored dataset version. Verify the cloud publication boundary before activation.

**Deletion finding remediated.** The original 1,024-tombstone limit could block deletion of a committed workspace. The current migration reserves deletion capacity and the independent isolated PostgreSQL regression passed at the reservation boundary.

## Publication remediation

The trusted publisher now reconstructs the full snapshot using the worker restore validator before its server-only RPC records a certificate. A different stage ID or digest cannot reuse that certificate. The database enforces the certificate and checks the expected revision and current Administrator grant at commit. Isolated PostgreSQL distinguishes an invalid active pin from a valid archive with the same outer format and preserves the previous head on rejection. Hosted Supabase gateway and Auth checks remain pending.
