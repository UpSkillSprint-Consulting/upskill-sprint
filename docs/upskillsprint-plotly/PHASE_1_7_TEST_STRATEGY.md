# Phase 1.7 test strategy

| Layer | Invocation and qualification |
| --- | --- |
| Native PyPlot | `node --test tests/pyplot-*.test.js`. The merged dependency baseline passed 391 tests. The first integrated Phase 1.7 run passed 408 tests. |
| Numerical cases | Pure numeric and worker tests cover empty and constant values, typed policy, binary64 extremes, quantiles, modes, aligned pairs, duplicate identity, cancellation and stale cache. |
| Independent differential reference | `node --test tests/pyplot-profile-reference.test.js`. R-generated fixtures are versioned and can be regenerated with the documented base R command. |
| Browser workflow | The existing Playwright suite exercises actual workers, Dataset Manager and Explorer integration, rendering and configuration, keyboard/focus, history, cancellation, role loss and mobile overflow in Chromium and WebKit. |
| Resource/security | Check denied and revoked role, fail-closed messages, temporal and category limits, disabled import, bounded output, cache/resource release and benchmark cancellation. |
| Repository regression | Run the existing complete-suite comparison against current main, include candidate/head and merge tree identity, then inspect artifact and comparator. |

Browser coverage observes roles, focus, live/status markup, table equivalents and key journeys. Live assistive technology and owner-supplied authenticated preview sessions are external evidence when required. Stage-specific outcomes and artifact links are tracked in the PR.
