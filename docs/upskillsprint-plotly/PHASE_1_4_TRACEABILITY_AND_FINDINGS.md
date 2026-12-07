# Phase 1.4 traceability and findings

Requirement IDs, controlling sources, acceptance criteria and progress are in the [execution register](PHASE_1_4_EXECUTION_REGISTER.md). This file captures decisions and review findings.

| ID | Scope | Finding or decision | Disposition |
|---|---|---|---|
| P2-05 | Authorization preflight | A role RPC per worker request can dominate paging. Caching role approval would extend the current verification boundary. | Keep server-backed checks on each dispatched operation. Reuse bounded tiles within the authorized view and verify request counts. |
| EX-ADR-01 | Dataset lifecycle | Display sorting, filtering and searching must preserve source order and row identities. | Use pinned version reads and an ephemeral query index. |
| EX-ADR-02 | Editing | Source snapshots and prior selections must remain valid after changes. | Separate metadata and sparse cell revisions from display options. |
| EX-AUD-01 | High | Repeated edited copies could consume the workspace ceiling. | Sparse immutable in-place versions preserve earlier reads without duplicating logical dataset cells. |
| EX-AUD-02 | High | Scrolling / column changes could overwrite or retarget a draft. | Pin draft identity, preserve draft across paging and require save/discard before a different selection. |
| EX-AUD-03 | Medium | Hidden edit label could retain selected source metadata after revocation. | Clear all selection and editor fields on role loss. |
| EX-AUD-04 | Medium | Textarea normalizes CRLF and CR on assignment. | Save the exact stored scalar if the normalized editor value is unchanged. |
| EX-AUD-05 | Medium | Frequent cooperative yields made large WebKit sorts exceed the idle budget. | Yield by elapsed time between bounded work checkpoints. Discard late cancelled read results while preserving committed write responses. |
| EX-AUD-06 | High | A queued old scroll offset could empty a newly filtered view. | Remove old geometry and pending offsets before a query change. |
| EX-AUD-07 | Medium | Too little tile overlap could strand final rows. | Use 16 rows of overlap and disable Next at the terminal tile. |
| EX-AUD-08 | Low | Long row tab sequences and repeated announcements. | Roving row tab stop, virtual indices and changing row-range status. |
| EX-AUD-09 | Medium | Displayed temporal values did not search or round-trip at all supported endpoints. | Search ISO display values and accept canonical signed six-digit dates. |
| EX-AUD-10 | Low | Post-commit refresh could be mistaken for a failed edit. | Apply the returned revision before reloading the list. |
| EX-AUD-11 | Low | Cancel or failure could leave the initial query loading caption visible. | Replace loading with recovery instructions, clear stale table geometry and scrub table dimensions when access is lost. |
