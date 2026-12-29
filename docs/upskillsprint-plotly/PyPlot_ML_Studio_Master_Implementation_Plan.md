# PyPlot ML Studio — master implementation plan

**Planning baseline:** 2026-12-29 (America/Regina)  
**Repository:** https://github.com/UpSkillSprint-Consulting/upskill-sprint  
**Inspected main:** `1d5bf12129f29e5a24d31ef9253483dabe0b97f2`  
**Version:** 1.0 — proposed for owner approval; implementation-ready work breakdown, not authorization to activate.  
**Companion:** `PyPlot_ML_Studio_Execution_Register.json` (dependency, ownership and gate inventory; proposed, not live execution status).

## 1. Executive decision

Build **ML Studio** as a browser-first, native PyPlot tool family within existing Phase 9. Do not ship an independent Streamlit application, separate data uploader, React takeover, competing worksheet store, second authentication mechanism or independently persisted projects.

Reuse existing dataset/analysis/worker/operation/result/setting/persistence/rendering contracts. Preserve the existing Minitab-inspired *original* PyPlot design, menus, results tabs, navigator, worksheet and tool windows. Implement a visual pipeline and a guided workflow over a single canonical configuration. Provide parameter-level control, fold-safe training, transparent optimization, reproducible experiments, explainability, prediction and applicable exports.

Deliver in small feature-isolated PRs, with two agents working concurrently on different files when dependencies permit. The workstream never blocks independent DOE, graphing, statistical or workspace maintenance features unnecessarily. Changes to protected shared infrastructure are serialized through one designated integration owner.

**Important sequencing:** The owner must approve this Phase 9 sub-workstream and disposition relevant open predecessor gates before dependent implementation. The baseline roadmap explicitly separates merged, engineered, externally qualified and activated. This proposal does not renumber the established roadmap, waive a requirement, approve deployment, alter access policy or authorize cloud computation. Only ML00 planning/baseline work is unconditionally safe to prepare for review. Later packages require approval and dependency clearance.

## 2. Verified source baseline and implications

Inspected the main branch, root AGENTS.md, roadmap, file tree, targeted source files, training/runtime precedents and recent/open PR metadata. No clone-based full code audit or fresh test run was performed for this planning pass. The old roadmap headline understates implementation progress: use code and exact-head PR evidence at each package, not the old status table alone.

| Verified finding as of this inspection | Evidence / source | ML decision |
|---|---|---|
| Static site and Netlify functions; native JS ES modules, Vite development, Node test runner. No application React dependency or standalone Python web service in package.json. | [package.json](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/1d5bf12129f29e5a24d31ef9253483dabe0b97f2/package.json) | Native DOM/component approach first. Do not force React Flow or Streamlit. Qualify any graph library behind an adapter. |
| Data/versioned worksheet, transformation, selection, provider, workspace and workers already exist. | `dataset.mjs`, `data-access.mjs`, `analysis-data-provider.mjs`, `worker-service.mjs`, `analysis-configuration.mjs` | Bind source by dataset/version/column and retain row IDs; use shared data projection. Never create a second registry. |
| Shared command registry, menus, tool finder, tool windows, settings sidebar, docked edit and worksheet setup factories exist. | `application-commands.mjs`, `application-shell.mjs`, `tool-windows.mjs`, `settings-sidebar.mjs`, `worksheet-plot-setups.mjs` | Register a single ML entry point after the vertical slice is qualified. No new permanent panes or duplicate editors. |
| Registry currently grants selection-contract compatibility; execution/rendering are separate checks. | `analysis-tool-registry.mjs`, `statistical-computation.mjs` | Follow existing multiple integration boundaries; don't assume adding a registry entry creates a working tool. |
| Quantile360 uses dedicated bounded HiGHS WASM worker, CPython offline references, cancellation/recovery and no off-origin requests. | [QR04 runtime](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/1d5bf12129f29e5a24d31ef9253483dabe0b97f2/docs/upskillsprint-plotly/QUANTILE360_QR04_RUNTIME.md), `quantile-multivariable-client.mjs`, `quantile-multivariable.worker.mjs` | Adopt dedicated cancellable ML runtime worker pattern; do not replace Quantile360 solver or treat HiGHS as general ML. |
| Existing Quantile360 model schema, saved-model parsing/scoring, Python replay, diagnostics and dashboard. | `quantile-saved-model.mjs`, `quantile-python-export.mjs`, `quantile-dashboard*.mjs`, `quantile-model-identity.mjs`; [QR13](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/1d5bf12129f29e5a24d31ef9253483dabe0b97f2/docs/upskillsprint-plotly/QUANTILE360_QR13_ACCEPTANCE.md) | Reuse patterns/compatible UI and row IDs, not quantile-specific schema or solver semantics. Preserve Quantile360 behavior. |
| DOE PR [#612](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/612) merged; DOE00–DOE11 scope documented, with outstanding DOE-specific and release qualifications. PR [#620](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/620) display precision merged. | [DOE12 qualification](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/1d5bf12129f29e5a24d31ef9253483dabe0b97f2/docs/upskillsprint-plotly/DOE12_RELEASE_ACCEPTANCE.md) | No coupling ML to DOE or touching DOE calculations. Workstreams can advance independently, except shared interfaces. |
| Shared sidebar PR #606, worksheet editing #611 and results utility improvements merged. Current open PR [#623](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/623) changes application-shell, blank worksheet, dataset manager view, managed dataset views, sheet extension, shell CSS, browser fixtures, shell test. | Live open PR list and changed filenames | Reserve these shared files; wait for merge/rebase or coordinate explicit handoff before modifying. Recheck open PRs before EVERY package. |
| Main has no checked-in Pyodide runtime/scikit-learn service/ML pipeline studio located in inspected tree; existing `vendor/highs-1.15.4/highs.wasm` is not general Python. | Recursive repository tree, package.json, QR04 | Runtime choice remains an evidence gate; no assumptions about SHAP or boosters working in browser. |
| Current access policy permits admins and individually granted users; current access-check calls server-managed access RPCs. Member workspace/object storage release flags remain false. | [ROADMAP](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/1d5bf12129f29e5a24d31ef9253483dabe0b97f2/docs/upskillsprint-plotly/ROADMAP.md), `access-check.mjs`, `workspace-release.mjs` | Feature capability is additional to access, not a way to widen it. Existing cloud/portable-import restrictions stay unchanged. |
| Machine-readable project governance already exists: MASTER_REQUIREMENTS.json, DEPENDENCY_MATRIX.json, STATISTICAL_TOOL_REGISTRY.json; prior phase closure/reference records. | [docs/upskillsprint-plotly](https://github.com/UpSkillSprint-Consulting/upskill-sprint/tree/1d5bf12129f29e5a24d31ef9253483dabe0b97f2/docs/upskillsprint-plotly) | Integrate this workstream through compatible records, one controlled docs update, no duplicate authoritative status. |
| Current checks include npm run test:pyplot, full site test, PyPlot browser/core/full-regression-baseline workflows. | `.github/workflows/pyplot-core.yml`, `pyplot-browser.yml`, `pyplot-regression-baseline.yml`; package.json | Compare exact candidate head AND fresh main's fingerprint; retain independent reference tests and browser evidence. |
| Phase 2A/2B engineering evidence exists, but human accessibility/reference-device, hosted and broader acceptance gates are explicitly separate. | PHASE_2A_EXIT_AUDIT.md, PHASE_2B_08_QUALIFICATION.md, ROADMAP.md | ML00 enumerates relevant outstanding gates and blockers; do not claim prior phase completion or clean test baseline. |

References are pinned to the inspected commit except PR links. Start each PR from the actual current main, not this historical SHA.

## 3. Scope and release boundaries

### Milestone M0 — approved architecture and runtime decision (ML00–ML03)
- Approved dependencies, secure data-flow, canonical contracts, runtime capability report and interaction specification.
- Isolated synthetic prototype only. No user-facing ML feature or new raw-data transmission.

### Milestone M1 — complete end-to-end manual regression vertical slice (ML04–ML10)
- Existing worksheet → validated roles and holdout/CV split → guided OR drag-and-drop configuration → numeric and categorical preprocessing → DummyRegressor, linear regression and Ridge → CV metrics and explicit holdout finalization → editable saved setup and result with provenance.
- Basic results, Plotly predicted/actual and residual, source pins, stale indication, cancellation and local restoration.
- Capability remains default-off except approved synthetic/isolated test fixture. This is *engineering MVP*, not a general release.

### Milestone M2 — supervised ML Studio (ML11–ML21)
- Regression and classification library, validation, tuning, model comparison, prediction, safe model/code exports, comprehensive diagnostics, SHAP/qualified explanation adapter and full parity.
- Actual supported nodes listed in runtime-aware registry. If SHAP or another capability is unavailable in qualified browser runtime, label unavailable, preserve supported alternatives, and record the blocked capability; cannot claim full scope accepted until approved reduced scope or alternate runtime decision.
- Explicitly qualified versioned local persistence; no arbitrary model imports.

### Milestone M3 — release candidate and owner gates (ML22)
- Whole-workspace regression, security, reference comparisons, accessibility, measured performance, independent specialist review, owner visual/functional approval and rollback evidence.
- Private staging only when separately authorized; production activation and access expansion remain separate owner decisions.

### Milestone M4 — separately approved advanced extensions (ML23–ML26)
- Extended estimators, preprocessing, tuning strategies, unsupervised learning and anomaly detection; optional remote backend only with explicit privacy/security approval and end-to-end qualification. Extension packages not required to block the initial supervised release when their absence is explicitly recorded.
- Time-series forecasting, deep learning frameworks, model serving/MLOps, multi-output, survival models, cross-dataset joins and untrusted model artifact imports are NOT part of the initial scope. Time-ordered validation is included; forecasting-specific feature generation is not.

## 4. Target user experience

**Entry:** Proposed `Stat → Machine Learning → ML Studio` initially, discoverable in Tool Finder. Use existing command registry and icon system. Ask the owner before promoting ML to a separate top-level menu or toolbar, which modifies the established compact workspace. No nonfunctional entries. Entry only when authorization AND capability AND qualified result/restore path are present.

**Interaction:** Launch the existing non-modal tool window or docked Edit analysis panel where appropriate; canvas fills a focused ML work area without replacing the application shell. Guided setup starts with selected worksheet columns via existing selection patterns. Visual Studio is an alternate editor for the SAME normalized configuration, not a separate analysis type with divergent behavior. Node inspector uses shared settings sidebar; optional, collapsible, keyboard-accessible. Keep worksheet and results accessible. Native keyboard add/connect/reorder/delete/inspect, zoom/fit and a linear outline alternative to dragging. Undo/redo for draft graph changes; confirmation for deletion of configured nodes. Apply/Discard/Escape respect original saved result. Theme/dark mode consistent. Narrow viewport uses stacked guided/outline editing; no drag-only operation.

**Workflow:** 
1. Choose a worksheet (immutable dataset/version pin); pick target or unsupervised task, predictors, optional group/time/weight/row labels; distinguish ignored metadata and IDs from features.
2. Inspect dataset health and validation recommendations. Full-dataset descriptive health is allowed for non-selection summaries; any data-driven feature selection or preprocessing statistics must use the training fold only. Flag identifiers, suspicious target proxies, missingness, constants, imbalance, cardinality and chronology; warnings are not a guarantee of no leakage. Confirm feature availability at prediction time.
3. Define immutable training/holdout memberships; preview CV fold sizes, group overlap = 0 where applicable, class support, excluded rows, time bounds and resource estimates.
4. Construct/edit a DAG. MVP topology below, no unrestricted arbitrary DAG execution. Inspect/tune nodes, validate entire graph, preview transformed feature bounds and search space.
5. Run CV training; visible progress, task owner, elapsed time, cancel, recoverable error states. Show fold-level scores and failures, candidates, baseline and training-validation gap. Compare candidate models on the SAME split plan and primary metric.
6. Freeze selected model/config and explicitly finalize holdout evaluation. Once exposed, mark holdout consumed for that experiment; subsequent exploratory tuning cannot be represented as untouched confirmatory testing. New unbiased evaluation requires a genuinely independent dataset/partition. Alternative nested-CV procedure when qualified.
7. Inspect results as existing saved PyPlot result document tabs: Overview, Diagnostics, Model comparison, Explainability, Predictions, Export. Enable only implemented tabs.
8. Save/reopen/edit full configuration. Changed data/config creates a new analysis revision; mark prior results stale when appropriate, preserve last valid result on failure. Styling, canvas position, zoom, filters on displayed results do not retrain the model.
9. Score single scenario or new pinned worksheet with explicit schema mapping, show unknown category/range flags and prediction units. Export or explicitly publish derived prediction worksheet with lineage; never overwrite input or silently refit.

### Graph layout and supported semantics

```text
DATA (dataset version + roles)
   → PARTITION (train / CV folds / locked holdout; orchestrator)
       → [NUMERIC lane: Impute → Transform → Scale → Feature Engineering]
       → [CATEGORICAL lane: Impute → Encode]
   → MERGE (ColumnTransformer; deterministic feature order)
   → optional SELECTION / REDUCTION (Pipeline, after merge)
   → one ESTIMATOR
   → EVALUATE / EXPLAIN / SCORE (read-only result consumers)
```

The partition is logical, not a fitted transformer. Each fold builds/clones the whole estimator pipeline from scratch and fits every learned transform only on that fold's training rows. Branches compile to exactly one ColumnTransformer; zero-column branches can be omitted after explicit validation. Repeated preprocessing nodes are supported only in whitelisted sequences with correct types/shape; reject duplicate node IDs, unknown nodes/params, malformed or oversized layout, cycles, incompatible ports, branching outside the supported topology, orphan nodes, ambiguous order, multiple estimators within one base graph, duplicate feature roles or accidental row reordering. Comparisons are multiple separate pipeline configs; ensembles are later explicit compiler nodes, not arbitrary wires. No arbitrary Python/text executable fields; names/labels remain data. Graph node IDs are stable; edges and config determine semantics, not x/y coordinates; layout version is separate from semantic config. Presets: mixed-feature regression, robust-scale linear regression, binary classification (enable only after its nodes qualify). Use ordinary PyPlot teaching dataset import/registry, not a second upload.

**Node inspector:** user-visible current value, type, default, valid range, units where applicable, tooltip, constraints/compatibility. Manual and tuning controls share same parameter registry. Tuning uses explicit typed min/max/log/choice values; reset deterministic defaults. Avoid magic auto-corrections; invalid PCA/SelectKBest choices must stop or be represented by an explicit qualified per-fold adaptive parameter, not silently clamp based on full data.

## 5. Architecture and repository integration

```text
Existing PyPlot shell / tool-finder / setup factory / Edit analysis
                      │
              ML Studio UI adapter
                      │ (canonical ML config + layout draft)
       Contract/registry + graph compiler + validation
                      │
Existing authorization, dataset pin, Analysis Data Provider,
workspace operation manager, request/response lifecycle
                      │ (bounded typed projection + immutable split plan)
       Dedicated local worker/runtime and ML execution adapter
                      │
    Pipeline fit/CV/tuning + evaluation + frozen model handle
                      │ (typed result document, warnings, provenance)
Existing results/navigator/Plotly theme/format/export/project lifecycle
        ├─ metrics, fold table, diagnostics, experiment comparisons
        ├─ qualified explainability
        └─ scoring + explicit derived worksheet / portable exports
```

### Existing integration surfaces: single-writer shared seams

All paths under `pyplot/core/` unless noted. Inspect source at current main rather than treating this list as a guaranteed exact API signature.

| Shared file / surface | Purpose | Rule |
|---|---|---|
| dataset.mjs, data-access.mjs, analysis-data-contract.mjs, analysis-data-provider.mjs, analysis-data-projection.mjs, variable-schemas.mjs, variable-selection-contract.mjs | Stable typed source, bounded projection, roles/row identity | Extend via ML-specific adapter or existing extension point. Any provider/projection semantics change separately reviewed and independently regression-tested. |
| worker-service.mjs, dataset.worker.mjs, worker-client.mjs, statistical-computation.mjs, workspace-operation-manager.mjs, workspace-operations.mjs | Authorized dispatch, progress, cancellation, errors and task ownership | ML-specific operation and worker; never block dataset worker or duplicate session/auth. Thin registration only through integrator. |
| analysis-tool-registry.mjs, analysis-configuration.mjs | Versioned selection and draft/confirmation | Do not conflate selection registration with compute capability; use existing IDs/contracts and stable ML config extension. |
| application-commands.mjs, application-shell.mjs, application-icons.mjs, index.html, tool-windows.mjs, worksheet-plot-setups.mjs, settings-sidebar.mjs, application.css, shell.css, wizard.css | Commands, UI and Edit analysis hooks | Shared integration PR only; styles scoped to ML. PR #623 was open; do not touch its active paths until rechecked. |
| result-workspace-contract.mjs, result-workspace-view.mjs, result-chart-view.mjs, workspace-persistence.mjs, workspace-portable.mjs, workspace-local-storage.mjs | Saved result docs, source pins, render/dispose, archive | New result kind + explicit version, validators and backwards migration; preserve existing results. Compatible copy cannot silently discard ML measurements/artifacts. |
| plotly-renderer.mjs, plotly-theme-adapter.mjs, chart-image-export*, residual360*.mjs | Rendering, themes, image output and diagnostic affordances | Reuse compatible chart/render controls; no reimplementing estimator in browser renderer. Reuse residual charts only with applicable statistical semantics. |
| access-check.mjs, workspace-release.mjs, workspace-control.mjs, workspace-cloud* | Authorization/policy | Do not change policy or activation defaults. Any necessary auth/consent change is separately owner-approved. |
| package.json, package-lock.json, Netlify config, vendor, site staging/build scripts, existing CI workflows | Supply chain and deploy | One designated runtime/integration owner; no dependency installs by competing branches. Avoid global workflow edits until planned integration. |
| docs/upskillsprint-plotly/ROADMAP.md, MASTER_REQUIREMENTS.json, DEPENDENCY_MATRIX.json, STATISTICAL_TOOL_REGISTRY.json | Authoritative governance | Integrator updates shared registers; individual PRs add scoped evidence notes, not conflicting roadmap lines. |

### Proposed isolated module layout

Names and contracts are new design proposals; search for collisions at ML00/ML01. Keep established directory conventions where repo review indicates a more appropriate path.

```text
pyplot/core/ml/
  contracts/      # versioned JSON schemas, typed errors, catalog interface, fixtures
  runtime/        # capabilities, adapter/client, worker entry, bounded transport
  data/           # projection bridge, eligibility, split-plan, row lineage
  pipeline/       # registry descriptors, typed compiler, pipeline semantics
  estimators/     # whitelisted supported methods, per-runtime capability metadata
  train/          # CV orchestration, metrics, tuning, selection and evaluation ledger
  results/        # normalized result contract and typed report components
  ui/             # tool window, canvas, inspector, guided editor, settings, charts
  model/          # frozen handle, artifact manifest / safe decoder, scorer
  explain/        # explainer capability, transforms, arrays, additivity checks
  export/         # graph/recipe, CSV and standalone train/score script codegen
  tests/          # colocated helper fixtures if repo conventions permit
pyplot/ml-studio.css       # scoped styles; no global override
tests/pyplot-ml-*.test.js   # follows npm run test:pyplot glob
tests/fixtures/pyplot-reference/ml/  # synthetic data, reference values, pinned metadata
scripts/generate-pyplot-ml-reference.py
scripts/benchmark-pyplot-ml-runtime.mjs
scripts/pyplot-fixtures/ml-*.mjs     # use established fixture conventions
docs/upskillsprint-plotly/ML_STUDIO_PLAN.md
docs/upskillsprint-plotly/MLxx_*.md  # scoped package evidence, no duplicate master status
```

One logical registry is authoritative: stable node/method ID, schema/version, task, role/port types, property descriptors, defaults and constraints, search metadata, missing/sparse/nonnegative support, shape/categorical rules, sample-weight/probability support, seed behavior, compatible predecessor/successor, explainability/output scale, runtime availability, limits, version/reference fixtures. Python allowlisted mapping must conform to the same contract; registry drift is a CI failure. Do not put Python constructors, arbitrary imports or eval in graph JSON.

## 6. Contracts to freeze before parallel feature development

Define schemas/types and exact fixtures in ML01, version them independently of archive version; proposed shape is conceptual, not the existing API. No frontend/backend feature may invent a second schema. Prefer strict unknown-field rejection for executable recipes; bounded compatible migrations with explicit version.

| Contract | Required contents / invariants |
|---|---|
| MLConfig v1 | analysis ID, revision, source dataset ID/version, target + predictor column IDs/type roles, task, optional group/time/weight columns, exclusions/missing policy, graph nodes/edges with node method versions+resolved params, splitSpec, primary scorer/direction, seed policy, runtime preference, budget, execution method. No dataset values, JS/Python source, arbitrary package spec or account credentials. |
| ViewLayout v1 | node positions, zoom, collapsed groups, selected node; bound to graph IDs. Not part of semantic hash and must not cause recompute. |
| MLProjection v1 | pinned typed columns, aligned stable row IDs, missing vs invalid classifications, original counts/exclusion codes, bounded chunks/bytes. Row order defined; no silently complete-case provider before ML imputer. Preserve missing feature values where declared; reject/explicitly exclude missing target and incompatible types. Distinguish view filter vs explicit row selection. |
| SplitPlan v1 | eligibility source pin/hash, immutable train/test row IDs or compact validated indices, immutable ordered CV fold membership, seeds, group/time rules, gap, fold class/count/time summaries. Prove disjointness and allowed chronology. Freeze once per experiment; all candidates use identical eligible rows and folds. |
| TrainJobRequest v1 | config hash + split hash, model/runtime/method versions, operation/project/account epoch, run ID, resolved budgets, requested output fields. Authorize at start/projection/dispatch and before atomic publish. No raw data in telemetry. |
| TrainProgress v1 | run ID, stage, trial/fold counters, total known/unknown, elapsed, warnings by code; no fabricated percentages or raw data. |
| MLResult v1 | method/version, fitted vs selected vs evaluated status, source, config/split/runtime/seed hashes, fold metrics and eligibility/exclusion counts, scores/optimization direction + undefined reasons, out-of-fold or holdout prediction row IDs, warning codes, feature lineage, parameters, elapsed, capability flags, report and artifact references. Stable result ID, explicit analysis revision. |
| EvaluationLedger v1 | split and experiment identity, selection state, holdout sealed/consumed status, finalized model ID, evaluation timestamp and provenance. Compare CV candidates; don't expose holdout leaderboard. A new seed on same reused dataset is not automatically independent evidence. |
| ModelManifest v1 | model ID, task/class labels/order, fitted preprocessing schema, feature transformation lineage, model format/compiler versions, source and training hash, runtime/deps, scoring inputs/schema/units, feature/range metadata with disclosure controls, content hash, size limits, retention scope, artifact availability. Keep handles opaque. |
| ExplainRequest/Result v1 | model ID, input row IDs, requested feature/output space and class, explainer/masker/background policy and sample IDs, units, base values, attribution array dimensions, prediction output, numerical reconstruction tolerance, sampling metadata, warnings. |
| ScoreRequest/Result v1 | exact model revision, new worksheet pin or manual typed row, explicit mapping, required fields/order/type/units, unknown category flags/out-of-range indicators, predicted values/class probabilities/score labels, row IDs, failure status; no training during scoring. |
| ArtifactRecipe v1 | safe declarative semantic config, optional layout, versions, seed/split membership or hash + reproducibility limitations, source fingerprint, no confidential raw data default. Generated script is inert download; no code execution/import in browser from user graph. |

Use shared DataError-style codes (confirm naming at ML01), severity, bounded public explanations and structured context. Example proposed codes: ML_INVALID_GRAPH, ML_UNSUPPORTED_NODE, ML_SPLIT_INFEASIBLE, ML_DATA_LEAKAGE, ML_RUNTIME_UNAVAILABLE, ML_RESOURCE_LIMIT, ML_TRIAL_FAILURE, ML_ARTIFACT_INCOMPATIBLE, ML_HOLDOUT_CONSUMED, ABORTED. Distinguish warnings from blocking invalid inputs and partial trials. Use deterministic RNG seeds for split, trial sampling, estimators, resampling and explanation sampling independently. Record runtime versions, compiler revision, platform/capability flags, deterministic constraints and resolved defaults.

## 7. Execution runtime decision — gate, not assumption

The existing QR04 record demonstrates a production-relevant precedent: native WASM solver in dedicated worker, versioned offline Python reference, synthetic no-network test, deterministic outcomes, time/row limits and terminate-on-cancellation. It did NOT establish a general Python runtime. Scikit-learn and common scientific packages are available for some Pyodide distributions; that does not prove the pinned stack and SHAP will work on actual target browsers.

Recommended order:
1. **Browser-local Pyodide worker** using exact pinned packages, locally served approved assets, no runtime install from arbitrary URLs, no user-supplied code, allowlisted entrypoints only. Lazy load when starting ML, not on page startup. Qualify CSP/WASM, off-origin denial, package licenses/integrity/security, build delivery, supported browser/device, worker startup, serialization, cancellation, memory, sparse/dense matrices and deterministic results. Test Chromium and WebKit, plus existing required real-browser evidence at release. Browser Python remains internal; no user Python installation.
2. **Qualified narrow fallback** only if owner explicitly approves scope: existing/native browser methods or verified local WASM implementations for limited models, with independent model-specific reference checks. One resolved engine per method, explicit runtime label. Never silently switch estimator or engine. SHAP alternatives permitted only with explicit capability/method names, not mislabeled SHAP.
3. **Remote Python/FastAPI worker service** only under a separate explicit owner decision, separate architecture/privacy/security review, authenticated job API, account isolation, consent before sending any raw data, encryption/retention/deletion limits, resource quotas, cancellable jobs and cleanup, tenant-bound artifact access and no raw logging. Netlify serverless functions are not assumed suitable for long-running ML compute; qualify a separate managed compute service. Do not implement remote on the initial branch or weaken existing cloud/portable gates.

ML02 runtime test matrix (synthetic only; reference versions pinned and recorded, not necessarily latest): package import availability, linear/Ridge/logistic/tree/random forest fit, ColumnTransformer with mixed/missing inputs, PCA and feature selection, sparse-to-dense bounds, CV candidate control, artifact generation/replay viability, SHAP actual explainer per candidate (linear/tree/kernel where supported), worker terminate/restart, end-to-end CSP and asset staging, no off-origin requests. Small 480-row reference, 2k, 10k, 50k rows and wider/high-cardinality stress, explicit rejection beyond measured workload. Benchmark cold/warm/runtime memory/copy cost, UI responsiveness. Set final budgets using repeatable data and owner-approved evidence. Conservative initial fixture guardrails proposed: max 10k eligible rows, 30 input columns, 256 transformed features, one active training job per workspace, 3–5 folds and bounded trials; these are development guardrails, not guaranteed production capacity. Separate environment and job deadlines; bound memory/resource estimates from worst-case shape, not merely input rows. Later expansion measured and approved. Prefer n_jobs=1 until workers/threads and platform isolation are proven. Avoid forcing dense matrices without budget checks.

**Result of ML02:** one approved runtime decision record with capability table per method and browser, dependencies locked, actual benchmark evidence, unsupported features, binary/package audit, rollback and alternate-scope decision. A fail or uncertainty blocks ML04 and dependent execution; do not label prototype functional.

## 8. Pipeline and statistical correctness details

- Dataset eligibility: choose target explicitly; missing/invalid target handling recorded, no target imputation by default. Numeric/categorical role override explicit, no implicit conversion of nominal values to numeric rank. Group/time columns excluded from features by default. Optional sample weights only when every method supports declared semantics; defer otherwise. Detect duplicate IDs/rows and potential target proxies; domain availability review necessary.
- Split BEFORE any learned transform, target encoding, resampling, feature selection, scaling, imputation, threshold or tuning. Apply group-safe splitting at both holdout and CV levels; chronological holdout is latest time block, CV trains on past with configurable gap, same-timestamp tie handling. Group+time compounded safety must be implemented as a validated policy or rejected. Tests include leakage sentinel, future data sentinel, duplicate-group contamination, rare class and insufficient group/sample counts, invalid preassigned folds. Never silently fall back to random if grouped/time split infeasible.
- Numeric: missing vs invalid typed errors, imputer (constant/mean/median, KNN/iterative later); Standard/Robust/MinMax builds per-fold state; zero variance and all-missing/features behavior explicit; Box-Cox positive-only, log1p domain/invertibility; Yeo-Johnson and quantile transforms; polynomial/spline/bin feature estimate and bounded expansion. Categorical: missing sentinel collision-safe, SimpleImputer mode/constant; one-hot unknown policy/frequency resolved fold-locally, category order deterministic, ordinal mapping explicitly distinct; flag unseen values; target encoding later needs nested/out-of-fold recipe.
- Feature lineage: collect actual `get_feature_names_out` where supported, typed original IDs, one-hot level, polynomial parents, selected masks, PCA/SVD component labels and loadings; handle estimators lacking feature names by structured generated names or capability rejection, not guesses. Preprocessor branches can yield zero columns; reject final zero predictors. Validate SelectKBest k, PCA admissible components, variance threshold and selectors by actual fold count/shape; log invalid trial reason. Cap sparse nonzero count and dense bytes. No leakage from full-data feature count estimates.
- Pipeline `ColumnTransformer + Pipeline`, optional qualified `TransformedTargetRegressor` for regression target transform only, inverse predicted/residual/metric units correct. Distinguish log-target feature attribution vs original target scale. No arbitrary graph-to-code execution; registry constructs allowlisted objects using explicit typed params. Version-resolved conditional tuning schema ensures solver/penalty, kernels, degree, n_components, sparse support compatibility.
- Regression baseline: DummyRegressor(mean/median per declared score), LinearRegression and Ridge; add Lasso, ElasticNet, RandomForestRegressor, ExtraTrees, Gradient Boosting/HistGradientBoosting, SVR, MLPRegressor after per-method qualification. Regression metrics R², RMSE, MAE, median absolute error, optionally MAPE with zero/near-zero policy, inference and prediction intervals only with qualified semantics. Baseline same split.
- Classification: DummyClassifier, LogisticRegression, tree/random forest, HistGradientBoosting, SVC, MLPClassifier as supported; probability/decision scores distinguished, explicit class encoding/order and positive label, multiclass averaging, stratified group where feasible, undefined precision/recall/ROC-AUC when classes absent (never invent zeros). Class weights qualified; resampling only inside training fold with compatible pipeline. Calibration curve/Brier/log loss for actual probabilities; probability calibration itself learned only within training; decision threshold selection based on validation or OOF (not test). Report F1/macro/weighted, precision, recall, balanced accuracy, confusion matrix, ROC/PR, AUC as defined, class prevalence. Base rate comparison.
- CV reports per-fold sample counts, metric means/SD and distribution; avoid treating correlated fold scores as independent confidence intervals. Out-of-fold row coverage explicit (repeated CV aggregates with method; chronological not all rows necessarily predicted). No model selection using test scores. Use one deterministic primary scorer with objective direction, identical split plan/eligible population and baseline; rank only comparable candidates. Holdout evaluation explicit after selection; if users repeatedly use same data, label exploratory. Optional nested CV for unbiased tuning performance in later qualified scope.
- Hyperparameter optimization: manual, grid and randomized first. Evaluate search space upfront, conditionals and log ranges with strictly positive bounds; generate deterministic finite trials, cap fits = candidates × folds plus refits and explicit nested costs; evaluate fold clone pipeline, separate failures/valid trials, no ranking failed or partial trial without explicit qualified rule, expose best params, history, runtime and warnings. Freeze winning model and refit training data only; evaluate holdout once. For progress/cancel prefer controlled candidate×fold loop with independently tested equivalence to sklearn SearchCV behavior or supported RandomizedSearchCV wrapper with cancellation/termination; not an uncontrolled all-core job. Later Optuna/Bayesian only if qualified.
- Explainability: explain frozen fitted estimator, not another refit. For tree/linear exact and model-agnostic explainers choose by compatibility. Normalize Explanation shape explicitly for regression/binary/multiclass, positive class/labels, expected values and output units. Explain transformed space when applicable; additive grouping original columns only when valid and disclosed; PCA/SVD remain component-space unless validated mapping. Use train-based background and independent bounded explanation sample; label holdout consumed if any display reveals actuals per policy. Verify base + sum(phi) against declared model output using fixture tolerance; probabilities/log odds/raw/log target not interchangeable. Waterfall raw and transformed values distinctly labeled, sample row ID and predicted class. Limit SHAP rows/background/features; no quiet method substitution. Offer validated permutation importance on validation/holdout as explicitly designated, PDP/ICE/ALE in qualified later scopes and warn that associations are not causal.
- Prediction: immutable frozen pipeline, mapping by typed schema, category missing/new handling consistent, missing required fields blocked; distinguish extrapolation caution from validated interval; uncertainty only after a qualified method (e.g. conformal calibration on independent data). No retraining from scoring; publish new derived worksheet atomically after explicit action and authorization; record source dataset version/model ID and mappings.
- Exports and persistence: graph/recipe JSON + manifest/CSV and Python training/replay script; version-pinned dependencies, split mapping/hash and exact compatible input required; do not imply reproduction without original data and runtime. Use existing workspace account-scope/consent and versioned local restore. No hidden raw-data persistence. Store model handle in memory initially; allow saved results with model unavailable/read-only or explicit refit consent until safe fitted artifact support. Model payloads may reveal training data: warn especially instance-based models. Never load arbitrary Pickle/Joblib, including from archive. Optional download of a JOBLIB generated by current trusted runtime, for user-controlled offline use with matching version and clear trust warning, only after tested roundtrip; in-app scoring use verified declarative allowlisted format or live handle; unsupported models cannot be silently re-created. Safe JSON model schema or vetted restricted format (e.g. only if independently qualified); validate length, finite numeric arrays, shapes and hash, format/runtime compatibility, unknown version rejection, archived legacy restore. Export graph import is distinct from existing disabled portable project import; only bounded declarative schema, no enablement of existing portability flag. Generate script from safe serializer/templates, not interpolated executable names/values; filename/CSV/formula-injection safeguards; never embed user data by default. Re-run generated script on synthetic pinned reference and compare predictions/metrics under stated tolerances. Plotly trace support / PNG/SVG checked against actual vendor bundle, not assumed.

## 9. Implementation sequence — owner assignment, dependencies and PR deliverables

**One row = one proposed small PR package**, not a prediction of GitHub PR numbers. Each package begins only after its dependencies have merged and their relevant gates cleared, unless explicitly isolated fixture work noted. Mark external gates separately. A and B refer to feature ownership, independent of which AI product performs them. I = designated integration owner (one agent for that wave; never both). No PR merges or deployments without explicit owner approval. Work may be split further if reviewed and dependency register updated.

| Wave / ID | Owner | Depends on | Build deliverable | Exit/acceptance evidence |
|---|---|---|---|---|
| 0 / ML00 | I | owner review for dependent work | Read current AGENTS+roadmap, live open PR changed paths, current code and gates; record main SHA, feature inventory, exact baseline tests, requirements/dependency entries, threat/data flow, branch reservation; plan only. | Owner-approved scope/phase/dependency impact disposition, machine-validated DAG, baseline test fingerprint, explicit external blockers; no activation. |
| 0 / ML01 | I | ML00 | Freeze contracts in ml/contracts: graph/roles/runtime/job/result/model/export/explain schemas; typed errors, fixture payloads for guided, graph, regression, classification, tuning, SHAP, scoring, persistence; stable IDs and one registry interface; handover to A/B. | Schema tests (unknown, malformed, oversized, invalid role/version), deterministic hash/layout independence, fixture roundtrip, contract version pinned; integration seams/allowed files documented. |
| 1 / ML02 | A | ML01 | Runtime spike: pinned Pyodide/WASM feasibility and offline sklearn references, no production integration; capability report, package/asset integrity/CSP/off-origin, matrix performance/cancel, SHAP/export checks; compare narrow local alternatives. | Evidence-based runtime decision + approval; stop if no viable runtime. Actual timed/capped Chromium/WebKit and reproducibility fixtures; unsupported nodes disabled. |
| 1 / ML03 | B | ML01 | Isolated native visual/keyboard design spike, guided draft and inspector, semantic icon, 1–2 synthetic mock graphs, small-screen/dark layout, graph adapter choice; no existing shell change. | User reviews mockup, accessibility keyboard outline, no drag-only; fixture contract compatibility; no fake production controls or dependency added without coordination. |
| 2 / ML04 | A | ML02 | Implement qualified runtime adapter/worker, typed requests, lazy loading, progress/error/cancel/time budget, epoch/lifecycle, explicit capabilities, test local assets. | Unit/reference/browser cold/warm/cancel/timeout/restart, stale response ignored, no off-origin data, no arbitrary execution, resource guardrails. |
| 2 / ML05 | B | ML03 | Build isolated graph editor: typed ports, add/remove/move/connect, validation feedback, layout save/restore, undo/redo, outline & guided mapping, inspector schema renderer. | Config parity and layout hash tests, cycle/orphan/multiple model invalid scenarios, keyboard edits, Apply/Discard; fixtures only until ML10. |
| 3 / ML06 | A | ML04 | Projection/eligibility adapter + immutable split-plan, group/random/stratified/time/predefined train/test and CV as qualified, leakage warnings, folds counts/row identity, fixture API; do not change shared provider without integrator. | Missing feature retained vs missing target counts, group zero intersection, temporal gap, row stability, insufficient classes/groups errors, deterministic folds, resource tests. |
| 3 / ML07 | B | ML05 | Guided role/dataset selection and Dataset Health panel, split/CV editor and fold plan preview; preset config/registry-driven inspector; work with ML01 split fixtures until actual adapter. | Stable ID mapping, type/target/group conflict errors, no new uploader, known risks clearly described, settings accessible, no model fit in UI. |
| 4 / ML08 | A | ML06 | Build minimal fold-local compiler, numeric/categorical impute/scale/one-hot, merge, baseline/LinearRegression/Ridge, manual CV+finalization/result, feature lineage, split ledger; offline fixtures and no second model implementation. | Independent sklearn reference for transform fit/score, missing/unseen/zero branch, sentinel leakage checks, CV/holdout lock, failure atomicity, row mapping, finite values. |
| 4 / ML09 | B | ML07 | Isolated results adapter: metrics/folds/counts/validation/provenance warnings; predicted vs actual, residual charts via existing rendering contracts; draft and edit flow, result formatting; synthetic contracts only. | Plots/labels reflect fixtures, stable output IDs, full precision tables, chart lifecycle/disposal, theme/edit/restore fixture; renderer never computes model. |
| 5 / ML10 | I | ML08, ML09 | First shared integration PR: wire approved runtime/data/result/selections and both setup modes, one command/icon with capability gating, shared ops, safe local result/recipe persistence, edit and stale behavior. Serialize shared file changes and coordinate PR #623/current others. | End-to-end mixed-data regression from worksheet through CV+finalized holdout, cancellation, new source revision, saved/edit/restore/legacy archive and revocation; full app diff and no exposure outside authorized fixture/gate. M1. |
| 6 / ML11 | A | ML10 | Extend regression catalog + preprocessing/selection (Gemini core numeric/categorical, PCA/SVD/SelectKBest/SelectFromModel, target transform if qualified), Lasso/Elastic Net/tree/boosting/SVR/MLP as runtime allows; per-model constraints and references. | Every enabled node has independent numerical fixture, conditional shape/domain/sparse/feature-name tests, memory limits, reproducibility, supported/unsupported registry. |
| 6 / ML12 | B | ML10 | Regression diagnostic visualizations, optional Residual360-compatible controls, OOF/fold plots, learning/validation curve UI only when actual payload supported, warnings/format/export tables. | Distinguish train/OOF/test, actual metric labels/units, responsive keyboard, style-only no retrain; fixture + supported live result integration tests. |
| 7 / ML13 | A | ML11 | Classification registry and fit engine, binary/multiclass, baseline, logistic/tree/random forest and qualified models; class weights, probabilities vs decision score, threshold/calibration semantics and metrics. | Imbalance/rare class/undefined metrics, class labels/probabilities alignment, multiclass, group/time splits, independent scoring fixtures. |
| 7 / ML14 | B | ML12 | Classification report and diagnostic charts (confusion, ROC/PR, per-class metrics, threshold UI and calibration labels) using frozen contract fixtures; no tuning from test. | Class ordering/positive label/average definitions, undefined states, threshold validation-only, accessibility and export evidence. |
| 8 / ML15 | A | ML13 | Search engine: manual/grid/randomized, conditional ranges, identical split plan, candidate history, budget/seed/progress/cancel, baseline and experiment selection ledger; selected refit training-only. | Search reproducibility/parameter validation and offline equivalence, failure/cancel/partial behavior, no held-out leakage, no test-based ranking, runtime cap. |
| 8 / ML16 | B | ML14 | Per-node tuning inspector, active search-space preview, work estimate, CV comparison leaderboard, trial table, selection/finalization UI, experiment IDs and consumed holdout warnings. | Fixture smart/default/custom/tune reset, same scoring direction and splits, incompatible-run refusal, explicit holdout finalize and stale/partial state. |
| 9 / ML17 | A | ML15 | Frozen model/score adapter, safe manifest/declarative artifact, model dependency and schema checks; trusted offline Joblib download optional if tested; generated Python reconstruction/scoring code engine; no arbitrary artifact load. | Pin + score equivalence, unavailable-runtime/read-only result, artifact hostile inputs, version limits/mapping/unknown level, offline Python roundtrip; no data default. |
| 9 / ML18 | B | ML16 | Prediction Studio, mapped batch scoring/single scenarios, export UI, graph JSON validation/restore, results and trained-model management presentation. Reuse existing download/publish commands; fixture authoring only for pending adapters. | User-visible no artifact/no runtime, explicit typed mapping/out-of-range, derivation preview/confirm, UI tests, inert export + no direct filesystem/storage. |
| 10 / ML19 | A | ML17 | Explainability runtime adapter: certified SHAP explainer(s), sampled arrays, feature lineage, output/class scale, additivity; permutation importance optional explicitly distinct. | Reference attribution arrays, binary/multiclass/target transform/sparse/selection edge cases, resource caps, training background, explicit unavailable reasons. Do not fake unsupported SHAP. |
| 10 / ML20 | B | ML18 | Explainability Studio visuals: beeswarm, ranked importance, waterfall, dependence where supported, output space and row/class selector, accessible tables; independent display sampling and exports. | Correct class/row labels, stable row IDs, base + attribution sum from verified data, indicator for transformed components, no causal claim, display/resource validation. |
| 11 / ML21 | I | ML19, ML20, ML14, ML16 | Full supervised integration/qualification PR: connect production adapters, local project save/restore/migrations, model score publication, command/finder/feature capability, chart exports, manifest/finalization ledger, all warnings. Rebase external changes. | Real regression + classification + comparison/tuning + prediction + available SHAP end-to-end, graph/export roundtrip, old app workspaces, cancellation/revocation, two-agent integration tests. M2 candidate, restricted activation. |
| 12 / ML22 | I | ML21 | Independent release audit and remediation; reference matrix, full exact-head browser/current-main regression, resource/performance/access/security/privacy, owner acceptance, staging/rollback plan. | No P0/P1; open P2 disposition only if permitted; 17 discipline findings, documented external gates; separately request owner activation after resolution. M3. |
| 13 / ML23 | A | ML22 + advanced approval | Additional estimators/feature methods (PLS, KNN, extra boosting, RFE/RFECV, more encoding, ensembles, Optuna), runtime-specific small PR sub-slices. Remote engine architecture only via separate approved scope; no assumption all packages browser-compatible. | Per-node support/reference + qualification, overhead/availability & consent proof; no shared registry writes except approved aggregator. |
| 13 / ML24 | B | ML22 + advanced approval | Unsupervised configuration/result contracts + clustering/anomaly UI & synthetic fixtures isolated from supervised surface; choose task-specific visualizations and explicit no-target mode. | Owner UX and schema extension approved, task-specific validation/metrics/plots, no reused misleading supervised metrics; engine unavailable until ML25. |
| 14 / ML25 | A | ML24 | Unsupervised computation: K-Means, DBSCAN, hierarchical clustering, GMM, Isolation Forest/LOF/One-Class SVM as qualified; resource and label semantics; no automatic train/test inference where inappropriate. | Independent reference/invariance/permutation tolerances, noise/degenerate/range behavior, silhouette/DB/etc where defined, anomaly threshold/label assumptions, explicit fit vs score. |
| 15 / ML26 | I | ML23, ML25 | Advanced integration and separate qualification/activation decision. | Exact-head evidence + all applicable release gates. Optional packages not merged or activated as unqualified placeholder functionality. |

**Dependency mechanics:** The machine-readable companion has the same package set and explicit predecessor IDs. ML22 completion means its release-decision/qualification record is complete, not necessarily public activation. ML23 and ML24 require separately approved advanced work; if ML23 is deferred, ML26 must be split or dependency changed by owner-approved change control, not silently bypassed. ML13 and ML14 are independent after their predecessors with ML01 classification fixtures; ML19 and ML20 similarly. Each paired UI package uses typed synthetic mock results until the engine actually connects; the merge must not expose fixture outputs as real analytics. ML21 validates actual integration, not just both component test suites.

## 10. Concurrent two-agent development protocol (binding for this workstream)

Two scenarios are supported:
- **Scenario A — both agents on ML Studio.** Assign Agent A runtime/statistics, Agent B UI/visualization. Follow the paired waves above. ML00/01, ML10, ML21/22, ML26 are shared integration handoff barriers; only one integration owner modifies shared hooks in an active PR. While that PR is open, the other agent writes isolated tests/docs/reference fixtures or unrelated non-overlapping work.
- **Scenario B — one agent ML Studio, one agent DOE/other PyPlot feature or shell maintenance.** The ML agent follows same dependencies sequentially and owns ml/* module paths. The other feature's agent retains its feature-owned namespace. Both reserve shared paths; whoever currently holds the shared-file reservation completes/merges/rebases first. No waiting solely due to another independent feature. Do not rebase across an active overlapping edit without coordinating; use current main + exact ownership log.
- If agents work on independent features outside ML (e.g. current PR #623), same reservation protocol applies to shared application shell, result schema, worker, build/CI, docs and persistence. Default to not modifying them.

### Operational workflow

1. Coordinator maintains one issue/PR linked work ledger or existing execution register with package ID, owner, state, branch, starting SHA, dependency PRs/heads/status, read-only dependencies, allowed write paths/globs, shared reservations, decisions/contract changes and handoff. Use GitHub draft PR or issue reservation BEFORE edits. Statuses: planned, ready, claimed, implemented, in review, merged, externally blocked, qualified, activated (distinct). Owner approves merges; status cannot advance from a mere tool completion.
2. Each package checks fresh `git fetch origin`, current main, all open PR paths and active claims. Match intended write set against all active reservations. If intersect, negotiate split/owner or wait; disjoint branch not sufficient if semantic/interface changes conflict. Write reservation is exclusive for shared files and schema/lockfile changes. Scope new assets and tests with unique names; keep supplied fixture namespace stable.
3. Start isolated worktree/branch from fresh **origin/main**, e.g. `ml/ml08-fold-local-compiler`, `ml/ml09-results-ui`; never both in same working directory/branch. Do not cherry-pick unmerged feature work unless an explicitly approved stacked draft PR with documented base and update plan; do not merge dependent package ahead of its dependency. Agents do not change each other's code by default. Write temporary work locally; don't commit other agent's scratch.
4. Contract-first: ML01 freezes contract fixtures; A owns runtime implementation behind contract, B owns UI consumers against fixture. For proposed schema change submit separate change request showing impact, version/migration, both reviews, owner approval if scope changes, fixture update first. No silent field rename or differently interpreted default.
5. Shared registration/dispatch/result persistence/schema/bundle/docs touched only by designated integrator in a reserved PR. Make core changes thin adapters or feature manifest registration where supported. No refactor or file move on another agent's active paths. If needed, establish a reusable extension seam in ML01 after review, not a whole framework rewrite; check actual registration architecture. Keep PR #623 and later shell changes external, rebase after resolution.
6. Test isolated implementation, then integration and fresh current-main regression. Both agents independently inspect each other's output where feasible: A reviews fold semantics/result contract, B reviews preview, view state and UI integration; cannot claim this substitutes human/independent specialist acceptance. Any P0/P1 blocks merge. Commit scoped evidence docs only. Exact-head tests required after every rebase/squash/change; prior head's green checks are not transferable.
7. Handoff: open/update draft PR with ID, baseline, scope, dependencies, explicit out-of-scope, files edited, shared locks, contract version, schemas, algorithm/ref tolerance, actual test commands/results/check URLs, security/accessibility evidence, benchmark, migrations/rollback, known failures, external gates and NEXT safe package. Mark ready only when verified and no shared conflict; dependency closure confirmed by integrator. Owner reviews/approves merge; no auto-merges or production deploys.
8. After approved first merge, second agent fetches/rebases latest main, resolves semantic conflicts in coordination (do not blindly accept either side), re-runs exact-head regression/fingerprints and reviews actual combined code. Retest after any concurrent feature merges affecting relevant boundaries. Release locks only after merge, explicit transfer or abandoned branch cleanup, with handoff updated. Integrator verifies no unresolved cross-agent change, capability switch, raw-data path, or schema drift before release.

Example workflow (illustrative local Git commands, not instructions to push before approval):

```bash
git fetch origin
git worktree add ../pyplot-ml-a -b ml/ml08-fold-local-compiler origin/main
git worktree add ../pyplot-ml-b -b ml/ml09-results-ui origin/main
# For each worktree independently (after reading the ledger + AGENTS.md):
git status --short
git rev-parse HEAD
# scoped changes, tests, commit, PR review; after approved dependency merges:
git fetch origin
git rebase origin/main
# rerun exact-head tests; report conflicts and request coordination
```

### Write-set policy

| Lane | May write | Read-only / blocked unless reserved and approved |
|---|---|---|
| A (engine) | ml/runtime, data, pipeline, estimators, train, model, explain, export engine; A-specific fixtures/tests; scoped package evidence | ml/ui and B result view files; shared integration surfaces; existing DOE/Quantile360; shared deps/CSP/build without reservation |
| B (UI) | ml/ui, results presentation components, scoped ML CSS, B-specific fixtures/tests, package evidence | runtime/compiler/statistics, canonical schemas, shared shell/index/CSS/setup/registries/persistence unless integrator with reservation |
| I (integrator) | shared hooks only as reserved; canonical contracts/registry integration, combined tests, authoritative roadmap/register changes | Any other feature or active agent path until explicit handoff; no scope creep |
| Separate feature agent | Own namespaced files/fixtures and reserved shared edits | ML feature paths; cannot redefine ML contracts, silently change data or result schemas, or reconfigure ML runtime |

**Concurrency illustration:** ML02/A and ML03/B → independent; ML04/A and ML05/B → independent; ML06/A and ML07/B → independent; ML08/A and ML09/B → independent, then ML10 integration barrier. Repeat paired engine/view lanes; global integrations serialized. If one lane is ahead, it may proceed to later packages only when its dependencies are merged and fixture compatibility preserved. No artificial dependency on another unrelated feature; no sideways leap around shared barriers.

## 11. Test, qualification and operational gates

### Baseline and exact-head commands

At ML00, get actual current main and inventory effective workflows. Existing scripts verified in package.json and CI; commands below are required examples (adapt shell conventions; if optional dependency/tool unavailable, record blocker rather than claiming success):

```bash
npm ci
npm run test:pyplot
npm test
npm run benchmark:pyplot
npm run benchmark:pyplot:browser
node --test tests/site-nav.test.js
```

Run new `node --test tests/pyplot-ml-*.test.js` and scoped reference generator + runtime benchmark. Use existing `.github/workflows/pyplot-core.yml`, `pyplot-browser.yml`, `pyplot-regression-baseline.yml` and applicable site-build/access checks; qualify exact candidate on latest main. Add ML browser fixtures through integrator and existing test infrastructure. Check the exact commit's CI run and compare failing tests against fresh main: no masking, no relaxing assertions, no claiming full suite green if baseline failures remain. Prior QR04 recorded existing site suite failures; do not assume their count remains the same now.

| Test class | Minimum coverage / evidence |
|---|---|
| Contract/property/fuzz | Unsupported methods/versions, graph cycles, ports, duplicate edges, malformed/oversized inputs, ID mismatches, finite numeric values, schema migrations, hash stability/determinism. |
| Independent numerical reference | Pin offline Python/sklearn/numpy/scipy/SHAP versions (or other trusted reference) and generation script; original synthetic fixtures, documented field-wise tolerances; compare preprocessing states/features/predictions/fold metrics, class order, tuning selection and explanation reconstruction. Stochastic algorithms compare fixed-seed outputs/quality under justified tolerance, not brittle raw coefficient equality when nonidentifiable. |
| Leakage and selection | Deliberately target-correlated sentinel, full-data transform trap, duplicated groups, time boundary/gap/ties, holdout consumed, target-encoding/regression transforms fold-safe, same folds and eligibility across run comparison, missing class failures. |
| Persistence/lineage | Rename columns/worksheet versus deletion/type changes, sorting/filtering; old result stays pinned; layout-only change; reopen full setup, Apply/Discard/Escape, undo, failed refresh, archive/version/corrupted/old-workspace compatibility, safe legacy policy. |
| Runtime/resource | Worker lazy init, failed assets/runtime, cancel while queued/fitting/tuning/explaining, timeout, retry, project switch/account change; terminate/reclaim runtime, stale late results; synthetic 480/2k/10k/50k/wide/cardinality shapes, cap above bounds; benchmark cold/warm, p95 and peak or scoped memory measurement; no misleading latency guarantee. |
| Privacy/security/access | Admin, authorized individually granted account, denied account, revoked mid-job, signout, RPC failure, expired/late response, local-only traffic, redacted logs, dependency license/integrity/CSP, data/graph/CSV injection, unsafe model load rejection, export warnings, archive and account boundaries. |
| UI/browser | Chromium+WebKit automated (plus current roadmap Chrome/Edge/Safari real-device/human gates), 1120×640, 1600×900 and narrow/320px, keyboard accessible graph and outline, dark/light, high contrast, contextual editor, tool finder, focus restoration, zoom, graph layout and chart sizing, screen reader human check. |
| Product continuity | Existing import, worksheet editing, DOE, Quantile360, Residual360, SPC, charts, ANOVA, access, local save, results/undo/remove, tool finder and non-PyPlot site tests unchanged; concurrent merge replay; current main vs candidate fingerprint. |
| Export | Model recipe JSON, no unsafe executable fields, standalone script rerun, model format compatibility, data/result CSV, chart PNG/SVG (qualified traces), failure and no silent format fallback. |

### Mandatory PR definition of done
- [ ] Authorized phase, package ID, current-main SHA, prerequisites and paths/locks confirmed.
- [ ] Existing data, auth, result, style and action contracts reused; no duplicate authoritative state.
- [ ] Every offered control works, or is explicitly unavailable with reason; no fixture masquerading as computation.
- [ ] Method/feature capability and limits, numerical conventions, independent reference fixture, deterministic replay and warnings recorded.
- [ ] Requested typed invalid/empty/cancel/failure/stale cases pass; previous result preserved on failure.
- [ ] Applicable tests and exact-head CI with fresh current-main baseline regression pass; known preexisting failures separately evidenced.
- [ ] Applicable accessibility, performance, security/privacy, source/row identity, edit/restore, export and compatibility regressions checked.
- [ ] Scope review by second agent if available; 17 discipline findings documented as required in roadmap, fixed/retested or approved disposition where allowed. External/human signoff not substituted by AI.
- [ ] Evidence note links PR/head, commands and results, requirements IDs, design decisions, migrations/rollback, gate status, limitations and next package.
- [ ] P0/P1 defects block merge and release. No unsupported release claim, no merge/deploy by agent unless explicitly owner-authorized.

### Feature gate and rollback
- Capability predicate combines current verified PyPlot access, ML-specific default-off feature flag, method/runtime support, and release stage. Unknown/error denies. A UI flag alone is not access authorization. Test override is synthetic and cannot leak to production build. Preserve cloud/object/persistence/portable import flags; no new network data path default.
- Select no new production database schema unless separately required and reviewed. New ML archives are explicit versions; new reader restores old, older reader compatibility export if representable, otherwise explain ML results cannot be restored in old build and retain ordinary worksheet CSV/recipe backup. No silent data loss. Keep existing artifacts isolated and offline on cancellation; clear session handles when revocation/signout, honor retention choices. Close views disposes charts, not saved results.
- After separately authorized staging (exact candidate), test authenticated workflows, consent and revocation, runtime assets/CSP/off-origin, rollback from exact prior deployment, privacy and artifact preservation. Confirm release baseline and scope with owner. Activation not implied by PR merge/CI. Rollback feature flag and code to verified prior version; don't erase user data. Record compatible recovery steps.

## 12. Owner decisions and risks

| Decision / risk | Recommendation | Blocker consequence |
|---|---|---|
| Phase 9 authorization | Approve isolated ML workstream and documented relevant dependency/qualification dispositions; no phase renumber | ML01+ dependent implementation paused until approved; no bypass security/correctness/data integrity gates. |
| Runtime selection | Browser-first spike ML02; pin actual qualified engine. | No ML compute if runtime cannot fit safety/performance criteria. Reduced capability or remote service requires further approval. |
| Canvas dependency | Native isolated graph/outline first; external dependency only with license, security, bundle/CSP and keyboard qualification | No graph library installation on concurrent branch without reservation; guided workflow remains viable. |
| Access | Existing admin + individually granted access, additional ML capability gate | Do not activate public or alter grant policy. |
| Artifact policy | Safe schema/scoring handles; Joblib download only if qualified; no untrusted loads | Models export/score may be unavailable after reopening until capability proven. Saved metrics/config still preserved. |
| External dependencies | SHAP, XGBoost, LightGBM, CatBoost, Optuna, iterative imputation, advanced targets not presumed compatible | Explicit per-node unavailable state; full-feature claim blocked if missing; extension or approved reduced scope. |
| Parallel changes | Contract first and one integration owner; recheck open PRs | Shared conflict blocks affected write, not other isolated work. |
| Human and hosted gates | Follow existing roadmap; reserve time and evidence for consent, real devices, screen readers, statistical specialist, owner visual and production approval | No external/production acceptance merely because code merged. |

Timeline intentionally not fixed: engineering MVP (ML00–10) and supervised candidate (ML11–21) delivery is paced by runtime and relevant gate evidence, not arbitrary dates. Two agents reduce elapsed time on independent lanes, not work volume or serial integration/approval time. The scope is larger than a standalone Gemini demo and estimates should be re-baselined after ML02.

## 13. Immediate handover prompt for Codex/Claude — ML00 ONLY

> Work in UpSkillSprint-Consulting/upskill-sprint. Read AGENTS.md, current docs/upskillsprint-plotly/ROADMAP.md, existing master registers, active open PRs and exact changed paths, the proposed ML Studio Master Implementation Plan and Execution Register. ML00 only: no ML code implementation, no deployment, no merge, no new runtime dependency, no access-policy changes. Fetch current main, inventory actual implemented capabilities and relevant test/provenance, record baseline SHA and existing test/check fingerprints. Map existing integration hooks and active file reservations (PR #623 was open on the planning date; recheck, don't assume). Reconcile predecessor gates by blocker classification and owner disposition; identify auth, data, computation, persistence, browser, visual and external gates. Propose the ML sub-workstream in existing Phase 9 and integrate stable requirements/package IDs into existing governance files in an owner-reviewable documentation-only PR, avoiding live shared-file conflicts. Validate DAG/traceability, clarify runtime spike and feature capability gates, propose Agent A and B branch/write ownership, list explicit non-goals and next safe package ML01. Run applicable documentation/schema and baseline checks; report exact commands, results, SHA, PR head, unresolved blockers/decisions and next steps. Do not mark any preceding phase or ML package complete without evidence. Stop for owner approval before dependent implementation.

## 14. Reference sources and verification notes

Repository sources in Section 2; also consult:
- [Repository AGENTS.md](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/1d5bf12129f29e5a24d31ef9253483dabe0b97f2/AGENTS.md)
- [Existing master roadmap](https://github.com/UpSkillSprint-Consulting/upskill-sprint/blob/1d5bf12129f29e5a24d31ef9253483dabe0b97f2/docs/upskillsprint-plotly/ROADMAP.md) — phase and controlled baseline, A01–A18, B01–B30, C01–C25, 17 specialist areas and exit gates.
- [Pyodide worker guidance](https://pyodide.org/en/stable/usage/webworker.html) and [package inventory](https://pyodide.org/en/stable/usage/packages-in-pyodide.html) — package listing alone is not compatibility evidence; pin measured runtime at ML02.
- [scikit-learn common pitfalls](https://scikit-learn.org/stable/common_pitfalls.html) — pipeline fit inside training data.
- [scikit-learn cross-validation](https://scikit-learn.org/stable/modules/cross_validation.html) — holdout/fold and grouped/time-aware semantics.
- [SHAP TreeExplainer](https://shap.readthedocs.io/en/stable/generated/shap.TreeExplainer.html) — output scale, background and explainer compatibility.

**Planning limitations:** Read-only repository review, not a fresh local build, complete implementation audit, package compatibility benchmark, proof of deployed state, or owner approval of the proposed path. The shared-file list is a snapshot plus conservative proposed reserved surfaces. Every agent must revalidate before edits. The machine-readable companion is a proposed planning register to merge into existing master governance only via authorized ML00 docs PR. No GitHub files changed, no PR opened, and no code/deployment/activation performed by this planning pass.
