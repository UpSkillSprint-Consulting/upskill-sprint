# Phase 1.11 audit 03 — Backend and Database Engineer

Reviewer type: cloud implementation-author review. Baseline main `668e5663e6b3d40069c45c2ec20983eea51ff272`. Reviewed the pending cloud migration and the adapter changes on the Phase 1.11 branch.

- Scope and criteria. Compare-and-swap publication, same-owner exact revision reads, staged upload integrity, resource limits, idempotent retries, and deletion. Reviewed `20261207190000_pyplot_workspace_cloud.sql`, `workspace-cloud-storage.mjs`, and the existing `supabase/access-levels.sql`.
- Findings. Medium severity. Publishing a digest-consistent payload is insufficient if its portable manifest or frame hashes do not validate. The guarded commit now checks the container header, manifest shape, ordered parts and frame hashes. The existing authorized worker validates full graph semantics during restore.
- Evidence. The isolated PostgreSQL fixture has real row policies. It checks owner-only views, unpublished stages, exact multipart bytes, a conflicting transaction, replay, an interrupted transaction, expired-stage cleanup, and workspace deletion. The cloud browser runner independently exercises versions and data delivery outside the native client.
- Disposition. Isolated database qualification is reproducible. Actual hosted Supabase gateway behavior requires isolated project credentials and a separately authorized integration run.

## Independent database review

The private tables use owner-scoped keys and a deferred foreign key from the current workspace pointer to its revision. The enabled flag and current administrator check gate every RPC call. Mutations serialize per owner and recheck authorization after acquiring the lock. The same commit transaction verifies complete part coverage and hashes before advancing the pointer and pruning old revisions. The native suite exercises the actual PostgreSQL RLS policies under alternate role and account contexts, including a separate Administrator. Both browser engines passed the isolated loopback cloud fixture. That fixture supplies synthetic identities to PostgreSQL. Hosted Supabase JWT validation and gateway delivery remain unverified.

**Cloud activation finding.** The SQL validator accepts a valid manifest envelope and verified frame hashes while treating any JSON object as a complete or selected dataset graph. The database test commits an archive with an empty graph object. The worker restore requires a versioned graph with dataset records and rejects that archive. A server-validated snapshot should only advance the current pointer if it is restorable. As implemented, server commit integrity and worker semantic validation are separate boundaries. Record this as an open cloud activation issue.

**Deletion finding remediated.** The original 1,024-tombstone limit could block deletion of a committed workspace. The current migration reserves deletion capacity and the independent isolated PostgreSQL regression passed at the reservation boundary.
