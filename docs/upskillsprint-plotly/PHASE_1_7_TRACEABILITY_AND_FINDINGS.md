# Phase 1.7 traceability and findings

The [execution register](PHASE_1_7_EXECUTION_REGISTER.md) indexes 102 requirements across 14 work packages. The [audit records](audits/phase-1.7/) identify reviewers by context. Independent AI contexts covered the engine and user journeys; structured frontend, QA and accessibility passes used the implementer context. These reviews do not carry human approval.

| Finding | Severity | Requirements | Evidence | Remediation |
| --- | --- | --- | --- | --- |
| STAT-01 | High | SP-07.03, SP-07.04 | Opposing normalized terms lost a finite mixed-scale covariance. | Adaptive integer-unit fallback and analytic covariance regression. |
| STAT-02 | Medium | SP-07.04 | A representable signed minimum subnormal Pearson result became zero. | Exact midpoint comparison and both-sign regression. |
| DATA-01 | Medium | SP-04.03, SP-05.07 | A one-category summary falsely warned of high cardinality. | Warning depends on exact distinct count or resource limit. Native summary test also checks mode. |
| UX-01 | Medium | SP-04.02, SP-08.02 | Distinct numeric category or edge values could display the same rounded label. | Round-trip labels and explicit signed zero. |
| UX-02 | Medium | SP-09.07, SP-09.08 | Hidden, invalid bin input blocked another profile mode. | Disable inactive controls and assert the invalid-bin mode transition in the browser. |
| EDU-01 | Low | SP-06.03, SP-08.07 | The empirical table did not disclose omitted intermediate steps. | Display exact-count and omitted-step context. |
| EDU-02 | Low | SP-09.04, SP-09.06 | User-facing convention labels lacked enough interpretation. | Explain Type 7, meaningful zero, complete pairs and coefficient interpretation. |
| PER-01 | High | SP-12.01, SP-12.02 | The initial tall benchmark selected a text-only column as a numeric pair. | Use two eligible measurements and require a minimum aligned count and finite coefficients. |
| PER-02 | Low | SP-12.02, SP-12.04 | Benchmark lacked aggregated timings and a named post-cancellation memory sample. | Emit median, maximum and post-cancellation state for each case. |
| DEP-01 | Medium | SP-12.08, SP-14.07 | New profiling performance job would use the synthetic merge checkout. | Explicit exact-head checkout, with both revisions recorded. |
| MNT-01 | Low | SP-01.02, SP-02.04 | Repeated binary64 decoding and rounding could diverge. | Share a single binary64 conversion and rounding implementation. |
| A11Y-01 | Medium | SP-09.09 | Chromium drops focus when a focused Run or Overview control is disabled. | Capture focus before updating controls and restore it on completion or cancellation. |
| STAT-03 | Medium | SP-02.03, SP-02.04 | A rounded absolute mean caused CV to be reported as unavailable or zero-mean at extreme scales. | Use the normalized mean for this dimensionless statistic and verify finite tiny-scale and overflowing mixed-scale cases. |

Review outcomes refer to the working candidate developed on main `b75ee36a283c794ea9dd12434cc6d41e56ab158a`. Final rechecks and engineering dispositions are recorded in the stable exact-head PR evidence.

## Retained roadmap boundaries

Phase 1.7 exposes one paired relationship at a time and selected-key duplicates across at most four columns. Full correlation matrices, formal normality tests or p-values, arbitrary grouping and weighting, automatic corrections, production graphs, later analysis pipelines and persistent/cloud workspaces remain later-phase functionality. Category/resource ceilings explicitly decline unqualified results. A bounded exact display is currently the only exposed computation mode.
