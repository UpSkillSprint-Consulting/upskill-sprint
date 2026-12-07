# PyPlot Phase 1.7 frontend verification

These four engineering passes used separate review criteria. The implementation author performed them with the same project context. The browser fixture uses the production workspace binding and a real worker with a simulated role provider.

| Pass | Checks | Findings and disposition |
|---|---|---|
| Frontend engineering | Pinned dataset lifecycle, lazy requests, worker boundary, stale replies, bounded DOM, literal dataset text | The profile starts from the Explorer's selected pin and issues requests on demand. Version changes and access loss scrub profile content. The fixtures exercise a literal category resembling markup, cooperative cancellation, and a delayed result during a dataset switch. |
| UI and UX | Settings, operation feedback, interpretation and navigation | An invalid hidden histogram count could block a paired profile. Disabled inputs now follow the selected profile and the types of its variables. Numeric category labels and histogram endpoints use round-trip decimal strings. Cumulative distribution points describe their exact counts and omitted intermediate steps. The workspace presents the dataset version, the validation convention, covariance units, and actionable error and cancellation messages. |
| Accessibility | Menu and form controls, keyboard, focus, semantic results, responsive layout, contrast | The fixture uses keyboard activation, checks restored focus, tests charts against their named data tables and checks horizontal overflow on a 390 px viewport with reduced motion. The ordinary and muted text contrast against the workspace surface is at least 7.58:1 in light and dark mode. The focus indicator contrast against that surface is at least 6.52:1. Automated checks cover the tested structure and interactions. Live screen-reader verification remains outstanding. |
| QA | Real worker integration, cache behavior, exact history, cancel, stale replies, error retry and revocation | The Phase 1.7 fixture passed in Chromium and WebKit. The regular browser smoke suite invokes it. The fixture checks numerical, categorical, paired and duplicate results, cache hit and version boundaries. It injects a recoverable request failure and delays an actual worker response to verify generation invalidation on dataset switch. |

Source and reproduction

- Run `node scripts/pyplot-browser-smoke.mjs` with the project’s Playwright browsers installed. See [Phase 1.7 browser fixture](../../scripts/pyplot-fixtures/profile-browser-check.mjs).
- Run `node --test tests/pyplot-dataset-management.test.js tests/pyplot-explorer.test.js` for the adjacent workspace suites. The local run passed all 19 tests.
