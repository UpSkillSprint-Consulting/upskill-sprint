# Phase 1.4 — Interactive Data Explorer

The controlling scope is the Phase 1 explorer bullet and milestone 1.4 in [ROADMAP.md](ROADMAP.md). The repository and GitHub history supplied no separate Phase 1.4 specification. The Phase 1 architecture audit and [remediation register](AUDIT_REMEDIATION.md) also assign paging authorization finding P2-05 to this milestone.

Development starts at `f3d1122890fcba3334d577252bfd565c053786f8`. PR #440 and #441 are ancestors. The Phase 1.3 production import gate still applies. The existing administrator route, workspace binding, worker, and versioned dataset registry own explorer data. Phase 1.5 inference, Phase 1.6 dataset management, Phase 1.7 advanced profiling, Phase 1.8 transformations, chart tooling, and persistence remain subsequent milestones. Phase 1.4 provides basic profiles, explicit type overrides and individual cell editing.

The grid requests finite tiles from pinned snapshots. Query order, search and filter change only the view. The worker owns scan and sort, returns selected cells plus source row identities, and retains a single current query index. A cell edit adds a pinned dataset revision with a sparse column overlay. It shares the base arrays, preserves row identity and keeps prior versions intact. A type override creates a metadata revision with no cast. Closing or revoking the workspace clears the UI and abandons its worker.

Per-operation role verification remains in force. Reducing redundant paging calls through view reuse is compatible with the authorization boundary. Relaxing verification freshness would change that boundary and requires its own authorization.

See the [execution register](PHASE_1_4_EXECUTION_REGISTER.md) for status and next steps.
