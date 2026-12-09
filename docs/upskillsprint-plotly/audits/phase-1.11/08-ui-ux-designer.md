# Phase 1.11 audit 08 — UI and UX design

Reviewer provenance is implementation-author review. Reviewed the Phase 1.11 workspace management journey and responsive states.

- Scope. Evaluate the workspace name, storage choice, saved metadata, revision history, retry, conflict and deletion workflows.
- Files. `pyplot/index.html`, `pyplot/wizard.css`, `workspace-persistence-view.mjs`, and the integrated browser fixture.
- Acceptance. The default mode is visible before consent, context-sensitive actions remain on the relevant row, and temporary outcomes have clear status. Users must be able to open their authenticated copy, retrieve saved revisions, keep a separate copy and choose when to delete local copies.
- Low finding. Saved-row actions are within native disclosure controls. The initial local fixture targeted an action while its disclosure was closed. Browser verification now opens the disclosure by keyboard. Rerender preserves the expanded row and its focused action when still available.
- Evidence. Existing PyPlot controls and borders preserve the product layout. The browser fixture checks document dimensions at 390 pixels and exercises explicit storage consent, automatic save, revision changes, local conflicts and portable export.
- Disposition. Exact browser results are in the acceptance record. Live authenticated cloud interaction is outside the browser fixture.
