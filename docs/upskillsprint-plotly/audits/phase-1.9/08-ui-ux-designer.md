# 08 · UI and UX design

**Review context.** Implementation-author visual review. The [final acceptance report](../../PHASE_1_9_FINAL_ACCEPTANCE_REPORT.md) identifies the candidate and hosted evidence.

**Method.** Inspected Chromium screenshots of the selector at 1,440 px and 390 px viewport widths and walked through variable search, assignments, phase-appropriate pairing, preview, review, and confirmation. The desktop layout places the browser beside role assignments. The narrow layout places them in reading order and keeps actions in wrapping groups.

| Finding | Disposition and evidence |
|---|---|
| VS19-UI-04 · Narrow diagnostic tables broke headings into individual letters and made row comparisons difficult. | The table has a readable minimum width inside its own named, focusable scroll region. Grid tracks preserve the viewport width. The two-engine fixture checks both local table overflow and full-page bounds. |
| VS19-UI-05 · Selecting an optional role left its assignment hidden, and the dataset menu duplicated metadata already shown below it. | The active or assigned optional roles are shown on selection. The pin displays dimensions and origin while the native menu lists dataset names. |
| VS19-UI-06 · A symmetric pairing used X and Y labels. | The preview shows the measurement count and names both axes as measurements. The browser test verifies the revised heading. |

[Browser evidence and reproduction](../../PHASE_1_9_FRONTEND_VERIFICATION.md)
