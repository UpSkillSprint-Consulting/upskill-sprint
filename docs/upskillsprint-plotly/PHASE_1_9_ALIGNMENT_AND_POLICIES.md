# Alignment and observation policies

All roles refer to fields in one exact dataset. Pairwise completeness requires eligible values in the current pair and in its declared companion roles. Listwise completeness and exclude-incomplete check all selected variables. Preserve is available only to schemas that declare it. Reject requires exact evidence. Prepared selects an explicitly derived dataset created through the previous phase.

Phase 1.5 classification supplies missing, invalid, unresolved and censored states. Eligible numeric measurements require stored numbers. Compatible numeric text can be converted explicitly with the transformation engine. Censored values are counted separately and never substituted. Rows with multiple reasons use censored, invalid, unresolved and missing precedence. No data or ordering changes occur. Specs record source order, derived order or a compatible column and direction. Duplicate or decreasing time and unsupported secondary tie resolution produce explicit notices or errors.

Work limits can produce a deterministic sample. Counts describe examined rows only. Positive and integer constraints, frequency and weight totals, and defective-count versus sample-size checks keep their own semantics. No row IDs or raw observations are included in diagnostics. Bounded examples give source positions and reason codes.
