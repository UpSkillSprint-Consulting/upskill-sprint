# Phase 2A workspace integration

Built from `94b6fe8` on main. The application shell forwards navigation and actions through the administrator command registry. It displays the shared operation manager's status, progress and cancellation controls.

| Package | Implementation |
| --- | --- |
| 2A.04 | Compact menus and labeled toolbar, resizable and collapsible project navigator and worksheet, responsive layout, results workspace and shared status bar. Planned tool families have explicit capability reasons. |
| 2A.05 | Project name and dataset summaries come from existing workspace controllers. Worksheet tabs and navigator entries look up stable dataset IDs and preserve the selected version. The analysis entry tracks the confirmed configuration. |
| 2A.06 | The bounded Data Explorer grid provides worksheet tabs, keyboard cell and page-range selection, explicit clipboard copy, typed single-cell and range revisions, column rename and type declarations. Cut, typed and literal-text paste, and session undo and redo publish whole revisions. Historical pins remain read-only. |
| 2A.07 | Import, validation, profiling and transformation open the existing controllers in the shell. The existing administrator, isolated CSV, and persistence gates govern access. |
| 2A.09 | The analysis dialog reuses the variable selector and versioned selection contract. Review validates a draft, confirmation commits an immutable snapshot for the provider, and Cancel or Escape preserves the previous confirmed configuration. |

## Local qualification

The focused browser journey runs against a loopback server with synthetic administrator authorization and the real application modules and worker. It covers shell routing and resize, worksheet selection and revision, validation and profiling, analysis confirmation and provider handoff, save and restore, narrow layout, and account revocation. Run it with the repository's Playwright runtime using `node scripts/pyplot-shell-browser.mjs`.

Chromium captures show the [empty 1120 × 640 workspace](baselines/2a-shell/empty-1120.png), [empty 1600 × 900 workspace](baselines/2a-shell/empty-1600.png), [populated 1120 × 640 worksheet](baselines/2a-shell/worksheet-1120.png), [populated 1600 × 900 worksheet](baselines/2a-shell/worksheet-1600.png), and [analysis dialog](baselines/2a-shell/analysis-dialog.png).

## Open acceptance items

- Structural row and column insertion, deletion, and reordering in place still need an identity-preserving storage and archive contract. Clipboard selection is bounded to one visible data page. The archive reads legacy single-cell revisions and records a batch as one revision. Undo and redo are available during the active session, while saved revisions retain the data and history of committed changes.
- Result document tabs, populated multi-analysis navigation, and the contextual graph inspector depend on the results and chart packages. The current navigator lists worksheets and the existing confirmed analysis configuration.
- Independently described tools can reuse a versioned selection contract through the registry. Tests cover compatibility, configuration identity, duplicate IDs and version rejection. Registering tool runtimes, renderers and their lifecycle remains in Phase 2B.
- Owner visual acceptance still requires the approved reference and the populated results states described in the roadmap.
