# Transformation conventions

Filtering uses exact typed equality and Boolean three-valued logic. Only true includes a row. Validation policies define unavailable values. Explicit empty and whitespace predicates can inspect raw text. Ordered comparisons require a numerical or temporal variable. Sorts compare compatible stored values, apply explicit unavailable-value placement and preserve input order for ties. Text uses code-unit ordering with an optional case-folding setting. Ordinal levels can define a variable's sort order. Numeric signed zeros tie in sort and differ in typed equality.

Conversion follows Phase 1.5 validation. Compatible numerical text enters numerical operations only through explicit conversion. A policy can leave a failed conversion missing. Source measurement, unit and identity are preserved when passed through. Derived columns with altered interpretation use their declared type and compatible metadata.

Missing removal and fill follow the selected policy. A censored observation remains separate. A fill that the declared policy would classify as missing or invalid stays unfilled with an explicit warning. Mean and median use the eligible observations in the selected group. Tied modes choose the first observed matching identity. Ordered fills stay within groups. Interpolation requires increasing coordinates and preserves leading and trailing gaps.

Z-scores use population or sample SD. Robust scaling uses Type 7 quartiles and IQR. Computation can anchor and scale observations to avoid loss of significance. Explicit affine and centering arithmetic has an exact binary64 fallback for extreme scales. Parameterized Box–Cox and Yeo–Johnson handle their limiting log forms. Fitted parameters and predictive modeling stay in later phases.

Stack order is row-major or column-major. Pivot defaults to rejecting duplicate cells. First, last, count, sum, mean, median, minimum and maximum are explicit policies. Structurally absent count cells return zero. Other structurally absent cells are missing.

Joins match aligned compatible keys with typed equality. Missing keys are excluded unless explicitly selected. Right joins follow the right source order. Inner, left and full joins follow the left order, with right matches in original right order. Full joins append unmatched right rows. Semi and anti joins return left rows once. Append supports explicit source schemas and horizontal combination requires equal counts and confirmed row alignment.

See the [numerical reference](PHASE_1_8_REFERENCE_VALIDATION.md) for exact reconstruction and tolerances.
