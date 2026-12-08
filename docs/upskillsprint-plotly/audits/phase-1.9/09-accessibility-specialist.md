# 09 · Accessibility specialist

**Review context.** Implementation-author review of markup, keyboard interaction, and shared PyPlot visual tokens. The [final acceptance report](../../PHASE_1_9_FINAL_ACCEPTANCE_REPORT.md) identifies the candidate and hosted evidence.

**Method.** Exercised the native controls and the paged ARIA multiselect list with Chromium and WebKit at a 390 px viewport using reduced motion. The list identifies its focused option through `aria-activedescendant`, selected entries through `aria-selected`, and unavailable entries through `aria-disabled` with a descriptive message. The keyboard instructions, match count, validation output, and request feedback use visible names and live status text. In the fixture, Home and Enter assign variables, Enter activates a reorder button, and focus moves to the reordered assignment.

**VS19-UI-04.** The narrow diagnostic table now uses a focusable named region. The browser fixture verifies focus, internal overflow, and viewport-width preservation with real layout. Calculated contrast against the workspace surface across both themes is at least 14.85:1 for ordinary text, 7.58:1 for muted text, 6.52:1 for the focus indicator, and 7.63:1 for the active-role outline. The rendered diagnostic captions and headings identify the data independently of colour.

Live screen-reader operation and manual assistive technology testing remain outstanding. [Browser evidence and reproduction](../../PHASE_1_9_FRONTEND_VERIFICATION.md)
