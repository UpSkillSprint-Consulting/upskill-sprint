# Phase 1.11 audit 03 — Backend and Database Engineer

Reviewer type: cloud implementation-author review. Baseline main `668e5663e6b3d40069c45c2ec20983eea51ff272`. Reviewed the pending cloud migration and the adapter changes on the Phase 1.11 branch.

- Scope and criteria. Compare-and-swap publication, same-owner exact revision reads, staged upload integrity, resource limits, idempotent retries, and deletion. Reviewed `20261207190000_pyplot_workspace_cloud.sql`, `workspace-cloud-storage.mjs`, and the existing `supabase/access-levels.sql`.
- Findings. Medium severity. Publishing a digest-consistent payload is insufficient if its portable manifest or frame hashes do not validate. The guarded commit now checks the container header, manifest shape, ordered parts and frame hashes. The existing authorized worker validates full graph semantics during restore.
- Evidence. The isolated PostgreSQL fixture has real row policies. It checks owner-only views, unpublished stages, exact multipart bytes, a conflicting transaction, replay, an interrupted transaction, expired-stage cleanup, and workspace deletion. The cloud browser runner independently exercises versions and data delivery outside the native client.
- Disposition. Isolated database qualification is reproducible. Actual hosted Supabase gateway behavior requires isolated project credentials and a separately authorized integration run.
