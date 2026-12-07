# Phase 1.8 findings

| Finding | Severity | Review | Remediation and evidence |
| --- | --- | --- | --- |
| TR18-REF-01 | High | Independent numeric | Anchored normalized statistics preserve translated Z-scores. R fixture uses offsets around 2^48. |
| TR18-REF-02 | Medium | Independent numeric | Box–Cox and Yeo–Johnson use stable limiting logarithms. Three limiting lambda cases pass. |
| TR18-REF-03 | High | Independent data | Type contract maps declared text to JavaScript strings. Text joins, expression output and typed recoding pass. |
| TR18-REF-04 | Medium | Independent data | Join cardinality uses matched multiplicities. Unmatched duplicate keys have a regression. |
| TR18-REF-05 | Medium | Independent product and numerical | Filter exposes unknown counts and binning exposes actual boundaries/counts. |
| TR18-REF-06 | High | Independent numeric | Exact binary-unit centering and affine fallback preserve mixed-magnitude residuals. |
| TR18-ARC-01 | High | Independent architecture | Physical stored encodings and effective policy accompany pass-through columns. Test verifies temporal override integrity. |
| TR18-ARC-02 | High | Independent worker | Transformation progress has a separate finite accepted ceiling. Source revisions invalidate affected preview tokens. |
| TR18-ARC-03 | High | Independent quality | Imputed values must be valid under the effective output policy. Test covers an explicitly missing zero. |
| TR18-ARC-04 | Medium | Independent data | Unmatched lineage reports zero source members. Extreme percentage change avoids intermediate overflow. |
| TR18-ARC-05 | Medium | Independent performance | Join, grouped, pivot and imputation retained workspace contributes to staging estimates. |
| TR18-UI-01 | Medium | Independent frontend and educator | Structured mode is explicit and visibly active. Hidden secondary controls are disabled. Actual service harness rechecked guided and structured preview. |
| TR18-UI-02 | Medium | Independent UI/UX | Search reaches wide column identifiers and preserves picks. Individual direction, unavailable placement and order can be set per sort key. |
| TR18-UI-03 | Medium | Independent user workflow | Preview displays estimated resource figures. A commit receipt follows the exact derived pin. The source sample shows original input order. |
| TR18-UI-04 | Low | Independent accessibility | Removed duplicate tab stop and bounded variable-ID scroll height. Real browser keyboard and focus qualification applies. |
| TR18-QA-01 | Medium | Independent QA | Browser journey calls the same serialized public facade as the workspace UI. Chromium and WebKit rerun passed. |
| TR18-PER-01 | Medium | Independent performance and deployment | Workflow paths include the benchmark. Benchmarks report repeated operation medians and maxima, validation, evaluation, atomic commit and end-to-end timing. |
| TR18-ACC-01 | Medium | Final author verification | Conversion counts reconcile across preview and commit. Combined sample text is capped across both sides and never cuts a surrogate pair. |

Detailed individual contexts and final disposition are reconciled with the immutable PR candidate. No reviewer context represents independent human approval.
