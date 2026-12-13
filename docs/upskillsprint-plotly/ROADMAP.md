# UpSkillSprint Plotly — Development Roadmap

Status: Phase 1 in progress; implementation status must be verified against the repository.
Established: 2026-12-04.

## Mission

Build a reusable browser-based graphical and statistical analytics platform inside UpSkillSprint. Upload once, prepare once, analyze and visualize many times. Users must not need to install Python. Plotly.js is the primary proposed interactive rendering engine; browser-based Python/Pyodide and scientific graphics are optional engines subject to compatibility validation.

## Development access policy

PyPlot is administrator-only until the owner explicitly approves public release. Verify the administrator role through server-managed authorization, deny access on errors, and enforce the same policy on all protected workspace routes, data services and APIs. A visible navigation link does not grant access. Never automatically relax this policy when a development milestone completes.

## Owner-directed UI architecture — Minitab-inspired workspace (2026-12-12)

The owner approved a clean Minitab-inspired desktop-style workspace as the target UI, replacing the crowded dashboard concept. This is a browser application with original UpSkillSprint branding, not a pixel-for-pixel clone. This direction governs all future phases and supersedes conflicting presentation choices only; existing functional, security, statistical, performance and activation requirements remain binding.

### Approved visual reference — preferred full desktop-style mockup

The owner's second explicit selection is the light-gray UpSkillSprint PyPlot mockup with labeled toolbar buttons and four centered welcome actions, not the simplified schematic. Treat the following layout specification as the controlling visual acceptance baseline:

- At desktop widths, use a thin branded title strip, then a single compact text menu row (File, Edit, Data, Calc, Stat, Graph, View, Tools, Assistant, Help), then one labeled icon toolbar. No large website navigation or dashboard header inside the workbench.
- Toolbar left-to-right: New, Open, Save, Import (dropdown), Print, Undo, Redo; then grouped dropdowns Graph, Stat, DOE, Control, Capability, Regression; Help at the right. Retain the reference's icon-above-label treatment for file commands and icon-plus-label treatment for analysis groups. Unimplemented commands must be disabled with explanations or omitted until supported.
- Navigator spans the full working height at left, approximately 17% of desktop width (about 190 px at 1120 px), with a slim header and close/collapse control. Remaining width is the results/worksheet region.
- Results canvas occupies approximately the upper 60–65% of the right working region; worksheet occupies the lower 35–40%. Both are resizable; proportions are starting targets, not fixed pixel constraints.
- Empty results canvas: centered original blue PyPlot mark and dark navy product name, subtitle “Data to Insight”, then one horizontal row of four modest light buttons: Open Project, Import Data (dropdown), Create Graph, Statistical Analysis. Center a New Project text link beneath. Remove this welcome content when results are displayed.
- Worksheet: compact white grid, subtle gray borders, gray column and row headers, C1–Cn identifiers and editable variable-name row; sequential row numbering, horizontal/vertical scroll, bottom worksheet navigation arrows, active Worksheet 1 tab with blue underline and adjacent plus button. Virtualize large data and retain all existing data contracts.
- Thin bottom status bar: Ready/progress/save state on left, row and column counts on right. Light gray canvas, white worksheet, navy text, restrained blue accents, subtle separators; no heavy shadows, permanent inspectors, KPI cards or oversized controls.
- Browser adaptation: omit fake operating-system minimize/maximize/close controls; use actual browser behavior. Keep accessibility and responsive adaptations without changing the desktop visual hierarchy.
- Visual acceptance: capture empty and populated desktop screenshots at 1120×640 and 1600×900 (or equivalent viewport), compare against this selected composition, verify labeled toolbar, four welcome actions, navigator, worksheet proportions and status bar. Also capture analysis dialog and results/edit states. Owner visual signoff required; do not substitute the earlier simplified wireframe.

The exact user-supplied raster is not embedded in this repository amendment; the detailed specification above records its visible layout. Attach the original approved image to the implementation PR when binary asset transfer is available. No claim of pixel-level matching is made until screenshots are reviewed.

### Owner-approved populated analysis workspace (2026-12-12)

The owner also approved the populated scatterplot mockup as the target active-analysis state. Retain the approved empty workspace for startup; use this populated layout after running an analysis.

- Navigator tree: project root, expandable Worksheets, Analyses, Graphs and Reports groups, counts and semantic icons; selection opens the associated worksheet or result. Avoid duplicate underlying objects when a graph is referenced in multiple groups.
- Results document tabs above the canvas: named analysis tabs with category icons, active blue underline and close controls. Closing a view does not delete the saved analysis. Support switching between scatterplot, regression, capability and other results without losing data or configuration.
- Central interactive chart: clear title, axes with units, legend, distinct series markers and fitted lines where configured; compact chart toolbar for selection, pan, zoom in/out, fit/fullscreen and overflow actions. Use existing renderer and statistical contracts; the mockup data are illustrative, not validated results.
- Right Graph Options inspector: owner-approved contextual panel for active graph editing, with graph type, X and multiple Y roles, collapsible Trendline, Axes, Symbols, Labels & Title, Legend and Appearance groups. This is an explicit refinement of the earlier no-permanent-inspector rule: the inspector is optional, collapsible/resizable, hidden on startup and non-graph views, and can be opened for the active chart. Preserve full Edit Analysis wizard access, advanced roles, pairing, validation, undo/cancel and saved configuration identity. Do not replace the full wizard with quick options.
- Bottom worksheet remains visible under the results canvas, with two-line column headers (C1–Cn and variable names/units), compact rows, worksheet tabs and add control. When the inspector is open it may span the results and worksheet height on the right as in the approved mockup; collapsing it returns that width to the canvas and grid.
- Keep the approved compact menu and labeled toolbar, six distinct semantic SVG category icons (including actual control/specification limits where specified), neutral surfaces and status bar. No simulated operating-system controls.
- Acceptance: capture empty workspace, populated multi-worksheet/multi-analysis workspace, inspector open and closed, tab switching, full edit wizard and save/restore screenshots; verify feature parity, keyboard access, resize/reflow, exact-head CI and current-main regression. Obtain owner visual acceptance before activation. The populated reference is a design target, not proof of implemented functionality; attach the original raster when binary transfer is available.

### Mandatory semantic SVG icon system

Use original, reusable vector icons with distinct statistical meaning; never reuse a generic line-chart glyph across the analysis categories.

| Toolbar category | Required SVG motif |
|---|---|
| Graph | Three ascending bars on chart axes |
| Stat | Capital sigma (Σ) |
| DOE | Factorial design cube with vertex markers |
| Control | Connected observations with upper/lower control limits and centerline |
| Capability | Bell-shaped distribution with lower/upper specification limits |
| Regression | Scatter observations with a fitted diagonal regression line |

Use a shared 24×24 SVG viewBox, consistent approximately 1.5–2 unit strokes, restrained blue/navy accents and muted red limit lines where meaningful. Use scalable inline SVG or a shared SVG symbol registry; no raster icons or emoji. Maintain accessible text labels, currentColor/theme support, high-contrast visibility and distinct shapes independent of color. File commands likewise use semantic document, folder, disk, spreadsheet/import, printer and directional undo/redo icons. Add visual regression checks for the six distinct category glyphs and ensure dropdowns remain keyboard accessible. The toolbar in the approved full mockup is the visual reference, not the simplified repeated-line-icon schematic.

### Workspace contract
- Compact application menu: File, Edit, Data, Calc, Stat, Graph, View, Tools, Assistant, Help. Use nested categories and command registry; expose only implemented commands or explicitly explain unavailable commands. Avoid permanent tool cards and full-width wizard steps.
- Compact icon toolbar for new/open/save/import, undo/redo and common analysis commands; accessible labels and keyboard shortcuts with browser-safe fallbacks.
- Left collapsible, resizable Navigator for project, worksheets, analyses and output history; selecting a result opens it in the central canvas.
- Central spacious results canvas; empty state uses restrained branding and open/new/import shortcuts. No permanent configuration inspector or KPI dashboard; the optional contextual Graph Options inspector is permitted as specified in the approved populated workspace.
- Bottom resizable/collapsible virtualized worksheet pane with row/column headers, named columns, multiple dataset tabs, add worksheet and horizontal/vertical scrolling. Preserve stable dataset identifiers and existing data provider contracts.
- Analysis commands open focused dialogs or existing wizards on demand. Support full variable roles, multi-X/Y pairing, advanced options and validation without permanently occupying canvas; contextual quick editing may use the collapsible inspector. Cancel must preserve prior state.
- Results include interactive charts, statistical tables and diagnostics; double-click or context menu Edit Analysis reopens the complete original configuration with all editable settings, not a reduced editor. Preserve source bindings and saved analysis identity.
- File menu handles project lifecycle, local/cloud storage and portable archives subject to existing opt-in and activation gates. Status bar communicates selection, row/column counts, progress, errors and save state without clutter.
- Use light neutral surfaces, restrained blue accents, compact readable typography, consistent spacing and original icons. Support keyboard navigation, visible focus, screen readers, zoom/reflow and smaller screens via collapsible panes and accessible dialogs. Do not imitate native OS window controls in the browser.
- Extensible menu/command registry for future control charts, capability, regression, DOE, ANOVA, multivariate and other tools; no placeholder commands presented as functional.

### Implementation sequence and acceptance
1. Before further UI expansion, inventory existing routes, components, commands, workflows and saved-state contracts; capture baseline screenshots and regression evidence. Design shell and command registry without rewriting statistical/data engines.
2. Integrate shell, resizable panes, navigator and worksheet tabs using existing dataset and workspace APIs; migrate existing import, preparation and analysis controls into menus/dialogs with feature parity.
3. Integrate universal plot designer and future statistical tools through shared command, dialog and result interfaces. Persist layout preferences separately from analysis data; ensure legacy workspace restore and full editability.
4. Verify empty, populated, multi-worksheet, import, analysis dialog, chart result, edit/reopen, save/restore, error and disabled states. Test keyboard/focus, zoom, responsive layout, Chromium/WebKit, large datasets, cancellation and no dead controls. Capture before/after screenshots and obtain owner visual acceptance. Run exact-head CI and full current-main regression; remediate regressions.
5. Submit a reviewable PR and isolated preview where authorized. No merge, deployment, import/cloud activation or access-policy change is authorized by this design amendment.

This is a cross-phase UI workstream, not evidence of implementation or closure of existing gates. Proposed pane proportions and menu grouping may be refined through owner review; the uncluttered desktop-style interaction model is mandatory.

## Roadmap

| Phase | Component | Scope | Status |
|---|---|---|---|
| 1 | Universal Data Engine | Upload, preparation, validation, dataset management | In progress — Phase 1.1 merged under owner-approved Option B; Phase 1.2 independently audited; conditional closeout |
| 2 | Universal Theme Engine | 24 themes, 15 palettes, custom themes | In progress — built-in theme and palette catalog implemented |
| 3 | Universal Plot Designer | Shared chart configuration and formatting | Planned |
| 4 | Advanced Marginal Plot Designer | Independent central and marginal plot selection | Planned |
| 5 | Basic Graphical Analysis | Histograms, boxplots, scatterplots, density plots | Planned |
| 6 | Statistical Computing Engine | Python, Pyodide, validated statistical algorithms | Planned |
| 7 | Statistical Process Control | Control charts and process monitoring | Planned |
| 8 | Process Capability | Normal and non-normal capability | Planned |
| 9 | Advanced Analytics | Regression, DOE, PCA and machine learning | Planned |
| 10 | Saved Analyses and Reporting | Dashboards, reusable analyses, report generation | Planned |

## Phase 1 — Current implementation priority

Build the data foundation before production plotting tools. Keep ingestion, storage, transformation and analysis data access independent of rendering libraries. Inspect existing repository architecture, dependencies, routes, design system, authentication, Supabase and Netlify configuration before selecting implementations.

- Import XLSX, XLS, XLSM (data only), CSV/TSV/TXT with configurable delimiters, JSON, clipboard data, manual entry and diverse teaching datasets. Resolve worksheet/table/named range/cell range selections where supported; disclose unavailable cached formulas and dynamic range limitations. Never execute macros or arbitrary formulas.
- Import wizard: source, location, parsing settings, preview, validation and registration. Support headers, ranges, encodings, locales, date formats and missing indicators.
- Central dataset registry: multiple datasets, stable dataset/row/column IDs, versioned schemas, source metadata, lineage, original and derived data, dependency warnings on replacement/deletion.
- Data explorer: virtualized grid, filtering, sorting, searching, editing, type overrides and dataset/column profiles. Separate display operations from persistent transformations.
- Non-destructive preparation: missing data, duplicates, type conversions, text/numeric transformations, calculated columns using safe expressions, subsets, joins, append, pivot/unpivot. Preview, undo/redo, reset, recipe and history. Never silently discard or impute observations.
- Variable selector: reusable schema-driven single/multiple X and Y, grouping, colour, size, symbol, facet, weight, frequency, time, subgroup, label and tooltip roles. Support one-to-one, one-to-many, many-to-one and many-to-many selections with explicit pairing semantics.
- Shared Analysis Data Provider: versioned dataset/column IDs, row selection, filters, missing/invalid policies, sorting, grouping, weighting, aggregation and exclusion metadata. Preserve paired row alignment and time order where required.
- Workspace: dataset manager, explorer, preparation, profiles, variable manager, history and future analysis navigation; retain data across navigation.
- Browser-first privacy: explicit opt-in for persistent/cloud storage, account isolation, IndexedDB evaluation, no raw data in telemetry, no silent uploads. Validate signatures, limits, decompression and malformed content; prevent script and spreadsheet formula injection.
- Performance: workers, cancellation, progress, virtualization, lazy profiling and memory-aware structures. Benchmark 10k, 50k, 100k and 500k rows across varying widths; publish measured limits, not guarantees.
- Tests: unit, integration, end-to-end, security, browser compatibility and performance. Independently validate descriptive statistics and document conventions.
- Deliver architecture diagrams, schemas, API contracts, statistical conventions, security assessment, performance results, test evidence, persona audits, developer integration guide and reviewable PR/preview where supported.

Phase 1 exit gate: complete, tested shared data workspace and analysis-ready data interface with stable identifiers, lineage and alignment. Validate using minimal test consumers. Do not build production marginal plots, themes or other chart tools in this phase.

### Phase 1 milestone register

| Milestone | Component | Status |
|---|---|---|
| 1.0 | Architecture planning | Established |
| 1.1 | Universal dataset core, worker and administrator lifecycle | Merged PR #437; 64 native tests passed, independent administrator and anonymous checks |
| 1.1a | Independent audit remediation | Merged; independent re-audit and all CI workflows passed |
| 1.1b | Universal data contract hardening | Merged under Option B; live registered/premium/special denial deferred before imports |
| 1.2.0 | Workspace resilience and import safety gates | N-03/N-04 resolved live for administrator; cooperative cancellation and binding tests passed; live non-admin gate open |
| 1.2 | Universal Data Import Wizard | Synthetic shell implemented and independently audited; conditional merge, integrated CI pending |
| 1.3 | Source parsers and file safety | Conditional entry; complete architecture hardening Package B before parser code; imports disabled until Package C acceptance |
| 1.4 | Interactive Data Explorer | Merged in PR #442 |
| 1.5 | Type inference and validation | Merged in PR #443 |
| 1.6 | Multi-dataset management UI | Merged in PR #444 |
| 1.7 | Statistical profiling | Merged in PR #445 after exact-head qualification |
| 1.8 | Non-destructive transformation | Merged in PR #446 after exact-head qualification |
| 1.9 | Universal variable selector | Merged in PR #447 after exact-head qualification |
| 1.10 | Analysis Data Provider | Merged in PR #448. [Execution register](PHASE_1_10_EXECUTION_REGISTER.md) |
| 1.11 | Workspace persistence | In qualification on open [PR #449](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449). [Execution register](PHASE_1_11_EXECUTION_REGISTER.md) |
| 1.12 | Security and performance integration | Planned; initial guards implemented |
| 1.13 | Final Phase 1 integration and audits | Planned |

Phase 1.1 evidence: [PR #437](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/437), [native CI](https://github.com/UpSkillSprint-Consulting/upskill-sprint/actions/runs/47460241144), [validation record](PHASE_1_1_VALIDATION.md). Do not interpret a successful preview build as live authorization or browser acceptance. Phase 1.1 merged with owner authorization; public release remains unauthorized.

Independent audit: [report](INDEPENDENT_ARCHITECTURE_AUDIT.md), [remediation tracker](AUDIT_REMEDIATION.md). Audit reproduced 34 tests and found 4 P1 issues; no P0. Full repository baseline failures reported independently, including 3 navigation regressions. No public release authorized.

Phase 1.7 uses exact empirical summaries for pinned data, with explicit resource outcomes for large category sets. A full pair matrix, hypothesis tests, preparation operations, and production graph authoring belong to later phases. [Profiling conventions](PHASE_1_7_STATISTICAL_CONVENTIONS.md) · [R verification](PHASE_1_7_REFERENCE_VALIDATION.md).

## Phase 2 — Universal Theme Engine

Centralize theme definitions and palettes; use adapters for rendering engines. Themes establish formatting defaults but users may override them, save custom themes and reset defaults. Include gallery, previews, favorites, import/export, accessibility and print checks.

Proposed 24 themes: QAT Professional, Minitab Classic, Seaborn Statistical, Scientific Publication, Dark Analytics, Minimal Monochrome, Tableau Inspired, Excel Modern, Engineering Blueprint, High Contrast, Colour-Blind Accessible, Nature Inspired, IEEE Technical, Economist Inspired, Financial Terminal, Corporate Executive, Pastel Statistical, Industrial Safety, Earth and Mineral, Modern Editorial, Ocean Analytics, Matplotlib Classic, ggplot Inspired, Neon Data Science. These are custom inspired presets, not official publisher/software themes.

Proposed 15 palettes: QAT Standard, Tableau Inspired, Seaborn Deep, Colour-Blind Friendly, Pastel, Dark and Bold, Earth Tones, Ocean, Viridis, Plasma, Inferno, Cividis, Cool to Warm, Grayscale, Neon. Separate categorical, sequential and diverging use cases.

### Built-in catalog

The [catalog](../../pyplot/core/theme-catalog.mjs) is the shared entry point for all 24 built-in themes and 15 palettes. Use `listThemes()` for display order, `getTheme(id)` for lookup, and `DEFAULT_THEME_ID` for QAT Professional. Use `listPalettes(kind)` to select categorical, sequential or diverging palettes and `getPalette(id)` to resolve a palette. Lookups return `null` for an unknown ID. Returned records and lists are immutable.

Each theme provides colors for the paper, plot, labels, axes and grid, along with typography, mark sizes and a default palette ID for each use case. Font and mark sizes are in CSS pixels. The [catalog checks](../../tests/pyplot-theme-catalog.test.js) cover palette references, immutable defaults and contrast of label and axis colors on the built-in surfaces.

### Plotly.js adapter

Pass `createPlotlyThemeTemplate(themeId)` from the [adapter](../../pyplot/core/plotly-theme-adapter.mjs) as `layout.template` in a Plotly.js figure. It maps chart surfaces, fonts, Cartesian axes, scatter sizes and default color scales. Figure-level layout and trace settings take precedence. Omitting the theme ID uses QAT Professional. An unknown ID raises `RangeError`. The [adapter checks](../../tests/pyplot-plotly-theme-adapter.test.js) cover all built-in themes and confirm that each template can be modified independently.

### Theme gallery

The administrator workspace gallery lets users browse all 24 presets and renders the selected theme over the same synthetic line chart. It loads the locally vendored Plotly.js 3.3.1 basic bundle when the gallery opens and uses a single chart instance. Chart formatting can override the plot background, text color and size, line and marker sizes, and categorical palette. Valid edits update the live chart and carry across preset selection for that chart. Reset to preset clears the overrides for the current selection. The gallery keeps overrides in memory during the authorized workspace session. Custom themes, favorites, theme import/export, and rendered-chart accessibility and print qualification remain planned.

## Phases 3–4 — Universal and Marginal Plot Designers

Build shared data selection, themes, formatting, axes, reference lines, layout, preview, output, edit and configuration persistence interfaces. Retain beginner presets and advanced independent plot controls. Original six presets: marginal histogram, boxplot, KDE, hexbin, regression and grouped marginal.

Advanced central options (14): scatter, grouped scatter, bubble, hexbin, 2D histogram, KDE contour, filled density contour, linear regression, polynomial regression, LOESS, robust regression, quantile regression, probability ellipse and residual scatter.

Independent top and right marginal options (13 each): histogram, boxplot, violin, KDE, rug, strip, beeswarm, ECDF, histogram + KDE, histogram + normal fit, histogram + custom distribution fit, raincloud and none.

Enforce statistical compatibility; theoretical combinations are not a promise of support. Align shared axes and paired observations. Plot settings must be recoverable through the original creation wizard. Preserve appropriate figure proportions, readability and accessibility.

## Phases 5–10 — Expansion

- Basic graphics: histograms, boxplots, scatterplots, density, violin, dot, probability, ECDF, bar and Pareto charts.
- Statistical engine: reusable validated calculations, explicit conventions, browser workers and optional Pyodide; no user Python installation. Validate dependencies and runtime performance. Earlier phases may need minimal validated statistical routines; phase 6 consolidates and expands them.
- SPC: I-MR, X-bar R/S, P, NP, C, U, G, T, EWMA and CUSUM; preserve subgroup and sequence semantics.
- Capability: normal/non-normal distributions, specification limits, capability estimates and uncertainty.
- Advanced: regression diagnostics, DOE, PCA, clustering, reliability, forecasting and predictive quality.
- Reporting: saved analyses, dashboards, workspace restoration, export and reproducibility.

## Rules for AI agents and developers

1. Read this roadmap and existing repository instructions before changing UpSkillSprint Plotly.
2. Verify actual implementation status, open PRs and dependencies; do not infer completion from this plan.
3. Work on the authorized phase only. Do not skip ahead without explicit approval. Implement shared services rather than duplicating upload or preparation logic per plot.
4. Preserve existing website functionality, authentication, access controls and design conventions.
5. Use dedicated branches and PRs; do not merge or deploy to production without explicit approval.
6. Validate statistical correctness against independent reference outputs (Excel, Python, R or Minitab as appropriate); document conventions and tolerances.
7. Conduct separate persona audits: software architect, frontend engineer, backend/database engineer, data engineer, data scientist, applied statistician, quality engineer, UI/UX designer, accessibility specialist, cybersecurity specialist, privacy/governance specialist, performance engineer, QA engineer, educational technology specialist, deployment engineer, maintainability reviewer and end-user workflow reviewer. Fix defects and retest; report evidence and blockers.
8. Update roadmap status and decision records in the relevant PR when work is verified. Distinguish planned, in progress, blocked, in review and complete. Do not mark a phase complete until its acceptance criteria are satisfied.
9. Document intentional deviations, unresolved limitations, dependency changes and migration impacts. Avoid speculative features or nonfunctional controls.

## Progress and decision log

| Date | Decision | Evidence |
|---|---|---|
| 2026-12-04 | Establish ten-phase roadmap; prioritize independent shared data engine | Product planning discussion |
| 2026-12-04 | Phase 1.1 automated validation passed; retain draft pending live browser acceptance | PR #437, CI run 47460241144, integrated validation record |

This document is a living engineering reference, not evidence that any feature has been implemented.
