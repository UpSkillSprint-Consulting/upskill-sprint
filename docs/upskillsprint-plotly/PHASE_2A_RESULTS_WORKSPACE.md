# Phase 2A results workspace

Based on merged main at `412d65e5353d39195405507cfaa51ee2e7e6970c`.

| Package | Implementation and acceptance |
| --- | --- |
| 2A.08 | Statistical profile results become saved documents with stable IDs. Tabs open, switch, and close independently of the document. Reports and available graphs in the navigator open the same document. Only the active chart holds a Plotly renderer. Closing, switching, and account invalidation release the renderer. |
| 2A.10 | Graph Options edits titles, axes, grid lines, legend and appearance. The optional inspector supports keyboard resizing. Edit Analysis opens the same draft in a dialog and can reopen the pinned profile configuration. Applying commits one configuration, and closing or cancelling discards uncommitted dialog edits. |
| 2A.11 | Result charts use the existing Plotly theme adapter, preset catalog, and account-scoped saved themes. Stored presentation captures the selected preset and its overrides so reopening stays reproducible even if a named theme changes. Accessible exact tables remain available alongside the chart. |
| 2A.12 | The workspace saves document IDs, exact source and request pins, refresh policies, the open tab order, the selected result and pane sizes. The previous workspace format remains readable. Restoring rebuilds the same exact profile from the pinned dataset through the existing authorization and operation manager and requires the same save consent as other workspace data. |
| 2A.14 | The browser journey exercises keyboard tab navigation and deletion, dialog Escape and focus, desktop and narrow viewport reflow, Plotly disposal, view and theme restoration, and account revocation. The WCAG audit option runs axe against the active result and its inspector. |

A newly saved result uses manual refresh. Frozen results retain their pinned version, while explicitly live results refresh on committed data changes when their tab is open. Live requests coalesce newer changes, and failed refreshes preserve the prior output. The archive stores the request and presentation, so it can reopen a result without storing a duplicate computed payload.

## Qualification

- Run `node --test tests/pyplot-result-workspace.test.js` for archival reconstruction, contract rejection, manual and live refresh behavior, and renderer disposal.
- Run `node scripts/pyplot-shell-browser.mjs` with the repository Playwright runtime for Chromium and WebKit. With Chrome and Edge installed, set `PYPLOT_FULL_BROWSER_MATRIX=1` and `PYPLOT_BROWSER_FILTER=Chromium,WebKit,Chrome,Edge` to include those installed browsers. Qualify real Safari separately under [B21](ROADMAP.md#second-pass-architecture-audit--binding-continuity-requirements). Point `PYPLOT_AXE_SCRIPT` to a local axe-core script to add the result accessibility audit.
- Run `node scripts/pyplot-workspace-cloud-app.mjs` for the isolated cloud regression journey. The fixture uses PGlite and loopback transport.

Chromium captures show the [1120 × 640 results pane](baselines/2a-results/results-inspector-1120.png), the [1600 × 900 results pane with Graph Options](baselines/2a-results/results-inspector-1600.png), and a [restored result at 320 px](baselines/2a-results/results-restored-320.png).

## Remaining qualification

The active consumer is the existing statistical profile engine. Its histogram and frequency charts can use the inspector. Scatterplots, later analytical families, and their chart-specific controls follow their own roadmap packages. In-place worksheet structural edits remain open from 2A.06. A real Safari device, hands-on assistive-technology testing, and owner visual acceptance still need separate evidence. The Windows Playwright WebKit run is browser-engine evidence. Playwright Firefox could not launch in the Windows runner because its headless compositor failed to initialize. Workspace copies with result documents require a reader that supports the new result configuration family.
