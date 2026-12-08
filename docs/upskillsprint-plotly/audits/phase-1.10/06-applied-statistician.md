# ADP audit 06 — Applied Statistician

Independent AI reviewer. Reviewed Phase 1.10 checkpoint `a2efb133` and its follow-up working tree against directive §§34–56, 90–127 and 168–189.

The reference logic uses SQLite 3.54.1 SQL predicates, set intersection, window functions and ordinary descriptive summaries, and Base R 4.6.1 for arithmetic. The worker adapter verifies exact source positions, registry IDs, order and group membership before comparing numerical metrics. Numerical comparisons use absolute 1e-12 plus relative 4e-15 tolerance. Reversible cancellation cases have an analytic sum of 1. The finite 1.5e308 sum and overflowing 2e308 sum exercise explicit representability. Mean after an overflowing sum remains finite under the implemented exact accumulation.

**Finding ADP-REF-02, medium, corrected.** A provisional binomial cross-check could count an out-of-domain sample size as a valid defective-versus-sample comparison. Current code validates both operands before the cross-check. The independent worker test reports one true count-over-size event, one invalid sample-size reason, and the exact eligible position. Positive continuous exposure permits defect counts above exposure when observations otherwise qualify.

Complete, incomplete and empty subgroups match independent membership from SQL. Subgroups are assigned before exclusions, stage boundaries split membership, and noncontiguous identifiers stay separate. Left, right and configured non-detect censoring are delivered as typed bound metadata with null exact value. Reject policies return no handle.

**Disposition.** No unresolved numerical finding in reviewed preparation. Rational sampling design, SPC, interval-censored estimation, weighted inference and fit diagnostics require their own statistical qualification.
