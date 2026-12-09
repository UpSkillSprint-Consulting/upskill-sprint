# Phase 1.11 audit 09 — Accessibility

Reviewer provenance is implementation-author review. Reviewed programmatic labeling, keyboard interaction, announcements and focus in the Phase 1.11 workspace pane.

- Scope. Inspect consent controls, textual and progress feedback, table and modal semantics, visible focus, local overflow, and account-change cleanup.
- Files. `pyplot/index.html`, `pyplot/wizard.css`, `workspace-persistence-view.mjs`, and the integrated browser fixture.
- Acceptance. Local consent is unchecked by default, dialogs have an accessible name and description, native dialogs contain keyboard focus, user-facing status is live, and saved workspace table overflow is local.
- Low finding. An interrupted or replaced saved workspace could leave focus on a missing row. Saved-row rerenders now preserve disclosure and focus by stable workspace identity when the row remains. Opening a workspace places focus on the workspace heading.
- Evidence. Browser qualification navigates the saved-actions disclosure with Enter, operates save and export controls, verifies account-specific page cleanup and checks responsive width. Native alerts and progress semantics are in the rendered markup.
- Disposition. Keyboard and DOM evidence are covered. Human assistive-technology testing remains unverified.
