# Phase 1.11 audit 02 — Frontend engineering

Reviewer provenance is implementation-author review. Reviewed the Phase 1.11 candidate and its browser qualification fixture.

- Scope. Inspect save and restore state transitions, consent, dirty tracking, autosave, browser navigation, and predecessor view integration.
- Files. `workspace-persistence-view.mjs`, `managed-dataset-views.mjs`, the Explorer, Selector and Provider views, and `workspace-persistence-browser.mjs`.
- Acceptance. Starting each workspace session does not access browser storage. Save status follows the durable receipt. Changing the scene preserves the exact configuration and clears obsolete previews. Browser-only data is hidden upon account change or authorization loss.
- Medium findings. Separate actions for starting a workspace and disabling storage produced an avoidable post-commit window. Workspace initialization now closes the storage grant within its worker operation. Saving and restoring now recognize the commit boundary before changing controls. Changing saves during a later mutation leaves the current state dirty.
- Evidence. A real-worker browser fixture exercises a pinned historical dataset, edited rows, browser-local consent, saved and autosaved revisions, restored settings, export, and scoped authorization. Natural ordering and focus are tested by locating controls by accessible roles. Exact engine outcomes are in the acceptance record.
- Disposition. The fixture replaces the role provider with a fixture account. Human review and live authenticated review remain separate.
