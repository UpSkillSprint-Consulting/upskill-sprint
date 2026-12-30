# UpSkillSprint Plotly — Development Roadmap

## Standing rule: no accidental GitHub mentions

**Mandatory for every AI agent and everyone contributing on GitHub.** In PR #632, unfilled
`@CR@`-style placeholders notified 12 unrelated GitHub users.

- Never write `@` directly before a word in commits, PR titles or descriptions, issue or PR comments, or review replies. GitHub notifies that user as soon as the text is saved.
- Wrap code, decorators, email addresses, handles, and any example username in backticks, for example `@media` or `hello@upskillsprint.com`. PR titles are plain text, so reword a title to avoid such a mention.
- Never use placeholders delimited by at signs, such as `@NAME@`. Use `{{NAME}}` instead.
- Only tag a person when Ernest explicitly asks you to tag that person.
- Fill in every placeholder and check for stray mentions before saving or publishing any PR text. Check commit messages before committing.
- If someone was pinged by mistake, fix the text right away and tell Ernest. Do not repeat the bare mention and never force-push.
- Run `node scripts/check-stray-mentions.mjs <file>` on saved PR text, comments, and commit messages before publishing. The read-only workflow `.github/workflows/no-stray-mentions.yml` is a backstop; it cannot prevent the first notification.

Status: Phase 1 substantially implemented with outstanding acceptance gates; Phase 2 in progress; Phase 2A planned. Verify live status against repository.
Established: 2026-12-04.

## Mission

Build a reusable browser-based graphical and statistical analytics platform inside UpSkillSprint. Upload once, prepare once, analyze and visualize many times. Users must not need to install Python. Plotly.js is the primary proposed interactive rendering engine; browser-based Python/Pyodide and scientific graphics are optional engines subject to compatibility validation.

## Development access policy

PyPlot is open only to administrators and to accounts an administrator has individually granted access at `/admin-pyplot-access` (approved by the owner on 2026-12-28), until the owner explicitly approves public release. Verify the administrator role or the `pyplot` tool grant through server-managed authorization, deny access on errors, and enforce the same policy on all protected workspace routes, data services and APIs. A visible navigation link does not grant access. Never automatically relax this policy when a development milestone completes.

## Owner-directed UI architecture — Minitab-inspired workspace (2026-12-12)

The owner approved a clean Minitab-inspired desktop-style workspace as the target UI, replacing the crowded dashboard concept. This is a browser application with original UpSkillSprint branding, not a pixel-for-pixel clone. This direction governs all future phases and supersedes conflicting presentation choices only; existing functional, security, statistical, performance and activation requirements remain binding.

### Approved visual reference — preferred full desktop-style mockup

The owner's second explicit selection is the light-gray UpSkillSprint PyPlot mockup with labeled toolbar buttons and four centered welcome actions, not the simplified schematic. Treat the following layout specification as the controlling visual acceptance baseline:

- At desktop widths, use a thin branded title strip, then a single compact text menu row (File, Edit, Data, Calc, Stat, Graph, View, Tools, Assistant, Help), then one labeled icon toolbar. Leave out a menu or command until it is supported; DOE, Assistant and Dot Plot are currently omitted. No large website navigation or dashboard header inside the workbench.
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

- Navigator tree: project root, expandable Worksheets, Analyses, Graphs and Reports groups, counts and semantic icons; selection opens the associated worksheet or result. Avoid duplicate underlying objects when a graph is referenced in multiple groups. Each result is listed once: statistical output (statistical profile, capability, control charts, regression) under Analyses and other plots under Graphs. Setups saved from Analysis setup have their own Saved setups group, shown only when there are any. The Reports group is left out until Phase 10 adds reports.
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
- Results include interactive charts, statistical tables and diagnostics. New plots and analyses that produce saved results must open their full setup in the shared **Edit analysis** panel beside the selected result. On narrow screens, the editor stacks above the result. Keep search and Apply/Discard available while settings scroll. Apply updates the same saved result, preserving its source, formatting and applicable customization. Discard, Close and Escape leave the saved result untouched.
- Register each new worksheet-based result's setup factory in `pyplot/core/worksheet-plot-setups.mjs` and use its result kind as the command's `plotType`. The creation flow and docked editor share this factory and its validation. A variant of an existing plot can reuse that plot's editor. Test opening the saved result, changing a setting, applying, discarding, and reopening or restoring it with its customization intact.
- Use the shared settings sidebar for plot, analysis and tool configuration. Give settings controls accessible labels and organize related fields with disclosure summaries or fieldset legends. The sidebar indexes this structure, opens the relevant section, and focuses the existing control. New controls belong in the original form so navigation, validation, and saved settings use the same implementation.
- File menu handles project lifecycle, local/cloud storage and portable archives subject to existing opt-in and activation gates. Status bar communicates selection, row/column counts, progress, errors and save state without clutter.
- Use light neutral surfaces, restrained blue accents, compact readable typography, consistent spacing and original icons. Support keyboard navigation, visible focus, screen readers, zoom/reflow and smaller screens via collapsible panes and accessible dialogs. Do not copy Windows or macOS window chrome. Owner decision (2026-12-14): menu tools open as non-modal, Minitab-style tool windows that float over the workspace and can be moved, resized, maximized, stacked, cascaded and closed, using PyPlot-styled, labelled, keyboard-operable controls; the plot area (output only) and the worksheet stay docked behind them; on small screens a tool window fills the viewport.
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
| 1 | Universal Data Engine | Upload, preparation, validation, dataset management | Substantial implementation merged; limited private CSV qualification; full acceptance and activation gates remain |
| 2 | Universal Theme Engine | 24 themes, 15 palettes, custom themes | In progress — #455–#459 merged; remaining UI and qualification in 2A |
| 2A | Universal Application Shell | Approved desktop-style workspace, migration and qualification | In progress — [2A.01 baseline](PHASE_2A_01_BASELINE.md), [2A.02 design foundation](PHASE_2A_02_DESIGN_FOUNDATION.md), [2A.03 command routing](PHASE_2A_03_COMMAND_ROUTING.md) and [2A.13 operation management](PHASE_2A_13_OPERATION_MANAGEMENT.md); mandatory before Phase 3 |
| 2B | Statistical Computing Foundation | Validated numerical contracts and renderer qualification | 2B.01 authorized from the PR #472 merge. Phase 2B remains mandatory before Phase 3. |
| 3 | Universal Plot Designer | Shared chart configuration and formatting | Planned |
| 4 | Advanced Marginal Plot Designer | Independent central and marginal plot selection | Planned |
| 5 | Basic Graphical Analysis | Histograms, boxplots, scatterplots, density plots | Planned |
| 6 | Statistical Computing Engine | Python, Pyodide, validated statistical algorithms | Planned |
| 7 | Statistical Process Control | Control charts and process monitoring | Planned |
| 8 | Process Capability and Measurement Systems | Capability and MSA | Planned |
| 9 | Advanced Analytics | Regression, DOE, PCA and machine learning | Planned |
| 10 | Saved Analyses and Reporting | Dashboards, reusable analyses, report generation | Planned |
| 11 | Final Product Qualification | Integrated acceptance and operational readiness | Planned |

### Proposed Phase 9 workstream — ML Studio

Read the [ML Studio master implementation plan v1.9](PyPlot_ML_Studio_Master_Implementation_Plan.md), the [24 original + 8 re-audit finding remediation matrix](PyPlot_ML_Studio_Audit_Remediation.md), and the [agent execution register](PyPlot_ML_Studio_Execution_Register.json). The [canonical dependency matrix](DEPENDENCY_MATRIX.json) alone defines package and gate ordering, including Phase 6 and Phase 9 entry prerequisites. ML00 is reconciliation only; a separately approved, isolated R1 runtime/UX spike precedes production contracts. The first integrated regression slice is ML10; later capabilities are independent default-off vertical slices, not deferred to a single integration. R1 prototypes stay under excluded scripts/pyplot-ml-experiments/; verify actual path reservations. ML-GATE-R5-ACTIVATION is a separate owner activation gate and later optional capabilities (including SHAP) require explicit scoped disposition via ML-GATE-R6-SCOPE. ML20 adds qualified PDP, ICE and one-dimensional numeric ALE alongside independent permutation importance, stays independent of ML19, and requires explicit owner-signed disposition of any method-wide exclusions. The v1.3 plan also defines a model-aware chart selector (Recommended/All applicable/Custom), shared task diagnostics and estimator-specific chart profiles delivered by existing slice owners, with persisted presentation choices separate from model identity, explicit bounded extra analysis, no hidden fit/score and qualified frozen export. Chart themes use the existing dynamic PyPlot catalog and supported saved custom themes (all-graphs default and individual overrides); preserve semantic palettes, restore/export styling and model identity. Standalone Python reproduction is mandatory for every included ML method and analysis operation: independent runnable .py and .ipynb with editable CSV/Excel input, pinned environment, exact replay/template, selected diagnostic charts and themes, clean offline CPython/Jupyter execution and privacy-safe frozen download. ML06 shared seam, ML08 engine, ML09 chart/UI and ML10 first integrated release deliver base export before activation; later slices own their adapters and tests; ML18 expands exports, not a prerequisite for earlier slices. ML21/22/26 independently verify combined/per-method reproducibility. ML07 owns the dedicated EDA and Data Profiler before fitting: structural-only pre-split health, fixed authorized development-row scope, reused PyPlot numeric/discrete/paired profiling and chart primitives, descriptive summary, missingness/quality, distributions, frequencies, correlation heatmap/pair counts, scatter matrix, target and split diagnostics, read-only warnings and user-selected chart/theme settings. ML06 provides safe scoped adapters/frozen/export seams; ML10 integrates required core in the first slice (no dependency on ML18); selected EDA exports execute offline as .py/.ipynb. No held-out measurement or target exposure, automatic cleaning or duplicate result slots. Optional views individually qualified and disabled with reason; ML21/22/26 review relevant scope. v1.6 adds explicit duplicate removal/keep/group policy in ML06/07 and initial ML10 integration, percentile winsorization and IQR clipping in ML11.05 (fold-local caps, no hidden row deletion), priority standalone DecisionTreeRegressor (ML11) and DecisionTreeClassifier (ML13; multiclass ML14), and six named ML23 gated qualification targets: XGBRegressor, XGBClassifier, CatBoostRegressor, CatBoostClassifier, LGBMRegressor, LGBMClassifier. Separate browser feasibility, per-estimator evidence, selectable diagnostics and offline exports; report unavailable named targets, no remote fallback or automatic activation. v1.7 hybrid execution: every intended model pursues complete Local Python export regardless of browser qualification. Browser + Local, Local Only and Not Qualified per operation/composed recipe; qualified local-only models remain selectable/configurable in builder, browser run disabled with reason, validated untrained draft exports .py/.ipynb and pinned dependencies without worker/fitted result, selected charts and themes calculated locally; no fake metrics or automatic external result import. ML06/05/07/08/09/10 deliver shared draft export; later slices own local adapters, ML23 all six named local-first targets, ML21/22/26 review. No browser prerequisite/gate waiver, remote compute or silent substitution. v1.8 names eight ML24 clustering methods (KMeans, AgglomerativeClustering, DBSCAN, HDBSCAN, GaussianMixture, SpectralClustering, MeanShift, Birch) and four ML25 anomaly methods (IsolationForest, LocalOutlierFactor, OneClassSVM, EllipticEnvelope); ML26 independently reviews each method/mode and local execution. Qualified no-target draft exports, model-specific selectable charts/themes, independent local-first qualification regardless of browser feasibility, explicit inductive vs fit-only semantics, noise/metric/threshold caveats and named blockers/owner disposition; existing gate, dependencies and ownership unchanged. v1.9 explicitly names Polynomial Regression as editable ML11.05 preset using existing PolynomialFeatures and qualified LinearRegression/Ridge or optionally Lasso/ElasticNet, also manually composable. ML06/05 generic manifest/preset seam; ML12 fitted/conditional curves, term diagnostics and extrapolation; ML15 joint degree/regularization tuning, ML16 actual validation/degree curves, ML20 raw-predictor effects. No new estimator count, package, reverse dependency or engine; both local drafts before fit and verified local-only mode where browser blocked. No existing roadmap status, phase prerequisite or deployment authorization is changed. Owner approval and independent evidence are required before progression/activation.

On 2026-12-29 the owner approved a [limited exception](ML_STUDIO_OWNER_DECISIONS.md): ML01 to ML10 may be built, switched off for users, before the exits of Phases 1, 2, 2A, 2B and 3 to 8 are accepted. No phase exit is waived for other work, and the exception ends at ML-GATE-R5-ACTIVATION. ML11 and later need a separate decision at ML-GATE-R6-DEVELOPMENT.

## Phase 1 — Data foundation and outstanding acceptance

Build the data foundation before production plotting tools. Keep ingestion, storage, transformation and analysis data access independent of rendering libraries. Inspect existing repository architecture, dependencies, routes, design system, authentication, Supabase and Netlify configuration before selecting implementations.

- Import XLSX, XLS, XLSM (data only), CSV/TSV/TXT with configurable delimiters, JSON, clipboard data, manual entry and diverse teaching datasets. Resolve worksheet/table/named range/cell range selections where supported; disclose unavailable cached formulas and dynamic range limitations. Never execute macros or arbitrary formulas.
- Open file window (replaced the seven-step import wizard): a tab per sheet, first row, column names, column and type choices, a worksheet preview and an Options window, then validation and registration. Support headers, ranges, encodings, locales, date formats and missing indicators.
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
| 1.3 | Source parsers and file safety | #440/#441 merged; full parser acceptance and activation gates remain open |
| 1.4 | Interactive Data Explorer | Merged in PR #442 |
| 1.5 | Type inference and validation | Merged in PR #443 |
| 1.6 | Multi-dataset management UI | Merged in PR #444 |
| 1.7 | Statistical profiling | Merged in PR #445 after exact-head qualification |
| 1.8 | Non-destructive transformation | Merged in PR #446 after exact-head qualification |
| 1.9 | Universal variable selector | Merged in PR #447 after exact-head qualification |
| 1.10 | Analysis Data Provider | Merged in PR #448. [Execution register](PHASE_1_10_EXECUTION_REGISTER.md) |
| 1.11 | Workspace persistence | Merged; separate qualification and activation gates remain, [PR #449](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449). [Execution register](PHASE_1_11_EXECUTION_REGISTER.md) |
| 1.12 | Security and performance integration | Partial integration merged #452/#454; remaining gates tracked separately |
| 1.13 | Final Phase 1 integration and audits | Partial private-staging qualification #452/#454; full acceptance not established |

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

The administrator workspace gallery lets users browse all 24 presets and renders the selected theme over the same synthetic line chart. It loads the locally vendored Plotly.js 3.3.1 basic bundle when the gallery opens and uses a single chart instance. Chart formatting can override the plot background, text color and size, line and marker sizes, and categorical palette. Valid edits update the live chart and carry across preset selection for that chart. Reset to preset clears the current overrides. Save as custom theme writes the selected preset ID, validated overrides, and a unique name to browser storage scoped to the verified administrator account. Applying a saved theme restores the preset and formatting. Favorites, theme import/export, and rendered-chart accessibility and print qualification remain planned.

## Phase 2A — Universal Application Shell (mandatory continuity milestone)

Owner-directed roadmap revision, 2026-12-12. Preserve all ten original phases and both approved UI states. Phase 2A remains a delivery gate for Phase 2B acceptance and Phase 3. Phase 1 and Phase 2 retain their own acceptance criteria. PR #459 established the named-theme service checkpoint. Complete remaining renderer-independent theme services within the shared shell sequence. Integrate remaining theme UI, favorites, import/export and print/accessibility qualification into 2A. Use existing supported consumers and explicitly labeled synthetic fixtures to qualify the shell. Expose commands when their implementations are supported.

### Continuity audit register

| ID | Priority | Required remediation and evidence |
|---|---|---|
| A01 | High | Reconcile milestone status against merged PRs and separate acceptance/activation evidence. |
| A02 | Critical | Make 2A a mandatory dependency of Phase 3; maintain execution ledger. |
| A03 | High | Stop adding independent layouts; integrate theme UI through shared shell. |
| A04 | High | Replace anchor navigation with shared command routing while preserving access to existing functions. |
| A05 | High | Qualify virtualized worksheet scrolling/editing; preserve stable row/column IDs, typed values and historical read-only versions. |
| A06 | Critical | One canonical versioned analysis configuration shared by inspector and full wizard; transactional apply/cancel and validation. |
| A07 | High | Separate application design tokens from chart themes; explicit chart overrides take precedence. |
| A08 | High | Stable result IDs and tab lifecycle; closing a view never deletes an analysis. |
| A09 | High | Versioned layout/view preferences separate from analysis data; legacy restore and migration tests. |
| A10 | High | Renderer mount/resize/suspend/purge lifecycle; bound inactive chart resources. |
| A11 | Medium | Attach both original approved raster references when available; owner screenshot comparison required. |
| A12 | Critical | Preserve authorization at command, service, worker and commit boundaries; fail closed and purge on revocation. |
| A13 | High | Capability-aware registry with explicit disabled reasons and no dead controls. |
| A14 | High | Responsive pane collapse, toolbar overflow, accessible splitters and keyboard focus. |
| A15 | High | Establish validated computation interfaces before consumers; Phase 6 consolidates rather than duplicates earlier routines. |
| A16 | High | Map every existing browser fixture and workflow to migrated commands; preserve assertions and regression fingerprints. |
| A17 | High | Shared task ownership, progress, cancellation, stale-response rejection and recovery. |
| A18 | High | Dirty-state and undo/redo transaction semantics, unsaved-project prompts and conflict handling. |

### Implementation packages and dependencies

| Package | Deliverable | Dependencies |
|---|---|---|
| 2A.01 | Inventory routes, modules, commands, feature parity, baseline screenshots, CI and unresolved predecessor gates | Existing code |
| 2A.02 | Application design tokens and semantic SVG registry | 01 |
| 2A.03 | Command/capability registry, authorization and keyboard routing | 02 |
| 2A.04 | Shell, compact menus, toolbar, resizable panes and status bar | 03,13 |
| 2A.05 | Project navigator and stable identity mapping | 04 |
| 2A.06 | Worksheet integration, virtual grid, tabs and safe editing | 04 |
| 2A.07 | Import, validation, profiling and transformation migration | 06 |
| 2A.08 | Results manager, tab lifecycle and renderer cleanup | 05,07,09,13 |
| 2A.09 | Shared dialog and analysis configuration interfaces | 03,13 |
| 2A.10 | Contextual Graph Options inspector and full-edit synchronization | 08,09 |
| 2A.11 | Theme integration and remaining Phase 2 UI acceptance | 10 |
| 2A.12 | Project persistence, view preferences, migration and restore | 05–11,13 |
| 2A.13 | Shared operation management and cancellation | 03; integrate before asynchronous consumers |
| 2A.14 | Responsive and accessibility qualification | 04–13 |
| 2A.15 | Feature parity, security, performance and current-main regression | 01–14 |
| 2A.16 | All 17 specialist audits, remediation and re-audit | 15 |
| 2A.17 | Owner visual acceptance of both approved states | 16 |

### Architecture and state contracts

Keep the existing data registry, worker transport, analysis data provider, transformations, authorization and persistence services authoritative. Migrate presentation incrementally using adapters, not a parallel data engine or wholesale framework rewrite. The shell owns presentation; the application controller owns commands, task lifecycle and transactions; project/result managers own identities; analysis definitions own schema, validation, computation and renderer adapters. Security applies across all layers.

A tool registration declares stable ID, category, semantic icon, capability predicate, configuration schema/version, variable roles, validation, computation adapter, result renderer, edit/restore adapter and disposal behavior. Lifecycle: select → configure → validate against pinned data → execute → display → save → reopen full configuration. No tool reads worksheet DOM or storage directly. Statistical conventions, tolerances and independent reference evidence remain mandatory.

Keep dataset, analysis, result, view, layout, chart theme, operation and save state distinct. Worksheets reference dataset versions, not copies. Results record analysis revision and source version; source changes must not silently change saved results. Inspector and wizard edit the same canonical configuration through draft/validate/commit transactions; cancel preserves prior state. Persist layout preferences separately, with account scoping and safe defaults. Do not introduce new raw-data persistence without existing consent. Undo/redo must respect transaction boundaries and not silently undo remote publication. On project switch, sign-out or revocation, cancel tasks and dispose stale renderers; reject late responses.

### Delivery and acceptance

Use reviewable incremental PRs with dependency order and exact-head evidence. Establish a baseline on current main before implementation; preserve existing tests, document intentional fixture migration, and compare full regression fingerprints against current main. No merge, deployment, production migration, access-policy change or import/cloud activation is implied. Track engineering, external qualification, owner approval and activation separately.

Exit checklist: approved empty and populated layouts; six distinct semantic SVGs; all existing workflows reachable; worksheet virtualization/editing; navigator and result tabs; inspector/full-wizard synchronization; theme integration; save/restore and legacy migration; authorization and consent; Chromium/WebKit; measured resource cleanup and performance against documented baseline; keyboard, zoom/reflow and assistive technology; full regression; all 17 specialist findings remediated; owner visual acceptance. Capture 1120×640 and 1600×900 plus narrow viewport, inspector open/closed, multi-analysis, errors, disabled states and restore. Human acceptance cannot be substituted by AI persona reviews. Unavailable original images, external testing or owner decisions remain explicit gates.

### Current development checkpoint (2026-12-12)

Merged #439–#448 include import wizard, parser foundation/adapters, explorer, validation, dataset management, profiling, transformation, selector and provider. #449 persistence and #451 publisher follow-up merged; #452 qualified limited administrator CSV on private staging and #454 added fresh authorization before registry commit. These do not close all Phase 1 parser/security/performance/independent acceptance or production activation gates. PRs #455–#459 merged the catalog, adapter, gallery, overrides and named themes. PR #459 passed 22 applicable checks on `503c9aa` and merged at `904f048`. PR #460 updated the roadmap. [2A.01 baseline](PHASE_2A_01_BASELINE.md) records fresh local evidence and predecessor gates. Recheck live status and exact-head evidence before each implementation package.

## Second-pass architecture audit — binding continuity requirements

Owner approved incorporation of findings B01–B30. These are planning requirements, not implementation evidence. Retain A01–A18, all 17 Phase 2A packages, both approved UI states and all predecessor acceptance/activation gates. Expanded tool families are roadmap scope, not permission to implement out of sequence.

| ID | Priority | Requirement and acceptance evidence | Delivery owner |
|---|---|---|---|
| B01 | Critical | Explicit entry/exit gates and acyclic dependency graph for every phase; validate before work starts | All phases |
| B02 | Critical | Shared validated numerical contracts before dependent plots; no duplicated renderer-side statistical methods | 2B |
| B03 | Critical | Inventory actual vendored Plotly trace support, bundle versions, lazy loading, fallback and export compatibility; test each enabled trace | 2B/3 |
| B04 | High | Typed cell/range editing, row/column insert/delete/reorder, worksheet create/duplicate/rename/delete; atomic validation and stable IDs | 2A.06 |
| B05 | High | Range/row/column selection, keyboard navigation, copy/cut/paste and paste-special; transactional undo, clipboard security and accessibility | 2A.06 |
| B06 | High | Reuse safe calculated-column expression engine; dependency DAG, cycle detection, typed errors, no arbitrary code or macro execution | 2A.07/2B |
| B07 | Critical | Specify numeric precision, locale, dates/time zones, categorical order, missing/invalid distinctions, units and display versus stored values | 2A.06/2B |
| B08 | Critical | Explicit frozen/manual/live refresh policies, stale badges, revision tracking, cancellation and atomic result publication | 2A.08/2A.12 |
| B09 | Critical | Record algorithm and schema versions, input revision, parameters, exclusions, seed and runtime provenance | 2B |
| B10 | High | Versioned output document schema for tables, charts, diagnostics, warnings, methodology and provenance | 2A.08 |
| B11 | High | Shared chart formatting schema with tool-specific extensions, full wizard parity and statistical/decorative line separation | 3 |
| B12 | Medium | Linked brushing/selection via stable row IDs; explicit filter application, no silent statistical recomputation | 3–5 |
| B13 | High | PNG/SVG and qualified print/report export, dimensions, fonts, metadata and unsupported-format handling | 3/10 |
| B14 | Critical | Crash recovery, committed checkpoints, dirty state, recovery prompts and failure injection | 2A.12 |
| B15 | Critical | Versioned project/config/result migrations, legacy fixtures, unsupported-version rejection and rollback compatibility | 2A.12/all |
| B16 | Critical | Concurrent edits, optimistic revision checks, offline recovery, no silent overwrite, preserve existing cloud gates | 2A.12 |
| B17 | High | Calibrated latency, memory and resource budgets with repeatable hardware/browser/workload evidence | 2A.15/all |
| B18 | Critical | Separate display reduction from full statistical input; disclose sampling and preserve row mapping | 3–9 |
| B19 | Critical | Dependency pinning, integrity, vulnerability/license inventory, CSP and untrusted content tests | All |
| B20 | High | Consent, retention/deletion, account isolation and redacted diagnostics; verify cleanup | All |
| B21 | High | Browser/OS/version matrix for Chrome, Edge and Safari. Record browser and device qualification separately from engine fixtures. | 2A.14/11 |
| B22 | High | Accessible chart alternatives, semantic tables, keyboard/focus, zoom and human assistive technology evidence | 2A.14/all |
| B23 | Critical | Independent statistical reference fixtures, edge cases, property tests and visual regression | 2B/all |
| B24 | Critical | Default-off feature flags, isolated staging, migration compatibility, rollback rehearsal and separate activation | 11/all |
| B25 | High | Privacy-preserving error codes, timing and resource diagnostics; never log raw observations, credentials or confidential labels | All |
| B26 | High | Contextual help, worked examples, assumptions and interpretation; validate against method conventions | 3–10 |
| B27 | Critical | Versioned tool registration and compatibility contract, extension tests, no direct DOM/storage coupling | 2A.09/2B |
| B28 | Critical | Machine-readable requirements, dependency and evidence register with exact-head provenance and separate external gates | 2A.01/all |
| B29 | High | Attach original approved mockups when available; measurable screenshot comparisons and owner signoff | 2A.17 |
| B30 | High | Master tool capability inventory with phase, dependencies, schema, reference fixtures and actual status | 2A.01/2B |

### Phase 2A refinements (no renumbering)

Worksheet: support single/multiple cell edits, ranges, row/column/all selection, copy/cut/paste/paste-special, insert/append/delete/reorder, rename/type changes, safe calculations, numeric/date/unit formatting, sort/filter/search/replace, worksheet lifecycle, keyboard navigation and virtualized rows/columns. Preserve historical versions read-only; edits create controlled revisions, validate atomically and retain lineage. Display formatting never changes stored precision. Distinguish view sorting/filtering from persistent transformations.

Result manager: implement versioned result documents containing typed summary/table/chart/diagnostic/warning/methodology/provenance blocks with stable IDs and accessible alternatives. Establish frozen snapshot, manual refresh (default) and opt-in live refresh policies. Source edits mark dependent results stale; live refresh runs only on valid committed revisions, coalesces changes, cancels obsolete work and publishes atomically. Preserve previous result on failure and retain execution provenance within existing consent and resource limits. Never silently change historical reports. Control-chart refresh must preserve baseline/frozen-limit semantics unless explicitly re-estimated.

Chart inspector: retain the approved uncluttered design; common formatting groups are contextual/collapsible and advanced controls remain in the full wizard. Phase 2A establishes contracts and supported existing consumers; Phase 3 delivers general chart formatting. No fake controls or premature statistical tools.

### Phase 2B — Statistical Computing Foundation (mandatory before Phase 3)

The owner authorized 2B.01 from merged PR #472. The inventory can proceed with focused validation and existing evidence. Broader browser, device and reference-host performance qualification can run at milestones, with outstanding release checks carried forward to production activation. Phase 2A and Phase 2 theme acceptance remain prerequisites for Phase 2B acceptance. Assess open predecessor requirements against each proposed consumer before dependent implementation. See the [2B.01 inventory and qualification record](PHASE_2B_01_NUMERICAL_INVENTORY.md).

| Package | Deliverable | Dependency |
|---|---|---|
| 2B.01 | Inventory existing numerical routines and reference fixtures; define reuse boundaries and tool inventory | Merged PR #472 |
| 2B.02 | Versioned computation request/result schemas, typed data and numerical conventions | 01 |
| 2B.03 | Worker execution adapter, cancellation, deterministic seeds, resource and error contracts | 02 |
| 2B.04 | Minimal validated primitives needed by first graph consumers: summaries, quantiles, bins, paired alignment and distributions as required | 02,03 |
| 2B.05 | Independent reference harness, method-specific tolerances, edge/property/metamorphic tests | 02–04 |
| 2B.06 | Renderer capability matrix and qualified lazy-loading strategy | 01 |
| 2B.07 | End-to-end reference consumer, provenance, restore/edit and result schema compatibility | 03–06 |
| 2B.08 | Exact-head regression, performance, specialist audit and remediation | 01–07 |

Each method declares ID/version, typed roles, assumptions, missing policy, estimator conventions, numerical tolerance, reference data, failure outcomes and stochastic seed where applicable. Distinguish sample/population variance, within/overall capability, subgroup/time ordering and distribution conventions. Test constant, insufficient, extreme, ill-conditioned and missing data. No arbitrary Python execution or required user Python installation. Optional Pyodide requires separate compatibility/security/resource qualification. Phase 6 expands these same contracts; each earlier tool must implement and validate its own required algorithms before exposure, including KDE, regression variants, probability ellipses and distribution fits.

Renderer matrix must test actual bundle support for scatter, scattergl, histogram, box, violin, heatmap, contour, histogram2d, surface, scatter3d, coordinated subplots and SPC shapes/annotations. Unsupported traces remain unavailable until qualified. Avoid full bundle startup loading without measurement. Statistical calculations always use the declared full input; display sampling/aggregation is separate and disclosed.

### Phase dependencies and acceptance

| Phase | Entry dependency | Exit evidence |
|---|---|---|
| 1 | Approved architecture | Data contracts, parser/security, persistence and integration qualification; activation separate |
| 2 | Qualified relevant data interfaces | Catalog, adapters, custom themes, favorites, import/export, print/accessibility; UI integration completed with 2A |
| 2A | Stable Phase 2 service checkpoint and dependency review | Existing 17 packages, feature parity, owner visual acceptance |
| 2B | 2A and 2 accepted | Eight packages, validated reference consumer and renderer matrix |
| 3 | 2B | Shared designer, formatting, full edit/restore, exports and validated methods |
| 4 | 3 | Compatible central/marginal combinations, alignment and independent method validation |
| 5 | 3,4 | Basic graphics inventory and validated outputs |
| 6 | 2B,5 | Expanded descriptive/inferential computation and reference qualification |
| 7 | 6 | SPC methods, sequence/subgroup/limit semantics and reference validation |
| 8 | 6,7 | Capability and measurement systems, estimator/assumption validation |
| 9 | 6–8 | Advanced methods, diagnostics and independent reference qualification |
| 10 | 3–9 | Reporting, saved analyses, reproducibility and export qualification |
| 11 | 1–10 including 2A/2B | Integrated release qualification and separate explicit activation decision |

Phase 2/2A joint exit avoids a circular dependency: 2A entry requires stable theme services, not completed theme UI. All phases require exact-head CI, current-main regression, security, accessibility, performance and specialist review appropriate to scope. Maintain a dependency impact register for outstanding earlier gates; do not treat merged status as acceptance. No dependent feature may bypass a relevant unresolved gate.

### Expanded statistical tool inventory

Maintain stable tool IDs and phase assignments, dependencies, input roles, configuration versions, reference fixtures, renderer capabilities and implementation status. Initial scope: Phase 4 marginal plots and fits; Phase 5 scatter, histogram, box, violin, dot, ECDF, Pareto, bar, heatmap and probability plots; Phase 6 descriptive summaries, frequencies, cross-tabs, covariance/correlation, Z/t/proportion/variance/chi-square/nonparametric tests, ANOVA/GLM/multiple comparisons, power/sample size and probability distributions; Phase 7 I-MR, X-bar R/S, P/NP/C/U/G/T, EWMA/CUSUM and qualified additional monitoring; Phase 8 normal/non-normal/attribute/between-within capability, crossed/nested Gage R&R, attribute agreement, bias, linearity and stability; Phase 9 linear/multiple/polynomial/weighted/logistic/robust/nonlinear regression, factorial/fractional/screening/response-surface/mixture DOE, PCA/factor/clustering/discriminant/multivariate monitoring, Weibull/survival/censoring, time series/forecasting and predictive validation; Phase 10 reporting and reproducible projects. Inventory is not a claim of implementation or authorization to skip phases.

### Performance, compatibility and operational qualification

Initial proposed calibration targets (not measured guarantees): warm interaction-ready <2s; menu and selection p95 <100ms; scrolling near 60 FPS on qualified workload; cached tab switch p95 <300ms; 10k-point chart <1s and 100k <3s; cancellation acknowledgement <250ms; no unbounded repeated-open/close growth. Before acceptance define reference hardware, browser versions, cold/warm conditions, dataset widths/types, repetition counts, percentile method, memory measurement and cleanup thresholds. Preserve stricter existing accepted budgets. Changes require documented evidence and approval, never retrospective threshold relaxation. Test 10k/50k/100k/500k and existing larger qualified shapes; distinguish UI latency, worker computation and renderer time.

### Phase 11 — Final Product Qualification

Maintain continuous qualification throughout earlier phases. Final packages: (11.01) reconcile all requirement and tool registers, (11.02) integrated browser/device/accessibility and statistical reference regression, (11.03) security/privacy/supply-chain and recovery qualification, (11.04) authorized isolated exact-candidate preview and private administrator staging, (11.05) rollback rehearsal, compatible schema migration and privacy-safe monitoring, (11.06) independent specialist remediation and owner visual/functional acceptance, (11.07) release decision and operational handoff. Production activation is a separate explicit owner decision, never implied by engineering completion. Preserve administrator-only access and default-off import/cloud flags until separately authorized. No automatic deployment or merge.

### Master evidence and documentation governance

During 2A.01 inventory existing equivalent documents before creating new ones. Establish canonical machine-readable MASTER_REQUIREMENTS.json, STATISTICAL_TOOL_REGISTRY.json and DEPENDENCY_MATRIX.json (or existing equivalents), with stable IDs, phase/package, dependency IDs, acceptance criteria, status, PR/head, test artifacts, audit findings, owner dispositions and external/activation gates. Link existing execution registers rather than duplicating evidence. Validate schema, uniqueness, dependency acyclicity, traceability and closure rules in CI. Maintain architecture, UI design system, statistical conventions, performance budgets, security/privacy, compatibility, release gates, execution register, decision log, reference-ui assets and audits as linked documents. Use exact-head evidence; distinguish proposed, implemented, verified, externally blocked and activated. AI persona review is not independent human signoff.

## Third-pass audit — controlled architecture baseline

Owner directed incorporation of C01–C25. Preserve all A01–A18 and B01–B30 requirements, thirteen milestones and approved UI references. This section governs execution where earlier wording is ambiguous; no acceptance or activation gate is waived.

| ID | Priority | Binding requirement | Delivery |
|---|---|---|---|
| C01 | Critical | Reusable end-to-end reference slices, with integration evidence at each milestone | 2A–7 |
| C02 | Critical | Separate shell interface contracts from validated numerical implementations; no circular phase dependency | 2A/2B |
| C03 | Critical | Classify predecessor gates by dependency impact, evidence and authorized disposition | All |
| C04 | High | Explicit acyclic package dependencies and early task management | 2A |
| C05 | Critical | Incremental feature-parity migration with reversible routing and compatible persistence | 2A |
| C06 | Critical | Dataset/column/revision/derived-data/analysis dependency graph with cycle rejection | 1/2A |
| C07 | Critical | Deterministic invalidation and remapping rules, preserve historical results | 2A |
| C08 | High | Separate presentation, view, data, computation and persistence operations | 2A/3 |
| C09 | High | Explicit multi-dataset alignment, joins, units and missingness policy | 2A/3 |
| C10 | Critical | Central versioned statistical defaults and conventions | 2B |
| C11 | High | Method compatibility, migration and retirement policy | 2B |
| C12 | Critical | Reconcile input, included and excluded observations and reasons | 2B |
| C13 | Critical | SPC Phase I/II baseline and monitoring lifecycle | 7 |
| C14 | High | Distinguish exploratory and confirmatory analyses and multiplicity | 6–9 |
| C15 | High | Typed result warnings and failure severity, retained in exports | 2B |
| C16 | High | Schema-driven reusable dialog component inventory | 2A |
| C17 | High | Stable menu taxonomy, command IDs, capability and shortcut routing | 2A |
| C18 | Critical | Assistant privacy, consent and validated command boundaries | 2A |
| C19 | High | Renderer-specific export capability matrix and fidelity tests | 3–10 |
| C20 | High | Offline/network failure capability matrix and recovery tests | 2A |
| C21 | High | Dependency upgrade, compatibility and maintenance policy | All |
| C22 | Critical | Universal per-tool definition of done with evidence | All |
| C23 | High | Controlled requirement changes and impact review | All |
| C24 | Critical | Release-blocking defect severity and baseline regression policy | All |
| C25 | High | Standardized coding-agent handover and exact-head evidence | All |

### Execution dependencies and reference slices

The Phase 2 service checkpoint precedes 2A. Phase 2 UI and 2A qualify jointly and gate Phase 2B acceptance. The owner authorized the 2B.01 inventory to begin from merged PR #472. Phase 2A implements interfaces, lifecycle and existing qualified consumers. Use the existing synthetic theme-gallery chart to demonstrate shell, dialog, results, edit and restore paths with explicitly labeled synthetic fixtures. Phase 2B connects validated descriptive statistics to the same interfaces. Phase 3 proves scatterplot creation, formatting, edit, save/reopen and export. Phase 4 proves marginal scatterplot coordination. Phase 7 proves I-MR baseline and monitoring. Enable operations when their implementations and qualification are complete.

2A delivery groups: A baseline (01); B foundation (02,03,13); C workspace (04,05,06); D integration (07,09,08); E editing/storage (10,11,12); F qualification (14–17). Establish accessibility/security from the start. Inventory actual dependencies before implementation; validate the package DAG in CI. Phase 1 unresolved gates must be recorded individually as blocking the proposed consumer, external qualification, or activation-only, with rationale, evidence, accountable owner and explicit approval for any permitted deferral. Unknown impact blocks dependent work. Never bypass a security, correctness or data-integrity gate. Merge, engineering acceptance, external acceptance and activation are distinct.

Migrate incrementally using existing service adapters, feature-parity inventory and reversible routing; preserve legacy workspace compatibility and rollback fixtures. Do not maintain competing authoritative data stores. Test every migrated command against baseline workflows, including errors, permissions and cancellation.

### Data and analysis lifecycle

Track stable dataset, column, row, revision, derived recipe and analysis identities in a dependency DAG. Rename preserves bindings; deletion warns and invalidates affected configurations; type change revalidates; edits mark stale or refresh by policy; replacement requires explicit remapping; historical restore preserves provenance. Reject cycles and ambiguous mappings. Propagate derived changes in dependency order and publish atomically; retain prior valid results on failure. Multi-dataset methods must explicitly declare supported alignment/join keys, cardinality, unmatched rows, units, ordering and missing policy; never silently pair by row position. Unsupported combinations remain unavailable.

Classify changes as presentation (colors/fonts), view (zoom/pan), data, statistical configuration (roles, bins, estimators), or persistence. Only changes affecting numerical inputs/configuration trigger recomputation; style-only changes preserve numerical result identity. Control-limit re-estimation requires explicit confirmation. Inspector and full wizard share transactional configuration, validation, cancel and undo.

### Statistical governance

Maintain a versioned conventions registry: confidence/significance levels, variance and sigma estimators, quantile interpolation, whiskers, bins, KDE kernel/bandwidth, missingness, correlation pairing, intercept/estimation, one/two-sided and exact/approximate tests, SPC rules, capability distribution, multiplicity and seeds. Store resolved defaults with each analysis; changes require versioning and reference tests. Retain old methods where safe or preserve historical outputs read-only with explicit migration/recompute consent; never silently reinterpret results. Reconcile counts of input, included and excluded observations, including overlapping reason categories and method-specific units/weights. Report assumptions and distinguish exploratory from confirmatory inference; disclose multiple testing and selection effects.

Typed warnings: information, statistical caution, invalid input, numerical failure and application error. Persist codes, severity, context and actionable explanations with results and relevant exports; never fabricate numerical outputs or suppress invalidity. Phase 7 must implement retrospective Phase I and prospective Phase II, baseline selection, frozen/re-estimated limits, rational subgrouping, sequence, applicable Nelson/Western Electric rules, variable subgroup sizes/opportunities, stage limits, justified exclusions, original/revised limits and rare-event exposure/interval definitions. Live refresh never silently re-estimates frozen limits.

### UI, Assistant and export contracts

Dialog inventory: typed variable roles, multi-X/Y pairing, numeric inputs, grouping, weights, filters, missing policies, confidence levels, method options, validation, output preferences and contextual help. Register stable command IDs, menu/category/icon, capability predicate, authorization, keyboard shortcut and disabled reason; avoid browser shortcut conflicts. Keep approved compact UI and full edit wizard.

Assistant menu is reserved until separately authorized and qualified. It may explain concepts, recommend methods with assumptions and explain actual computed results; proposed settings require review. Execution uses validated authorized commands; dataset mutation requires explicit confirmation. No raw data transmission to AI services without separate informed consent and security qualification; no invented results or silent warning overrides. No alternative statistical engine.

Export matrix: Phase 2A clipboard for qualified existing workflows; Phase 3 PNG, SVG, JPEG, clipboard, print, configuration JSON and applicable CSV; Phase 6 statistical table CSV; Phase 10 XLSX, PDF, HTML, expanded JSON/portable archives and report printing. Existing archive contracts remain binding. Qualify per renderer, including rasterized WebGL content in SVG, fonts, dimensions, metadata, privacy and formula-injection protections; unsupported formats disabled. Offline matrix distinguishes local authorized operations, cloud-dependent actions, expired authorization and reconnect/conflict recovery. Never bypass authorization offline or silently overwrite remote data.

### Universal tool acceptance and maintenance

Each tool requires evidence for: registered command/icon; reusable dialog; complete roles; validation/assumptions; validated algorithm; independent reference fixtures; numerical conventions; output; formatting/editing; full wizard reopen; persistence/reproducibility; revision/refresh; warnings/exclusions; applicable export/print; help/worked example; accessibility; performance/cancellation; security/privacy; regression; independent audit/remediation. Mark genuinely inapplicable criteria with rationale and approval, not silent omission. Pin dependencies, track licenses/vulnerabilities, qualify upgrades against compatibility and reference fixtures, and rehearse rollback.

Defect policy: P0 security/data-integrity failure and P1 major functional/statistical failure block merge and release; P2 significant usability/performance defects require fix or explicit authorized disposition only if no binding gate is violated; P3 minor defects documented/prioritized; P4 enhancements backlog. Severity follows impact, not appearance. Compare exact candidate against current main; track pre-existing failures separately and prove no worsening. Never disposition a newly introduced correctness/security regression as a baseline failure.

### Controlled baseline and handover

Freeze architecture scope after owner review of this amendment; no additional phases proposed. Changes require requirement ID, rationale, alternatives, dependency/security/statistical/migration impacts, acceptance criteria, owner approval and decision-log update. The baseline does not freeze implementation details or prevent defect remediation. During 2A.01 create or reconcile canonical machine-readable registers and validate IDs, references, DAG and closure rules. Each PR handover records authorized scope, starting main SHA, files/modules, requirement IDs, decisions, methods/conventions, exact-head tests/reference evidence, audits/remediation, remaining engineering/external blockers, migration/rollback, next safe dependency and prohibited actions. Do not infer completion from merged status or AI reviews.

## Phases 3–4 — Universal and Marginal Plot Designers

The [first Phase 3 formatting increment](PHASE_3_DESIGNER_FORMATTING.md) applies shared axis settings and a decorative reference line to existing profile and histogram charts. The [scatterplot increment](PHASE_3_SCATTERPLOT.md) adds paired measurements, shared editing, pinned workspace restore, and chart and data exports.

Build shared data selection, themes, formatting, axes, reference lines, layout, preview, output, edit and configuration persistence interfaces. Retain beginner presets and advanced independent plot controls. Original six presets: marginal histogram, boxplot, KDE, hexbin, regression and grouped marginal.

Scatter & Bubble Fusion is a PlotFusion review candidate using the existing paired-alignment, Scatterplot editor, and two marginal layers. Scatter and area-scaled Bubble support observation-level formatting. Hexbin counts use all eligible primary pairs. Binned Gaussian density offers per-group and shared contour scales and an outlier-resistant range with a full-range override. The range choice leaves worksheet rows, fits, marginals, and full data exports intact. Aggregate views use separate group panels by default. The bubble size key is drawn at the true size of the bubbles, beside or above the chart, with optional values, title, text around each value and shortened numbers. Bubbles can have their own fill opacity and a matching outline, and the chart can have a frame and minor grid lines. The editor explains which observation controls require an overlay and which settings apply to the standard chart. The result retains its controls with the pinned worksheet and supports chart and data exports.

Advanced central options (14): scatter, grouped scatter, bubble, hexbin, 2D histogram, KDE contour, filled density contour, linear regression, polynomial regression, LOESS, robust regression, quantile regression, probability ellipse and residual scatter.

Independent top and right marginal options (13 each): histogram, boxplot, violin, KDE, rug, strip, beeswarm, ECDF, histogram + KDE, histogram + normal fit, histogram + custom distribution fit, raincloud and none.

The [first Phase 4 increment](PHASE_4_MARGINAL_HISTOGRAMS.md) adds independent top and right histograms sharing the axes and paired rows of the scatterplot.

Enforce statistical compatibility; theoretical combinations are not a promise of support. Align shared axes and paired observations. Plot settings must be recoverable through the original creation wizard. Preserve appropriate figure proportions, readability and accessibility.

## Phases 5–10 — Expansion (subject to the expanded inventory above)

The C Chart review candidate is under Stat → Control Charts → Attributes Charts. It charts chronological defect counts for equal inspection exposure. It supports selected baselines, historical means by stage, estimate-only omissions, and display-only limit bounds and sigma guides. The four special-cause tests and their default thresholds are qualified against desktop Minitab 22.21, including operation with a zero baseline and the treatment of ties. Wallpaper Defects is the published reference. Split views preserve the full analysis, worksheet links and exports, and the workspace restores the selected page, chart formatting, and zoom.

The Xbar–S review candidate charts subgroup means and sample standard deviations from chronological long or across-row data. It shares the subgroup editor, Box-Cox calculation, stage boundaries, and saved-results workflow with Xbar–R. Sbar and pooled estimation use their own subgroup-size corrections. The optional assumed subgroup size changes limits and tests while the chart retains actual sizes. The Can Weight reference compares the plotted values, center lines, limits and sigma against desktop Minitab 22.21 for both layouts and all four estimator and bias-correction settings. Xbar–S explains small subgroup recommendations and Box-Cox boundary fits. The display can split by historical stage or subgroup count without changing calculations. Saved workspaces restore the chart page, separate panel sizes and zoom. Worksheet exports preserve full precision across all pages.

The Descriptive Statistics review candidate lives in Statistical Profile. It summarizes up to 12 worksheet measurements, pooled or nested by up to five ordered categorical columns. The report uses one table with a merged variable label and independently merged subgroup labels for each measurement. A single measurement's name appears in the report heading. The CSV repeats group and measurement labels on each row for analysis. Users choose statistics and optional subgroup histograms and Tukey box plots. Subgroup graphs render when opened and use a shared measurement axis per variable. Histograms also share bin edges and a count axis. The summary CSV preserves numeric precision and neutralizes spreadsheet formulas in text. Saved result tabs retain the measurement and grouping columns, statistic and graph choices, and source version. Quartiles use the existing Type 7 convention. MSSD is half the mean squared successive difference in eligible worksheet order. Reports support 200 variable-and-subgroup rows with all statistics and both graph options.

The Scatter Matrix review candidate adds a Relationship Analysis chart for 2–12 ordered numeric variables and an optional categorical group. The upper and lower triangles can show scatter points, linear fits, pooled 2D density bins, correlation annotations, or blank panels. Diagonals share the variable axes and offer histograms, outlier-safe kernel density, or both. The worker uses eligible worksheet rows for Pearson tests, Benjamini–Hochberg adjustment, histograms, and fits. Pooled and within-group tests are adjusted separately. Visual markers use a deterministic sample that covers occupied regions by group. Automatic axes include selected fit bands by default and the chart flags bands clipped by manual ranges. Workspace snapshots save the chart configuration and worksheet pin and compute the results again on restore.

The Graph menu lists ECDF Plot and Probability Plot under Distribution Analysis and ECDF + Probability Plot under PlotFusion. All three also appear in the flat Graph toolbar menu and use the same eligible worksheet measurements, distribution definitions, and fit parameters. The probability axis follows the selected model. Fits that require different probability axes use separate group panels. Results support known parameters, AICc comparison, descriptive Anderson–Darling statistics, percentile lookups, and simultaneous empirical CDF confidence bands. Threshold estimates use a bounded search and report fits at its limits as unstable. Workspace snapshots save the chart configuration and worksheet pin.

The Residual360 interactive display review candidate keeps the selected Classic, Pro, or Custom diagnostics in a shared matrix or opens them as separate interactive plots. Each view has its own preference for one to four plots per row and defaults to one. Narrow canvases use fewer columns when necessary. The matrix has one set of sizing controls. Separate plots have independent zoom, selection, and sizing controls. Browser-local workspace saves retain the display, both column preferences, and each diagnostic's size without changing the fitted model.

- Basic graphics: histograms, boxplots, scatterplots, density, violin, dot, probability, ECDF, bar and Pareto charts.
- Statistical engine: reusable validated calculations, explicit conventions, browser workers and optional Pyodide; no user Python installation. Validate dependencies and runtime performance. Earlier phases may need minimal validated statistical routines; phase 6 consolidates and expands them.
- SPC: I-MR, X-bar R/S, P, NP, C, U, G, T, EWMA and CUSUM; preserve subgroup and sequence semantics.
- Capability: normal/non-normal distributions, specification limits, capability estimates and uncertainty.
- Advanced: regression diagnostics, DOE, PCA, clustering, reliability, forecasting and predictive quality.
- Reporting: saved analyses, dashboards, workspace restoration, export and reproducibility.

Tornado Chart is a Comparison Analysis review candidate. It draws two value columns, two groups of one column, one signed value per category, or the correlation of up to 40 inputs with an outcome. Two sides with values of zero or more mirror each other on one shared scale; other values run from a baseline the user sets. Bars rank by impact, which is the whole spread around the baseline or the two mirrored bars together. Summaries, source rows and exclusions come from the Bar Chart calculation. Correlations use complete pairs, give tied values their average rank, and skip columns with one repeated value. The chart has its own bar, label and side settings and shares axis bounds, reference lines, themes, resizing, exports and workspace restore with other charts.

2-Sample t is the first Basic Statistics review candidate, under Stat. It accepts both samples in one column, a column each, or typed summary values, with a hypothesized difference, three alternatives, a confidence level and an equal-variance choice. Welch is the default and keeps decimal degrees of freedom. Group values, exclusions and outliers come from the Box Plot calculation. The report adds a plain-language conclusion, Cohen's d, and checks for normality, unusual values, spread and rows that look paired.

1-Sample t is a Basic Statistics review candidate. It analyzes up to 10 columns, one column split by a group, or typed summary values. The hypothesis test is optional, as in Minitab; without it the report gives means and confidence intervals. Several tests at once carry a false-alarm warning. The three t-tests share one setup frame, report, options builder and p-value code.

One-Way ANOVA is a review candidate under Stat > ANOVA. It compares up to 20 levels of one factor, or up to 10 response columns. It follows Minitab: the F-test with equal variances, or Welch's test without; Tukey, Fisher, Dunnett and Hsu MCB comparisons, or Games-Howell without equal variances. The report adds a plain-language conclusion, grouping letters on the chart, Cohen's d for each pair, and checks for normality, equal spread (Levene) and unusual values. Residual plots are optional. Each graph is a separate chart by default, with one combined figure as the option.

Two-Way ANOVA is a review candidate under Stat > ANOVA. It takes two fixed factors of up to 10 levels each, with or without replication. Like Minitab's General Linear Model, it uses adjusted sums of squares and fitted means, so unequal counts are allowed. With replication the interaction is optional, and leaving it out adds a lack-of-fit test. Without replication, Tukey's test for nonadditivity looks for an interaction. Comparisons are Tukey, Fisher, Bonferroni or Sidak, for each factor and for the combinations. Both ANOVAs share their difference and residual plots.

Paired t is a Basic Statistics review candidate. It matches two columns by worksheet row, or one column by sample ID and pair ID, or accepts summarized differences, and uses complete pairs only. Graph choices are the paired raincloud plot (clouds, boxes and a line joining each pair, optionally colored by a group), and points, a boxplot, a histogram and the confidence interval of the differences. The raincloud uses the Raincloud Plot drawing. Checks cover the shape of the differences, unusual pairs, incomplete pairs and whether the two samples move together.

Correlation Bubble Matrix is a Relationship Analysis review candidate that shares the Correlation Heatmap's Pearson calculations and worksheet pin for up to 30 variables. Bubble color expresses direction and bubble area expresses magnitude. Matrix settings, chart dimensions, and aspect-ratio lock are stored with the result. The interactive renderer uses the shared chart sizing and PNG/SVG export workflows, and the pair table and CSV retain filtered and unavailable pairs. Dense Bubble Matrices scroll within the selected chart size. Pair selection links to the table, a selected-pairs CSV, and a scatterplot drawn from the pinned eligible worksheet rows. Results can switch among pooled, individual group, and Current vs. Prior views. The comparison uses a common scale and adjusts significance separately within each period.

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
| 2026-12-14 | Remove Firefox from required PyPlot browser qualification. Apply the revised matrix to Phase 2A closeout, Phase 2B entry and Phase 11. | Owner-directed scope change following PR #468 |
| 2026-12-12 | Incorporate C01–C25 and establish controlled architecture baseline pending owner review | PR #460; third-pass audit revision |
| 2026-12-12 | Incorporate B01–B30, Phase 2B and Phase 11 | PR #460; owner-directed second-pass audit revision |
| 2026-12-12 | Establish mandatory Phase 2A continuity milestone and audit register | PR #460; owner-directed roadmap revision |
| 2026-12-04 | Establish ten-phase roadmap; prioritize independent shared data engine | Product planning discussion |
| 2026-12-04 | Phase 1.1 automated validation passed; retain draft pending live browser acceptance | PR #437, CI run 47460241144, integrated validation record |

This document is a living engineering reference, not evidence that any feature has been implemented.
