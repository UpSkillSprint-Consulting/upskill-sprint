# Phase 1.6 implementation

Phase 1.6 extends the existing worker-owned registry with a Dataset Manager, an active dataset/version pin, lifecycle commands, bounded metadata and history views, and lineage and dependency inspection. It started from main `727a7147a04118d34398b3af5893b0bbf029b020`. PRs #440–#443 are integrated. The unchanged baseline on this revision passed 382 native PyPlot tests locally. The full last-mile comparator independently reruns current main and the candidate.

```mermaid
flowchart LR
  M[Dataset Manager] --> B[Authorized workspace binding]
  E[Data Explorer and validation] --> B
  I[Import Wizard] --> B
  B --> W[Existing dataset worker]
  W --> R[Single immutable versioned registry]
  R --> S[Shared stores and sparse overlays]
```

The manager selects stable registry pins. Bounded metadata responses and exact-version validation evidence support its view. The integrated views coordinate requests through the existing single-flight transport. Each dispatched operation undergoes the administrator role check. Access loss invalidates queued work and clears UI state. Source import modes and existing security gates remain unchanged.

Replacement uses an existing registered source to create a linked successor with new IDs. Both input snapshots remain available, and the successor protects both links from deletion. Duplication uses the same immutable storage and original source identities for provenance. See the [management contract](PHASE_1_6_DATASET_MANAGEMENT_CONTRACT.md), [requirements](PHASE_1_6_EXECUTION_REGISTER.md), [verification](PHASE_1_6_TEST_STRATEGY.md), and [user guide](PHASE_1_6_USER_GUIDE.md).
