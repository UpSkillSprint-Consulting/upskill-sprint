# 02 · Frontend engineer

**Review context.** Implementation-author review of the selector view. The reviewer worked in a separate agent context from the workspace and worker integration authors. The [final acceptance report](../../PHASE_1_9_FINAL_ACCEPTANCE_REPORT.md) identifies the candidate and hosted evidence.

**Scope.** Schema-driven roles, exact dataset pin, draft lifecycle, request cancellation, browser/worker field shapes, metadata rendering, and retry. See [frontend verification](../../PHASE_1_9_FRONTEND_VERIFICATION.md) for the reproduction path.

| Finding | Disposition and evidence |
|---|---|
| VS19-UI-01 · Raw type alone omitted numeric-coded nominal variables from Categorical. | The client now queries nominal and ordinal measurement levels. Both engines find an integer variable with declared levels and exclude a plain count. |
| VS19-UI-02 · The explicit editor pin made a manager-created version hard to discover without switching away. | Refresh datasets reloads the source choices while preserving the draft pin. Both engines switch among a refreshed wide dataset, an exact historical version, and a derived version. |
| VS19-UI-03 · A delayed browser response could repopulate metadata after a newer query. | The client aborts superseded calls and checks the request generation before updating the UI. Both engines hold a real worker reply, issue a later query, and verify the later result. |

The real worker workflow passed locally in Chromium and WebKit. Hosted candidate qualification and independent human review are tracked in the final acceptance report.
