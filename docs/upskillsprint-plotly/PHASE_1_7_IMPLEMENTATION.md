# Phase 1.7 implementation

Statistical Profile adds read-only, browser-worker summaries of version-pinned datasets. Dataset Manager and Data Explorer supply the shared active pin. Profiling reads the immutable registry through the existing dataset reader and the Phase 1.5 observation validator. The view receives compact typed results and never reads the full dataset.

```mermaid
flowchart LR
    A[Dataset Manager and Data Explorer] --> B[Statistical Profile]
    B --> C[Workspace role verification]
    C --> D[Dataset worker]
    D --> E[Versioned registry reader]
    E --> F[Phase 1.5 validation]
    F --> G[Numeric, discrete and paired summaries]
    G --> H[Bounded result and worker cache]
    H --> B
```

| Module | Responsibility |
| --- | --- |
| `statistical-profiling.mjs` | Request validation, dataset and schema identity, eligibility, scan progress, orchestration and LRU |
| `profile-numeric.mjs` | Descriptive statistics, quantiles and reusable one-column distribution diagnostics |
| `profile-discrete.mjs` | Typed identity, bounded frequencies, exact duplicate groups and UTC/duration grouping |
| `profile-paired.mjs`, `profile-binary.mjs` | Aligned covariance, Pearson and Spearman, including mixed-scale cancellation |
| `profile-view.mjs` | Explicit user requests, result interpretation, accessible figures and equivalent tables |
| Workspace binding, service and worker protocol | Existing per-operation authorization, cancellation, generation checks and worker lifetime |

A consumer building SPC, capability or graphs can supply the same immutable pin, validation contract and source-row interval and use the exact primitive or the typed result independently of the DOM. Require matching versions before combining summaries. Bivariate calculations traverse each source row once before reading eligible pairs. Keep time order and subgroup definitions in downstream consumers.

[API and threat model](PHASE_1_7_PROFILING_CONTRACT.md) · [Numerical conventions](PHASE_1_7_STATISTICAL_CONVENTIONS.md) · [User guide](PHASE_1_7_USER_GUIDE.md) · [Acceptance status](PHASE_1_7_FINAL_ACCEPTANCE_REPORT.md)
