# Phase 1.2 — Universal Data Import Wizard

Base: merged Phase 1.1 PR #437 (0b2a1f076ec3f72d8b31a421bfb244398dbad450). Owner accepted Option B. The independent audit rated the foundation CONDITIONAL GO, 72/100. No new failing test identities in final CI. Live registered, premium and special-role denial remains unverified and mandatory before enabling imports. Administrator-only remains unchanged.

## Work packages and gates

| ID | Scope | Acceptance |
|---|---|---|
| 1.2.0a | N-03 first click during revalidation | Await current verification; never dispatch before authorization; account switch/denial rejects; no duplicate RPC for a pending same-user check |
| 1.2.0b | N-04 transient verification failure | Bounded suspended state; retain worker only for same previously verified identity; deny all reads/writes/results while suspended; immediate revoke on explicit denial/logout/identity change; expiry destroys worker; no silent data recreation |
| 1.2.0c | P2-13 cooperative cancellation | Task-level cancel; atomic registration; existing datasets retained; explicit outcome/reconciliation for already committed actions |
| 1.2.0d | N-07/N-08 lifecycle integration | Real binding and window events in Chromium/WebKit; quiet denied-role refresh; accessible status/focus |
| 1.2.0e | Live role matrix | Registered, premium, special denied in actual preview sessions; admin permitted; anonymous redirected; no policy relaxation |
| 1.2.0f | Audit evidence and contracts | Archive original audit artifacts, reconcile errors/status docs, isolate legacy analysis APIs, expand CI paths |
| 1.2.1 | Wizard design | Reusable accessible steps: source, location, preview, configuration, validation, registration, completion; parser interfaces only, real parser work in 1.3 |
| 1.2.2 | Wizard shell | No enabled imports until all preceding safety gates pass; cancel/back preserve valid wizard state; keyboard and responsive layouts |

No plots, themes, persistence, production import activation or public release in this changeset. Phase 1.3 implements actual file parsers. Phase 1.2 PR remains draft pending owner review. Hotfix #438 is separate; integrate latest main before acceptance.

## First implementation

N-03: binding waits on an existing authorization check rather than rejecting immediately. The existing single-operation lock, identity and epoch checks remain. Three targeted regression tests added. CI execution pending.
