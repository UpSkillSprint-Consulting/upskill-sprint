# Phase 1.11 audit 06 — Applied Statistician

## Independent candidate recheck

Independent AI audit context `final_audits` reviewed candidate `0e37d8ac044bd788853589cd952a092c35351af4` without authoring the implementation. Accepted for measured structural and numerical equivalence. The fixture extensions under 153, 155, 157 and 158 require their own results. [Provenance, inspected sources, test evidence and disposition](FINAL-SPECIALIST-REVIEW.md#06-applied-statistician)

## Historical closure evidence for the application revision

Application revision `37fe226c333c476723bbf1da9e947ced704903f9`. The original reviewer and earlier findings are preserved below. [PR evidence and reviewer scope](https://github.com/UpSkillSprint-Consulting/upskill-sprint/pull/449#issuecomment-7571681685).

A separate review executed existing provider persistence and SQLite tests and checked grouping, tie order, weighted reductions and numerical tolerances. The report records exact scoped evidence for the four additional analytical fixtures. This disposition covers the observed reference results only.

Independent AI reviewer. I authored the reference tests for this review and was separate from the authors of the provider and persistence logic. The review covers the Phase 1.11 implementation checkpoint and the working-tree reference tests exercised together before final freeze.

I inspected the provider aggregation and ordering contracts, the profiling consumer, and the synthetic numerical test adapter. Acceptance required analytical agreement with an external calculation across original and restored configurations. Identities, group and subgroup membership, eligibility, tie order and integer counts compare exactly. Numerical values use absolute tolerance 1e-12 plus relative tolerance 4e-15.

- SQLite centered sums verify Pearson correlations for each restored pair in two eligibility scopes. The existing profiler runs on the aligned vectors returned by the restored provider.
- SQLite group partitions verify count, sum, mean, extrema, frequency total, and frequency-weighted sums and means. Analytical weights in a separate regression fixture verify the weighting denominator and numerator under an explicit row-ID scope.
- SQLite window functions verify subgroup assignments before exclusions, stage boundaries, stable ties and incomplete subgroup counts. These subgroup results retain the original sampling positions.

Observation, informational. Numerical conclusions apply to the tested descriptive statistics, weighted reductions, and ordered preparation. Future fitted models, survey-weighted inference and process-control decisions require their own statistical qualification. No in-scope numerical discrepancy was reproduced.

Disposition. Passed local Phase 1.11 analytical equivalence with SQL reference results. [Reference validation](../../PHASE_1_11_REFERENCE_VALIDATION.md)
