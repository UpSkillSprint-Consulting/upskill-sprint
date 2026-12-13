# Phase 2A.02 application design foundation

Starting revision [`a487752`](https://github.com/UpSkillSprint-Consulting/upskill-sprint/commit/a48775202bb41a55c8260d6e11737304fd9c7c1f). The [2A.01 captures](baselines/2a01/manifest.json) record the current workspace before shell migration. The [roadmap](ROADMAP.md#mandatory-semantic-svg-icon-system) controls the target design.

## Application tokens

Load [`pyplot/application.css`](../../pyplot/application.css) after the workspace styles and put `pp-app` on the application root. The namespace covers canvas, surfaces, border, text, accent and focus colors, type, spacing, control dimensions and icon size. Dark mode follows the site's existing dark theme marker. Forced colors uses system colors. Scope these values to application chrome. The chart catalog and chart adapter continue to own plot colors, fonts and mark sizes.

## Icon registry

Use `createApplicationIcon(document, id)` from the [registry](../../pyplot/core/application-icons.mjs) and append it to a labeled control. Each call returns a fresh decorative SVG with a 24×24 viewBox and `currentColor` stroke. Visible button text remains its accessible name. A missing ID raises `RangeError`. Limit lines retain a dash pattern in monochrome, with a distinct centerline for Control.

| ID | Drawing |
| --- | --- |
| `graph` | Axes with three ascending bars |
| `stat` | Capital sigma |
| `doe` | Factorial cube with marked vertices |
| `control` | Connected observations, two control limits and a centerline |
| `capability` | Bell curve and two vertical specification limits |
| `regression` | Scatter points and a fitted diagonal line |
| `new`, `open`, `save`, `import`, `print` | Document with plus, folder, disk, sheet with incoming arrow, printer |
| `undo`, `redo`, `help` | Directional arrows and circled question mark |

The existing New workspace, Save and Save As buttons consume the registry. The shell packages will add the menu and toolbar using capability-aware commands. No statistical command becomes available through this package.

## Evidence

- [Focused tests](../../tests/pyplot-application-design.test.js) check icon semantics, distinct SVG geometry, contrast pairs, labels and separation from chart themes.
- The [browser fixture](../../scripts/pyplot-fixtures/application-icons-browser.mjs) checks six distinct monochrome renders at 24 px, sequential keyboard focus, accessible names, dark styling and forced colors where supported. It runs through the existing Chromium and WebKit smoke entry.

The next package is 2A.03, command and capability routing. The original mockups and owner visual comparison remain tracked under 2A.17.
