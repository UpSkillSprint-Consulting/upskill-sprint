# PyPlot Phase 1.2 — Executive Summary

**Audited commit:** `4788d94d61963c4c5eede20629e910f1d774a2bf` (PR #439, draft) · `main` `2f27b1b` · integration test merge `84d2bcc` (local only)
**Overall weighted score:** **70 / 100** · Defects: **P0 0 · P1 1 · P2 6 · P3 13 · P4 1** · plus 2 gates

## Three decisions

| Decision | Verdict | Why |
|---|---|---|
| 1. Merge Phase 1.2 | **CONDITIONAL GO** | The shell is safe: imports are provably disabled, all native/navigation/browser suites pass on the candidate and on a local merge with `main`, and the integration run adds no failures. Conditions: update the PR with `main` (#438), re-run CI so the regression comparison uses current `main` (the completed run used the stale base `0b2a1f07`), fix stale status docs, obtain the required review and owner approval. |
| 2. Start Phase 1.3 | **CONDITIONAL GO** | Begin with architecture hardening before any parser code: worker-side ingestion pipeline, progress-based watchdog, richer location/validation/configuration contracts, legacy isolation, stronger regression comparison, parser threat model. |
| 3. Enable real user-data imports | **NO-GO** | Blocked by the worker watchdog that can destroy the workspace (P1), missing registration orchestration and full-data profiling, unverified live denial for registered/premium/special accounts, absent parsers and parser security, and several resilience fixes. |

## What is genuinely solid
- N-03 and N-04 are fixed and verified **live** against the real Supabase client: the first click after returning to the tab works, an event burst issues one RPC, a real network failure suspends the workspace, and recovery restores the same workspace.
- Suspension never releases results, never extends on repeated failures, never silently recreates a workspace after expiry, and revokes immediately on denial, logout or identity change.
- Cancellation is atomic in every scenario tested (before/during authorization, mid-normalization, after commit, during suspension): no partial datasets, no usage drift, no reserved keys, no unhandled rejections; cancel latency 0.1–4 ms.
- The wizard controller enforces its own gates; registration is unreachable; 0 axe-core violations across 48 captures; keyboard-only completion works.

## Most significant risks
1. **P12-01 (P1):** the 30-second worker watchdog counts total duration; a legitimate long import destroys every dataset in the workspace.
2. **P12-02 (P2):** ingestion still expects a fully normalized dataset from the main thread; real parsers would block the UI and could not be cancelled while parsing or cloning (5 M cells: 258–489 ms clone alone).
3. **P12-05/06/20 (P2/P3):** source location, validation and configuration contracts are too thin for workbooks, named-range scope, structured diagnostics and SPC metadata — cheap to fix now, expensive after parsers.
4. **P12-18 (P2):** the regression comparison matches test names only; it flagged two load flakes as regressions locally and would hide a known-failing test that starts failing for a new reason.
5. **G-01:** live denial for non-administrator roles is still unverified.

## Owner decisions needed
- Grace period length (currently 120 s) and whether wizard drafts survive a temporary suspension.
- Which HTTP statuses count as temporary (429, 408, 52x currently destroy the workspace).
- Maximum supported import size/time on target hardware.
- Running the live authorization procedure in `PYPLOT_PHASE_1_2_LIVE_AUTHORIZATION_MATRIX.md`.

## Compared with the previous independent audit
Phase 1.1 final scored 72 on an unweighted scale; this weighted 70 is not directly comparable. Resilience, cancellation and test coverage improved materially; the score is held back by forward-looking ingestion architecture, UX maturity and unverified live denial.
