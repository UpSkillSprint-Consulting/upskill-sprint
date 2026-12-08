# Phase 1.10 traceability and findings

The frozen-spec browser fixture originally attempted an in-place test mutation and exercised the original positive weight. It now clones the canonical request before injecting an invalid weight. The provider regression checks use the predecessor range API's column-oriented row identity representation. Replays and hosted results are recorded in the PR.

| Finding | Severity | Remediation and evidence |
| --- | --- | --- |
| Global missing-reject lost precedence for group and subgroup exceptions | Medium | Exact rejection now takes precedence and produces no handle. Independent worker replay and a durable regression cover both roles. |
| Listwise correlation delivered pairs without a common measurement matrix | Medium | Listwise collects a common matrix and bounded pair views. Pairwise reports separate scopes with an explicit warning. |
| Default source-order temporal duplicate warning was absent | Medium | Time ties are audited independently of output ordering. Worker replay confirms the original row order remains stable. |
| Analysis benchmark created excessive stage-summary data | Medium | The benchmark now uses a bounded staged fixture and preserves hard summary limits. The full hosted rerun is tracked on the draft. |
| Derived lineage and history were missing from the independent replay | Medium | SQLite verifies historical revisions and five actual transformations with the registry provenance interface. |
