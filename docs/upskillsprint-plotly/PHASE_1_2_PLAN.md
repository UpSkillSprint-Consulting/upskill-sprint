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

No plots, themes, persistence, production import activation or public release in this changeset. Phase 1.3 implements actual file parsers. Phase 1.2 PR remains draft pending owner review. Hotfix #438 integrated with main at 237b1b6. See current closeout section below; earlier CI-pending statements are historical.

## First implementation

N-03: binding waits on an existing authorization check rather than rejecting immediately. The existing single-operation lock, identity and epoch checks remain. Three targeted regression tests passed in CI run 47480483834 (67/67 native and 11/11 navigation); browser smoke passed. Live retest pending.

## N-04 implementation — bounded verification recovery

Default grace: 120 seconds from first recognized transport failure, not renewed by repeated failures. Only a previously verified same-identity worker may be retained. Recognized failures: timeout, network exception, RPC status 0 or 500/502/503/504. Malformed responses and other RPC errors remain fail-closed and revoke. Logout, role denial, identity switch, pagehide and disposal revoke immediately. Expiry terminates the worker and retains explicit worker-lost state until reload or identity change. Online, focus and periodic checks may recover only after successful administrator verification. No command dispatch or result delivery while suspended. If a mutation had already dispatched, return AUTH_SUSPENDED rather than its result; the caller must reconcile using its stable registration key or inspect the registry after reauthorization, never blindly retry. Browser memory is not durable storage. The 120-second grace is a development default subject to owner/security review. Native regression tests added; real binding browser tests follow in 1.2.0d. No imports enabled.

## 1.2.0c — Cooperative registration transport

N-04 native CI passed (72/72, run 47480853087). Added correlated cancel control messages, AbortSignal forwarding through binding/session/client, chunked row normalization and atomic commit, tests for pre-dispatch abort, mid-preparation abort, key reuse, validation, and late cancellation. Cancellation is not hard worker termination. Actual parser cancellation and browser integration still require validation. See API.md.

## 1.2.0d — Real binding browser coverage

Cooperative registration native CI passed on a3e70d8 (76/76; run 47481040347). Existing browser smoke passed. Expanded browser suite now drives actual window focus/online/pagehide events through bindWorkspace, actual landing view and real module worker, with controllable simulated authorization. Covers immediate Enter while check pending, focus retention, suspended UI, same dataset recovery, correlated cancellation after dispatch, key reuse, quiet denied refresh, account isolation and disposal. Same denied identity no longer emits checking on routine refresh; still re-verifies and can regain access. New native test added. Expanded browser CI passed on c427f78: Chromium and WebKit, run 47481193831; native 77/77 and navigation 11/11, run 47481193724. This is not a live Supabase role matrix or assistive-technology test.

## 1.2.0f — Evidence and contracts

Final independent audit and supporting artifacts archived in commit 574d57d under audits/phase-1.1-final/. Regression workflow paths expanded; error catalogue updated. Modern facade isolates legacy commands from new UI consumers and requires a stable registration key. Read-only registrationStatus supports explicit reconciliation within the surviving worker. Two native regression tests added. CI pending. Live authorization matrix remains an activation gate; wizard design can proceed without activating imports.

## 1.2.1a — Wizard architecture and state controller

Implemented a DOM-independent seven-step controller, source-specific location contract, bounded immutable preview, downstream invalidation, cancellable generation tokens, validation gates and authorization lock/disposal. Import activation remains explicitly disabled. Added six native regression tests and IMPORT_WIZARD_DESIGN.md. CI pending. Next: accessible UI shell and browser tests.

## 1.2.1b–f / 1.2.2 — First integrated design shell

State controller core CI passed on 0c6e0b9 (run 47482582274). Implemented scoped responsive wizard styles, seven-step progress, accessible native source controls, synthetic location/preview/configuration/validation flow and explicit disabled import action. Integrated with the administrator access view; hides and clears staged UI on loss or suspension. No file inputs, parsers, full dataset or registration API dependencies in this shell. Two DOM tests added; CI and visual acceptance pending. Source-specific real controls, warning acknowledgement and parser contracts are deferred. No import activation.

## 1.2.3 — Wizard acceptance first pass

Core CI passed on 33b5f80 (run 47482759188). Added Chromium/WebKit browser assertions using real markup and production stylesheets at 320/768/1280 widths, light/dark contrast, native radio keyboard focus, step focus, Excel location modes, unapplied location/configuration gates, full synthetic flow, no registry mutation and role-reset clearing. Source review corrected stale location selection progression, focus after replaced controls, disposed view handling, and sparse-array input validation. Added one native regression test. Expanded CI pending; not a completed 17-persona audit, not live authorization or assistive-technology acceptance. No actual imports enabled.

## 1.2.3 — First acceptance correction

88/88 native and 11/11 navigation passed at 7865254 (run 47482934018). Browser run 47482933994 failed inside newly added contrast checker (double-escaped regular expressions prevented parsing actual computed colors). Corrected the checker to convert computed CSS colors to browser-rendered sRGB, resolve transparent backgrounds and assert opacity before contrast. No threshold relaxation. Removed duplicate wizard render on authorization transitions. Retest pending. See PHASE_1_2_PERSONA_AUDIT.md for internal source-review dispositions and remaining gates.

## Historical independent audit closeout (4788d94)

Corrected candidate 4788d94 passed core 47483116664 and browser 47483116643; independent audit confirms 88 native/22 navigation, live administrator N-03/N-04, and conditional merge. Score 70.1/100. Full regression 47483116642 passed but used stale base 0b2a1f07. Main 2f27b1b integrated at 237b1b6; integrated core 47489524702 and browser 47489524878 passed, full regression 47489524840 pending. See PHASE_1_2_REMEDIATION_TRACKER.md for all 21 findings and 2 gates. Required review and owner merge approval outstanding. Package B before parser code; Package C before activation. No imports enabled.

## Historical internal closeout

See FINAL_INTERNAL_PERSONA_REVIEW.md and INDEPENDENT_REVIEW_HANDOFF.md for exact evidence and remaining gates. Prior de86da5 passed 144 native, 11 navigation, Chromium/WebKit smoke and 18 total core/browser benchmark cases. Full regression pending at closeout. Latest patch requires fresh verification. PR remains draft, no real imports, no independent approval.

## Current acceptance — B11.5

[FINAL_ACCEPTANCE_RECORD.md](FINAL_ACCEPTANCE_RECORD.md) is the current decision record. Independent re-audit at 090631d scored 68.5/100 and blocked merge on C13-01/G-02. Comparator correction and four recovery tests passed at 62048ac; full regression remains in_progress at inspection. Original public-safe evidence archived; complete private retention outstanding. Focused independent verification via INDEPENDENT_REVIEW_HANDOFF.md is required after exact-head acceptance; no merge or activation authorization.
